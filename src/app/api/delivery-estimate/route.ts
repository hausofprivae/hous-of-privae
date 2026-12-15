import { indianPincodePattern } from "@/lib/shipping/delivery-estimate";
import { getDeliveryEstimate } from "@/lib/shipping/shiprocket";
import { randomUUID } from "node:crypto";
import { logDelivery, shippingErrorDetails, type DeliveryLogContext } from "@/lib/shipping/diagnostics";

export async function GET(request: Request) {
  const startedAt = Date.now();
  const pincode = new URL(request.url).searchParams.get("pincode")?.trim() ?? "";
  const source = request.headers.get("X-Delivery-Estimate-Source");
  const context: DeliveryLogContext = {
    requestId: randomUUID(),
    source: source === "pdp" || source === "checkout" ? source : "unknown",
    deliveryPincode: indianPincodePattern.test(pincode) ? pincode : undefined,
  };
  const headers = { "X-Request-ID": context.requestId };
  logDelivery(context, "request.started");
  if (!indianPincodePattern.test(pincode)) {
    logDelivery(context, "request.invalid", { httpStatus: 400, pincodeLength: pincode.length }, "warn");
    return Response.json({ message: "Enter a valid six-digit Indian pincode." }, { status: 400, headers });
  }

  try {
    const result = await getDeliveryEstimate(pincode, context);
    logDelivery(context, "request.completed", { httpStatus: 200, elapsedMs: Date.now() - startedAt, ...result });
    return Response.json(result, { headers });
  } catch (error) {
    logDelivery(context, "request.failed", { httpStatus: 503, elapsedMs: Date.now() - startedAt, ...shippingErrorDetails(error) }, "error");
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  }
}
