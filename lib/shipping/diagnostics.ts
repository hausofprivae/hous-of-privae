import "server-only";

export type DeliveryLogContext = {
  requestId: string;
  source?: "pdp" | "checkout" | "unknown";
  deliveryPincode?: string;
};

export function safeShippingMessage(value: unknown, secrets: string[] = []) {
  if (typeof value !== "string") return undefined;
  let message = value;
  for (const secret of [process.env.SHIPROCKET_EMAIL, process.env.SHIPROCKET_PASSWORD, ...secrets]) {
    if (secret) message = message.split(secret).join("[redacted]");
  }
  return message
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/((?:access[_-]?token|token|password|authorization|api[_-]?key)["']?\s*[:=]\s*["']?)[^\s"',;<>]+/gi, "$1[redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]")
    .slice(0, 300);
}

export function shippingErrorDetails(error: unknown, secrets: string[] = []) {
  const detail = error as { name?: unknown; message?: unknown; code?: unknown; cause?: { code?: unknown } } | null;
  const code = detail?.cause?.code ?? detail?.code;
  return {
    errorName: safeShippingMessage(detail?.name),
    errorMessage: safeShippingMessage(detail?.message, secrets) ?? "Unknown error",
    errorCode: typeof code === "string" ? safeShippingMessage(code) : undefined,
  };
}

// Deliberately omit raw response bodies, headers, credentials and auth tokens.
export function shippingResponseSummary(payload: unknown, secrets: string[] = []) {
  const body = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const hidden = [...secrets, ...[body.token, body.access_token, body.password, body.email]
    .filter((value): value is string => typeof value === "string")];
  return {
    providerStatus: typeof body.status === "number" || typeof body.status === "string"
      ? safeShippingMessage(String(body.status), hidden) : undefined,
    providerMessage: safeShippingMessage(body.message, hidden),
    providerError: safeShippingMessage(body.error, hidden),
    validationFields: body.errors && typeof body.errors === "object"
      ? Object.keys(body.errors).slice(0, 15).map(key => safeShippingMessage(key, hidden)) : undefined,
    responseType: payload === null ? "null" : Array.isArray(payload) ? "array" : typeof payload,
  };
}

export function logDelivery(
  context: DeliveryLogContext,
  event: string,
  details: Record<string, unknown> = {},
  level: "info" | "warn" | "error" = "info",
) {
  console[level](JSON.stringify({
    scope: "shiprocket.delivery-estimate",
    event,
    timestamp: new Date().toISOString(),
    ...context,
    ...details,
  }));
}
