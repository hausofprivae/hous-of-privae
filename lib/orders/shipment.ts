import { z } from "zod";

export const shipmentSchema = z.object({
  courierName: z.string().trim().min(1, "Courier name is required.").max(120),
  trackingNumber: z.string().trim().min(1, "Tracking number is required.").max(100),
  expectedDeliveryDate: z.iso.date("Enter a valid expected delivery date."),
}).strict();
export type ShipmentDetails = z.infer<typeof shipmentSchema>;

export const isDispatchStatus = (status: string) => status === "dispatched" || status === "shipped";

export function indiaDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find(value => value.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function orderShipment(order: {
  courierName: string | null; trackingNumber: string | null; expectedDeliveryDate: string | null;
}): ShipmentDetails | null {
  return order.courierName && order.trackingNumber && order.expectedDeliveryDate
    ? { courierName: order.courierName, trackingNumber: order.trackingNumber, expectedDeliveryDate: order.expectedDeliveryDate }
    : null;
}
