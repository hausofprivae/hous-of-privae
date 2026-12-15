import "server-only";

import { randomUUID } from "node:crypto";
import { indianPincodePattern, type DeliveryEstimate } from "./delivery-estimate";
import { logDelivery, shippingErrorDetails, shippingResponseSummary, type DeliveryLogContext } from "./diagnostics";

const api = "https://apiv2.shiprocket.in/v1/external";
const estimateTtl = 15 * 60_000;
const tokenTtl = 24 * 60 * 60_000;
const cachedEstimates = new Map<string, { result: DeliveryEstimate; expiresAt: number }>();
const pendingEstimates = new Map<string, { requestId: string; promise: Promise<DeliveryEstimate> }>();

let authToken: { value: string; expiresAt: number } | undefined;
let pendingLogin: Promise<string> | undefined;
let pendingLoginRequestId: string | undefined;

async function providerRequest(
  context: DeliveryLogContext,
  stage: "auth" | "serviceability",
  send: () => Promise<Response>,
  secrets: string[] = [],
  attempt = 1,
) {
  const startedAt = Date.now();
  logDelivery(context, `${stage}.started`, { attempt, timeoutMs: 4_000 });
  try {
    const response = await send();
    logDelivery(context, `${stage}.response`, {
      attempt, httpStatus: response.status, elapsedMs: Date.now() - startedAt,
      contentType: response.headers.get("content-type"),
    }, response.ok ? "info" : "warn");
    return response;
  } catch (error) {
    logDelivery(context, `${stage}.failed`, {
      attempt, elapsedMs: Date.now() - startedAt, ...shippingErrorDetails(error, secrets),
    }, "error");
    throw error;
  }
}

async function responsePayload(response: Response, context: DeliveryLogContext, stage: "auth" | "serviceability", secrets: string[] = []) {
  try {
    const payload = await response.json();
    logDelivery(context, `${stage}.payload`, {
      httpStatus: response.status, ...shippingResponseSummary(payload, secrets),
    }, response.ok ? "info" : "warn");
    return payload;
  } catch (error) {
    logDelivery(context, `${stage}.invalid_json`, {
      httpStatus: response.status, errorName: error instanceof Error ? error.name : "UnknownError",
    }, "error");
    return undefined;
  }
}

async function authenticate(context: DeliveryLogContext) {
  const email = process.env.SHIPROCKET_EMAIL;
  const password = process.env.SHIPROCKET_PASSWORD;
  if (!email || !password) {
    logDelivery(context, "auth.configuration_missing", {
      hasEmail: Boolean(email), hasPassword: Boolean(password),
    }, "error");
    throw new Error("Shiprocket credentials are missing");
  }

  const response = await providerRequest(context, "auth", () => fetch(`${api}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ email, password }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4_000),
  }));
  const payload = await responsePayload(response, context, "auth");
  if (!response.ok) throw new Error(`Shiprocket authentication HTTP ${response.status}`);

  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid Shiprocket authentication response");
  }
  const { token } = payload;
  if (typeof token !== "string" || !token) {
    logDelivery(context, "auth.token_missing", {}, "error");
    throw new Error("Shiprocket returned no token");
  }
  authToken = { value: token, expiresAt: Date.now() + tokenTtl };
  logDelivery(context, "auth.completed", { tokenTtlMs: tokenTtl });
  return token;
}

function getToken(context: DeliveryLogContext) {
  if (authToken && authToken.expiresAt > Date.now()) {
    logDelivery(context, "auth.cache_hit");
    return Promise.resolve(authToken.value);
  }
  if (pendingLogin) {
    logDelivery(context, "auth.pending_join", { sharedRequestId: pendingLoginRequestId });
  } else {
    pendingLoginRequestId = context.requestId;
    pendingLogin = authenticate(context).finally(() => {
      pendingLogin = undefined;
      pendingLoginRequestId = undefined;
    });
  }
  return pendingLogin;
}

function courierRequest(query: URLSearchParams, token: string, context: DeliveryLogContext, attempt: number) {
  return providerRequest(context, "serviceability", () => fetch(`${api}/courier/serviceability/?${query}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4_000),
  }), [token], attempt);
}

type Courier = {
  blocked?: number | string | boolean;
  courier_company_id?: number | string;
  estimated_delivery_days?: number | string;
  etd_hours?: number | string;
};

function transitDays(courier: Courier) {
  const days = Number(courier.estimated_delivery_days);
  if (Number.isInteger(days) && days > 0) return days;

  const hours = Number(courier.etd_hours);
  if (Number.isFinite(hours) && hours > 0) return Math.ceil(hours / 24);
}

