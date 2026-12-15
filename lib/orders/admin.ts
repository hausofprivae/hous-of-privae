import { db } from "@/lib/db";
import { orderTable, orderItemsTable, orderStatusEventsTable, productTable, userTable } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { orderReferenceWhere } from "./lookup";
import { indiaDate, isDispatchStatus, orderShipment, shipmentSchema, type ShipmentDetails } from "./shipment";
import { allowedOrderStatuses, type EditableOrderStatus } from "./status";
import { sendOrderStatusEmail } from "@/lib/email/ses";
import type { AdminOrderDetail, AdminOrderSummary } from "./types";
import { updateCircleFulfilment } from "@/lib/account/circle";
import { reverseOrderReferral } from "@/lib/account/referrals";

export class OrderActionError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function getAdminOrderList(): Promise<AdminOrderSummary[]> {
  const rows = await db.select({
    id: orderTable.id, orderNumber: orderTable.orderNumber, status: orderTable.status, paymentStatus: orderTable.paymentStatus,
    currency: orderTable.currency, totalAmountPaid: orderTable.totalAmountPaid,
    createdAt: orderTable.createdAt, updatedAt: orderTable.updatedAt,
    customerName: userTable.name, customerEmail: userTable.email,
  }).from(orderTable).leftJoin(userTable, eq(orderTable.userId, userTable.id)).orderBy(desc(orderTable.createdAt));
  return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() }));
}

export async function getAdminOrderDetail(id: string): Promise<AdminOrderDetail | null> {
  const [row] = await db.select({
    order: orderTable,
    customer: { name: userTable.name, email: userTable.email, number: userTable.number },
  }).from(orderTable).leftJoin(userTable, eq(orderTable.userId, userTable.id)).where(orderReferenceWhere(id));
  if (!row) return null;
  const { order, customer } = row;
  const [items, events] = await Promise.all([
    db.select({ id: orderItemsTable.id, name: productTable.name, quantity: orderItemsTable.quantity,
      size: orderItemsTable.size, color: orderItemsTable.color, variant: orderItemsTable.variant,
    }).from(orderItemsTable).leftJoin(productTable, eq(orderItemsTable.productId, productTable.id)).where(eq(orderItemsTable.orderId, order.id)),
    db.select().from(orderStatusEventsTable).where(eq(orderStatusEventsTable.orderId, order.id)).orderBy(desc(orderStatusEventsTable.createdAt)),
  ]);
  const snapshot = order.checkoutSnapshot;
  return {
    id: order.id, orderNumber: order.orderNumber, shipment: orderShipment(order), status: order.status, paymentStatus: order.paymentStatus, currency: order.currency,
    totalAmountPaid: order.totalAmountPaid, createdAt: order.createdAt.toISOString(), updatedAt: order.updatedAt.toISOString(),
    customerName: snapshot?.user.name ?? customer?.name ?? null,
    customerEmail: snapshot?.user.email ?? customer?.email ?? null,
    customerPhone: snapshot?.user.number ?? customer?.number ?? null,
    address: { addressLine1: order.addressLine1, addressLine2: order.addressLine2, city: order.city, state: order.state, pincode: order.pincode },
    subtotalAmount: snapshot?.subtotalAmount ?? order.subtotalAmount,
    deliveryCharge: snapshot?.deliveryCharge ?? order.deliveryCharge,
    giftWrap: snapshot?.giftWrap ?? false,
    giftWrapCharge: snapshot?.giftWrapCharge ?? 0,
    giftWrapNote: snapshot?.giftWrapNote ?? "",
    atelierNote: snapshot?.atelierNote,
    giftCardAmount: snapshot?.giftCardAmount ?? 0,
    giftCardSuffix: snapshot?.giftCardSuffix ?? null,
    cashAmount: snapshot?.cashAmount ?? (order.expectedAmountPaise !== null ? order.expectedAmountPaise / 100 : null),
    discountAmount: snapshot?.discountAmount ?? order.discountAmount,
    loyaltyPointsRedeemed: order.loyaltyPointsRedeemed,
    loyaltyPointsStatus: order.loyaltyPointsStatus,
    totalAmount: snapshot?.totalAmountPaid ?? (order.expectedAmountPaise !== null ? order.expectedAmountPaise / 100 : order.totalAmountPaid),
    couponCode: order.couponCode, razorpayOrderId: order.razorpayOrderId, razorpayPaymentId: order.razorpayPaymentId,
    // Use the purchase snapshot even if a product is renamed or repriced later.
    // Historical orders without price snapshots must not show today's price as the purchase price.
    items: snapshot?.items.length ? snapshot.items.map((item, index) => ({
      id: `${id}-${index}`, name: item.name, quantity: item.quantity, size: item.size ?? null,
      color: item.color ?? null, variant: item.variant ?? "stitched", unitPrice: item.unitPrice,
    })) : items.map(item => ({ ...item, name: item.name ?? "Unavailable product", unitPrice: null })),
    history: events.map(event => ({
      id: event.id, fromStatus: event.fromStatus, toStatus: event.toStatus,
      createdAt: event.createdAt.toISOString(), emailSentAt: event.emailSentAt?.toISOString() ?? null,
      recipientEmail: event.recipientEmail, shipment: event.shipment,
    })),
  };
}

