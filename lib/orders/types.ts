import type { ShipmentDetails } from "./shipment";

export type AdminOrderSummary = {
  id: string; orderNumber: string; status: string; paymentStatus: string; currency: string;
  totalAmountPaid: number | null; createdAt: string; updatedAt: string;
  customerName: string | null; customerEmail: string | null;
};
export type AdminOrderDetail = AdminOrderSummary & {
  shipment: ShipmentDetails | null;
  customerPhone: string | null;
  address: { addressLine1: string | null; addressLine2: string | null; city: string | null; state: string | null; pincode: string | null };
  subtotalAmount: number; deliveryCharge: number; discountAmount: number;
  giftWrap: boolean; giftWrapCharge: number; giftWrapNote: string;
  atelierNote?: string;
  giftCardAmount: number; giftCardSuffix: string | null; cashAmount: number | null;
  loyaltyPointsRedeemed: number; loyaltyPointsStatus: "none" | "reserved" | "spent";
  totalAmount: number | null; couponCode: string | null;
  razorpayOrderId: string | null; razorpayPaymentId: string | null;
  items: { id: string; name: string; quantity: number; size: string | null; color: string | null; variant: string; unitPrice: number | null }[];
  history: { id: string; fromStatus: string; toStatus: string; createdAt: string; emailSentAt: string | null; recipientEmail: string; shipment: ShipmentDetails | null }[];
};