async function fetchEstimate(query: URLSearchParams, context: DeliveryLogContext): Promise<DeliveryEstimate> {
  let token = await getToken(context);
  let response = await courierRequest(query, token, context, 1);
  if (response.status === 401) {
    logDelivery(context, "serviceability.retry", { reason: "unauthorized", attempt: 2 }, "warn");
    await response.body?.cancel();
    if (authToken?.value === token) authToken = undefined;
    token = await getToken(context);
    response = await courierRequest(query, token, context, 2);
  }

  const payload = await responsePayload(response, context, "serviceability", [token]);
  if (!response.ok && response.status !== 404) {
    throw new Error(`Shiprocket serviceability HTTP ${response.status}`);
  }

  const { data, status }: {
    status?: number | string;
    data?: {
      available_courier_companies?: Courier[];
      recommended_courier_company_id?: number | string;
    };
  } = payload ?? {};
  if (Number(status) === 404) {
    logDelivery(context, "serviceability.unserviceable", { reason: "provider_status_404" }, "warn");
    return { status: "unserviceable" };
  }
  if (!response.ok || !Array.isArray(data?.available_courier_companies)) {
    logDelivery(context, "serviceability.invalid_response", {
      hasData: Boolean(data), hasCourierList: Array.isArray(data?.available_courier_companies),
    }, "error");
    throw new Error("Unexpected Shiprocket serviceability response");
  }

  const couriers = data.available_courier_companies.filter(courier => Number(courier.blocked ?? 0) === 0);
  logDelivery(context, "serviceability.couriers", {
    totalCouriers: data.available_courier_companies.length, unblockedCouriers: couriers.length,
    recommendedCourierId: data.recommended_courier_company_id,
  });
  if (!couriers.length) return { status: "unserviceable" };

  const recommendedId = data.recommended_courier_company_id;
  const recommended = couriers.find(courier => recommendedId != null && String(courier.courier_company_id) === String(recommendedId));
  const days = (recommended && transitDays(recommended)) ?? couriers.map(transitDays).find(days => days !== undefined);
  logDelivery(context, "serviceability.result", {
    status: days === undefined ? "unavailable" : "estimated", days,
    recommendedCourierHasTransitDays: Boolean(recommended && transitDays(recommended)),
    reason: days === undefined ? "missing_transit_days" : undefined,
  }, days === undefined ? "warn" : "info");
  return days === undefined ? { status: "unavailable" } : { status: "estimated", days };
}

export async function getDeliveryEstimate(
  pincode: string,
  context: DeliveryLogContext = { requestId: randomUUID(), deliveryPincode: pincode },
): Promise<DeliveryEstimate> {
  const pickup = process.env.SHIPROCKET_PICKUP_PINCODE?.trim() ?? "";
  const weight = Number(process.env.SHIPROCKET_ESTIMATE_WEIGHT_KG || "0.5");
  if (!indianPincodePattern.test(pickup) || !Number.isFinite(weight) || weight <= 0) {
    logDelivery(context, "estimate.configuration_invalid", {
      hasPickupPincode: Boolean(pickup), validPickupPincode: indianPincodePattern.test(pickup),
      validWeight: Number.isFinite(weight) && weight > 0,
    }, "error");
    throw new Error("Invalid Shiprocket pickup pincode or estimate weight");
  }

  logDelivery(context, "estimate.configuration", {
    pickupPincode: pickup, weightKg: weight, cod: false,
    hasEmail: Boolean(process.env.SHIPROCKET_EMAIL), hasPassword: Boolean(process.env.SHIPROCKET_PASSWORD),
  });

  const query = new URLSearchParams({
    pickup_postcode: pickup,
    delivery_postcode: pincode,
    cod: "0",
    weight: String(weight),
  });
  const key = query.toString();
  const cached = cachedEstimates.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    logDelivery(context, "estimate.cache_hit", { ...cached.result, expiresInMs: cached.expiresAt - Date.now() });
    return cached.result;
  }
  if (cached) cachedEstimates.delete(key);
  const pending = pendingEstimates.get(key);
  if (pending) {
    logDelivery(context, "estimate.pending_join", { sharedRequestId: pending.requestId });
    return pending.promise;
  }
  if (pendingEstimates.size >= 16) {
    logDelivery(context, "estimate.capacity_exceeded", { pendingCount: pendingEstimates.size, limit: 16 }, "warn");
    return { status: "unavailable" };
  }
  logDelivery(context, "estimate.cache_miss");

  const request = fetchEstimate(query, context).then(result => {
    if (result.status !== "unavailable") {
      if (cachedEstimates.size >= 500) {
        const oldest = cachedEstimates.keys().next().value;
        if (oldest !== undefined) cachedEstimates.delete(oldest);
      }
      cachedEstimates.set(key, { result, expiresAt: Date.now() + estimateTtl });
    }
    return result;
  }).finally(() => pendingEstimates.delete(key));
  pendingEstimates.set(key, { requestId: context.requestId, promise: request });
  return request;
}