export async function deliverOrderStatusEmail(orderId: string, eventId: string) {
  await db.transaction(async tx => {
    const [delivery] = await tx.select({
      event: orderStatusEventsTable,
      orderNumber: orderTable.orderNumber,
      internalOrderId: orderTable.id,
      snapshot: orderTable.checkoutSnapshot,
      city: orderTable.city,
      state: orderTable.state,
      pincode: orderTable.pincode,
    }).from(orderStatusEventsTable)
      .innerJoin(orderTable, eq(orderStatusEventsTable.orderId, orderTable.id))
      .where(and(eq(orderStatusEventsTable.id, eventId), orderReferenceWhere(orderId)))
      .for("update");
    if (!delivery) throw new OrderActionError("Status update not found.", 404);
    const { event, snapshot, city, state, pincode } = delivery;
    if (event.emailSentAt) return;
    await sendOrderStatusEmail({
      orderId: delivery.internalOrderId,
      orderNumber: delivery.orderNumber,
      shipment: event.shipment ?? undefined,
      name: event.recipientName,
      email: event.recipientEmail,
      status: event.toStatus as EditableOrderStatus,
      items: snapshot?.items,
      destination: [event.recipientName, city, state, pincode].filter(Boolean).join(", "),
    });
    await tx.update(orderStatusEventsTable).set({ emailSentAt: new Date() }).where(eq(orderStatusEventsTable.id, event.id));
  });
}

export async function updateAdminOrderStatus(id: string, status: EditableOrderStatus, expectedUpdatedAt: string, adminId: string, shipmentInput?: ShipmentDetails) {
  const result = await db.transaction(async tx => {
    const [order] = await tx.select().from(orderTable).where(orderReferenceWhere(id)).for("update");
    if (!order) throw new OrderActionError("Order not found.", 404);
    if (order.updatedAt.toISOString() !== expectedUpdatedAt) throw new OrderActionError("This order changed. Reload its details before updating.", 409);
    if (order.status === status) return { changed: false, eventId: null, internalOrderId: order.id };
    if (!allowedOrderStatuses(order).includes(status)) throw new OrderActionError("This status change is not allowed for the order's current payment or fulfillment state.", 409);
    const parsedShipment = shipmentInput ? shipmentSchema.safeParse(shipmentInput) : null;
    if (parsedShipment && !parsedShipment.success) throw new OrderActionError("Enter valid courier, tracking number and expected delivery date.", 422);
    const shipment = parsedShipment?.data ?? orderShipment(order);
    if (isDispatchStatus(status) && !shipment) throw new OrderActionError("Courier, tracking number and expected delivery date are required for dispatch.", 422);
    if (isDispatchStatus(status) && shipment!.expectedDeliveryDate < indiaDate()) throw new OrderActionError("Expected delivery date cannot be in the past.", 422);
    const [customer] = await tx.select({ email: userTable.email, name: userTable.name }).from(userTable).where(eq(userTable.id, order.userId));
    const email = order.checkoutSnapshot?.user.email || customer?.email;
    if (!email) throw new OrderActionError("This order has no customer email address.", 422);
    await tx.update(orderTable).set({ status, ...(isDispatchStatus(status) ? shipment! : {}), updatedAt: new Date() }).where(eq(orderTable.id, order.id));
    await updateCircleFulfilment(tx, order, status);
    const [event] = await tx.insert(orderStatusEventsTable).values({
      orderId: order.id, changedBy: adminId, fromStatus: order.status, toStatus: status,
      shipment: ["dispatched", "shipped", "out_for_delivery"].includes(status) ? shipment : null,
      recipientEmail: email, recipientName: order.checkoutSnapshot?.user.name ?? customer?.name,
    }).returning();
    return { changed: true, eventId: event?.id ?? null, internalOrderId: order.id };
  });
  const { internalOrderId, ...update } = result;
  if (["returned", "cancelled"].includes(status)) await reverseOrderReferral(internalOrderId);
  if (!result.eventId) return { ...update, emailSent: false };
  try {
    await deliverOrderStatusEmail(internalOrderId, result.eventId);
    return { ...update, emailSent: true };
  } catch (error) {
    console.error("Order status saved, but customer email delivery failed:", error);
    // Preserve the actual fulfillment state and a durable notification for manual retry.
    return { ...update, emailSent: false };
  }
}
