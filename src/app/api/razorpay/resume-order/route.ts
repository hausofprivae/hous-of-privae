import { NextResponse } from "next/server";
import { getStoreSession } from "@/lib/auth/store-session";
import { db } from "@/lib/db";
import { orderTable } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getOrderGiftCardReservation } from "@/lib/gift-cards/redemption";
import { orderReferenceSchema } from "@/lib/orders/reference";
import { orderReferenceWhere } from "@/lib/orders/lookup";

export async function POST(request: Request) {
  const session = await getStoreSession();
  if (!session?.id) return NextResponse.json({ success: false }, { status: 401 });
  let input;
  try { input = z.object({ orderId: orderReferenceSchema }).parse(await request.json()); }
  catch { return NextResponse.json({ success: false, msg: "Valid order ID required." }, { status: 400 }); }
  try {
    const [order] = await db.select().from(orderTable).where(and(
      orderReferenceWhere(input.orderId), eq(orderTable.userId, session.id),
    ));
    const giftReservation = order?.checkoutSnapshot?.giftCardAmount ? await getOrderGiftCardReservation(order.id) : null;
    if (!order || (order.loyaltyPointsStatus !== "reserved" && giftReservation?.status !== "reserved") || order.paymentStatus === "paid" || !order.razorpayOrderId || !order.checkoutSnapshot || !order.expectedAmountPaise)
      return NextResponse.json({ success: false, msg: "This checkout is no longer pending. Refresh your balance." }, { status: 409 });
    return NextResponse.json({
      success: true, orderId: order.razorpayOrderId, internalOrderId: order.id, orderNumber: order.orderNumber,
      amount: order.expectedAmountPaise, currency: order.currency,
      loyaltyPointsRedeemed: order.loyaltyPointsRedeemed,
      prefill: order.checkoutSnapshot.user,
      items: order.checkoutSnapshot.items,
      giftWrap: order.checkoutSnapshot.giftWrap ?? false,
      giftWrapCharge: order.checkoutSnapshot.giftWrapCharge ?? 0,
      giftWrapNote: order.checkoutSnapshot.giftWrapNote ?? "",
      giftCardAmount: order.checkoutSnapshot.giftCardAmount ?? 0,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Unable to resume points checkout:", error);
    return NextResponse.json({ success: false, msg: "Unable to resume checkout." }, { status: 500 });
  }
}
