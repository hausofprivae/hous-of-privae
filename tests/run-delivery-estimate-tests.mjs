import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const compiled = await build({
  entryPoints: ["src/app/api/delivery-estimate/route.ts"],
  bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
  plugins: [{ name: "server-only-fixture", setup(builder) {
    builder.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "fixture" }));
    builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "", loader: "js" }));
  } }],
});

const originalFetch = globalThis.fetch;
const originalConsole = { info: console.info, warn: console.warn, error: console.error };
const envKeys = ["SHIPROCKET_EMAIL", "SHIPROCKET_PASSWORD", "SHIPROCKET_PICKUP_PINCODE", "SHIPROCKET_ESTIMATE_WEIGHT_KG"];
const originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
const secrets = ["shipping-test@example.com", "test-password-private", "test-auth-token-private", "test-refreshed-token-private"];
let logs = [];
let calls = [];
let responses = [];
const json = (body, status = 200) => Response.json(body, { status });
const login = () => json({ token: secrets[2], email: secrets[0] });
const couriers = () => json({ status: 200, data: {
  recommended_courier_company_id: 2,
  available_courier_companies: [
    { courier_company_id: 1, blocked: 1, estimated_delivery_days: 1 },
    { courier_company_id: 2, blocked: 0, estimated_delivery_days: 4 },
  ],
} });

function freshRoute(queue = []) {
  logs = []; calls = []; responses = [...queue];
  const module = { exports: {} };
  new Function("require", "module", "exports", compiled.outputFiles[0].text)(require, module, module.exports);
  return module.exports.GET;
}
function request(pincode = "110001", source = "pdp") {
  return new Request(`http://store.test/api/delivery-estimate/?pincode=${encodeURIComponent(pincode)}`, {
    headers: { "X-Delivery-Estimate-Source": source },
  });
}
function event(name) { return logs.find(log => log.event === name); }
function verifyRedaction() {
  const output = JSON.stringify(logs);
  for (const secret of secrets) assert.ok(!output.includes(secret), "Logs must not contain credentials or tokens");
}

try {
  Object.assign(process.env, {
    SHIPROCKET_EMAIL: secrets[0], SHIPROCKET_PASSWORD: secrets[1],
    SHIPROCKET_PICKUP_PINCODE: "302004", SHIPROCKET_ESTIMATE_WEIGHT_KG: "0.5",
  });
  for (const level of ["info", "warn", "error"]) console[level] = value => logs.push({ level, ...JSON.parse(value) });
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    assert.ok(responses.length, "Unexpected provider request");
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };

  let GET = freshRoute([login(), couriers()]);
  let response = await GET(request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "estimated", days: 4 });
  const requestId = response.headers.get("X-Request-ID");
  assert.match(requestId, /^[a-f0-9-]{36}$/);
  assert.ok(logs.every(log => log.requestId === requestId && log.source === "pdp"));
  assert.equal(event("serviceability.response").httpStatus, 200);
  assert.equal(event("serviceability.couriers").unblockedCouriers, 1);
  assert.equal(calls.length, 2);
  response = await GET(request());
  assert.equal(calls.length, 2);
  assert.ok(event("estimate.cache_hit"));
  assert.notEqual(response.headers.get("X-Request-ID"), requestId);
  verifyRedaction();

  GET = freshRoute();
  response = await GET(request("not-a-pincode", "untrusted-source"));
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
  assert.equal(event("request.invalid").source, "unknown");
  assert.ok(!JSON.stringify(logs).includes("not-a-pincode"));

  GET = freshRoute();
  delete process.env.SHIPROCKET_PICKUP_PINCODE;
  response = await GET(request());
  assert.equal(response.status, 503);
  assert.equal(event("estimate.configuration_invalid").validPickupPincode, false);
  process.env.SHIPROCKET_PICKUP_PINCODE = "302004";

  GET = freshRoute();
  delete process.env.SHIPROCKET_PASSWORD;
  response = await GET(request());
  assert.equal(response.status, 503);
  assert.equal(event("auth.configuration_missing").hasPassword, false);
  process.env.SHIPROCKET_PASSWORD = secrets[1];

  GET = freshRoute([json({ message: `Rejected ${secrets[0]} ${secrets[1]} ${secrets[2]}`, token: secrets[2] }, 401)]);
  response = await GET(request());
  assert.equal(response.status, 503);
  assert.equal(event("auth.payload").httpStatus, 401);
  assert.ok(event("auth.payload").providerMessage.includes("[redacted]"));
  verifyRedaction();

  GET = freshRoute([new Response(`<html>${secrets[1]}</html>`, { status: 502, headers: { "Content-Type": "text/html" } })]);
  response = await GET(request());
  assert.equal(response.status, 503);
  assert.equal(event("auth.invalid_json").httpStatus, 502);
  assert.equal(event("auth.response").contentType, "text/html");
  verifyRedaction();

  for (const failure of [
    new DOMException("Request timed out", "TimeoutError"),
    new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } }),
  ]) {
    GET = freshRoute([login(), failure]);
    response = await GET(request());
    assert.equal(response.status, 503);
    assert.equal(event("serviceability.failed").errorName, failure.name);
    if (failure.cause) assert.equal(event("serviceability.failed").errorCode, "ENOTFOUND");
    assert.equal(typeof event("serviceability.failed").elapsedMs, "number");
  }

  GET = freshRoute([login(), json({}, 401), json({ token: secrets[3] }), couriers()]);
  response = await GET(request());
  assert.equal(response.status, 200);
  assert.equal(calls.length, 4);
  assert.equal(event("serviceability.retry").attempt, 2);
  assert.equal(logs.filter(log => log.event === "auth.completed").length, 2);
  verifyRedaction();

  GET = freshRoute([login(), json({ message: `Invalid token: ${secrets[2]}`, errors: { delivery_postcode: ["Invalid"] } }, 422)]);
  response = await GET(request());
  assert.equal(response.status, 503);
  assert.equal(event("serviceability.payload").httpStatus, 422);
  assert.deepEqual(event("serviceability.payload").validationFields, ["delivery_postcode"]);
  verifyRedaction();

  GET = freshRoute([login(), json({ status: 404, message: "No couriers" })]);
  response = await GET(request());
  assert.deepEqual(await response.json(), { status: "unserviceable" });
  assert.equal(event("serviceability.unserviceable").reason, "provider_status_404");

  GET = freshRoute([login(), json({ data: {} })]);
  response = await GET(request());
  assert.equal(response.status, 503);
  assert.equal(event("serviceability.invalid_response").hasCourierList, false);

  GET = freshRoute([login(), json({ data: { available_courier_companies: [{ courier_company_id: 2 }] } })]);
  response = await GET(request());
  assert.deepEqual(await response.json(), { status: "unavailable" });
  assert.equal(event("serviceability.result").reason, "missing_transit_days");

  GET = freshRoute([login(), couriers()]);
  const shared = await Promise.all([GET(request()), GET(request())]);
  assert.equal(calls.length, 2);
  assert.equal(event("estimate.pending_join").sharedRequestId, shared[0].headers.get("X-Request-ID"));
  assert.ok(shared.every(result => result.status === 200));

  // Different postcodes share an in-flight login, but run separate courier lookups.
  GET = freshRoute([login(), couriers(), couriers()]);
  await Promise.all([GET(request()), GET(request("400001", "checkout"))]);
  assert.equal(calls.length, 3);
  assert.ok(event("auth.pending_join").sharedRequestId);
  assert.ok(logs.some(log => log.source === "checkout"));
  verifyRedaction();
} finally {
  globalThis.fetch = originalFetch;
  Object.assign(console, originalConsole);
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
console.log("PASS delivery estimate logs: correlation, cache, configuration, auth, redaction, invalid JSON, timeout/DNS, retry, provider errors, courier results and shared requests. No live API calls.");
