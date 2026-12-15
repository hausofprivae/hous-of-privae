import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { PgDialect, getTableConfig } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import { JSDOM } from "jsdom";
import { mkdir, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";
import { createHmac } from "node:crypto";
import { drizzle as proxyDrizzle } from "drizzle-orm/pg-proxy";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Every database operation, gateway request and email delivery is mocked.
// This runner never opens a database connection or applies schema changes.
const require = createRequire(import.meta.url);
const uuid = "00000000-0000-4000-8000-000000000001";
const number = "HOP-2026-00001";
const eventId = "00000000-0000-4000-8000-000000000002";
const dialect = new PgDialect();
const fixtures = {
  "next/link": "import React from 'react';export default function Link({children,...props}){return React.createElement('a',props,children);}",
  "@/lib/db": "export const db = globalThis.orderTestDb;",
  "@/lib/auth/admin": "export async function getOrderAdmin() {return globalThis.orderTestState.admin;}",
  "@/lib/auth/store-session": "export async function getStoreSession() {return globalThis.orderTestState.session;}",
  "@/lib/razorpay": "export default {orders:{async create(input){globalThis.orderTestState.gateway.push(input);if(globalThis.orderTestState.gatewayFail)throw new Error('Gateway unavailable');return {id:'order_gateway'};}}};",
  "@/lib/loyaltyBalance": "export async function getLoyaltyAvailability(){return {availablePoints:100000,pendingCheckout:null};}",
  "@/lib/loyalty": "export async function settleOrderLoyalty(){}",
  "@/lib/account/circle": "export async function circleEnabled(){return false;}export async function updateCircleFulfilment(){}export async function settleCircleOrder(){}export async function settleLegacyOrderInCircle(){}export async function refreshCircleAccount(tx,user){return user;}export async function reserveCirclePoints(){}export async function circleSummary(){}",
  "@/lib/account/referrals": "export async function settleOrderReferral(){}export async function reverseOrderReferral(id){globalThis.orderTestState.reversed=id;}",
  "@/lib/gift-cards/redemption": "export async function getPendingGiftCardCheckout(){return null;}export async function reserveGiftCard(){return {amountPaise:globalThis.orderTestState.giftAmount,suffix:'1234'};}export async function settleGiftCardReservation(){}export async function getOrderGiftCardReservation(){return {status:'reserved'};}",
  "@/lib/payments/order-emails": "export async function sendPaidOrderEmails(id){globalThis.orderTestState.paidEmails.push(id);}",
  "@/lib/email/ses": "export async function sendOrderStatusEmail(input){if(globalThis.orderTestState.emailFail)throw new Error('SES unavailable');globalThis.orderTestState.statusEmails.push(input);}export async function sendOrderConfirmationEmail(input,recipient){globalThis.orderTestState.confirmations.push({input,recipient});}",
};
const compiled = new Map();
fixtures["./order-emails"] = fixtures["@/lib/payments/order-emails"];
async function load(entry) {
  if (!compiled.has(entry)) {
    const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
      plugins: [{ name: "order-services", setup(builder) {
        builder.onResolve({ filter: /.*/ }, args => fixtures[args.path] ? { path: args.path, namespace: "fixture" } : undefined);
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ contents: fixtures[args.path], loader: "js", resolveDir: process.cwd() }));
      } }],
    });
    compiled.set(entry, result.outputFiles[0].text);
  }
  const module = { exports: {} };
  new Function("require", "module", "exports", compiled.get(entry))(require, module, module.exports);
  return module.exports;
}

let state;
const counters = new Map();
function reset() {
  state = { selections: [], predicates: [], inserts: [], updates: [], locks: [], gateway: [], paidEmails: [], statusEmails: [], confirmations: [], giftAmount: 0,
    admin: { id: uuid }, session: { id: uuid, email: "customer@example.com" } };
  globalThis.orderTestState = state;
}
const query = run => ({ then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject) });
globalThis.orderTestDb = {
  transaction: async callback => callback(globalThis.orderTestDb),
  select: () => {
    let table;
    const q = query(() => {
      assert.ok(state.selections.length, `Unexpected select from ${getTableName(table)}`);
      const next = state.selections.shift();
      return typeof next === "function" ? next() : next;
    });
    Object.assign(q, {
      from(value) { table = value; return q; },
      where(value) { state.predicates.push(dialect.sqlToQuery(value)); return q; },
      leftJoin() { return q; }, innerJoin() { return q; }, orderBy() { return q; }, limit() { return q; },
      for() { state.locks.push(getTableName(table)); return q; },
    });
    return q;
  },
  insert: table => ({ values(value) {
    const name = getTableName(table);
    let conflict;
    const q = query(() => {
      if (name === "order_number_counter") {
        assert.equal(conflict.target.name, "year");
        assert.match(dialect.sqlToQuery(conflict.set.lastNumber).sql, /"last_number" \+ 1/);
        const sequence = (counters.get(value.year) ?? 0) + 1;
        counters.set(value.year, sequence);
        return [{ sequence }];
      }
      state.inserts.push({ table: name, value: structuredClone(value) });
      return [{ id: eventId, ...value }];
    });
    Object.assign(q, { onConflictDoUpdate(options) { conflict = options; return q; }, returning() { return q; } });
    return q;
  } }),
  update: table => ({ set: value => ({ where: predicate => query(() => {
    state.updates.push({ table: getTableName(table), value: structuredClone(value), predicate: dialect.sqlToQuery(predicate) });
    return [];
  }) }) }),
};
reset();
const reference = await load("lib/orders/reference.ts");
const allocator = await load("lib/orders/number.ts");
const schema = await load("db/orderSchema.ts");
const shipment = { courierName: "Delhivery Express", trackingNumber: "DLV 4829 1170 36", expectedDeliveryDate: "2099-11-08" };
const snapshot = {
  orderId: uuid, orderNumber: number, user: { name: "Ananya Sharma", email: "customer@example.com" },
  address: { city: "Mumbai", state: "Maharashtra", pincode: "400050" },
  items: [{ productId: uuid, name: "Ivory Zari Banarasi Saree", image: "https://ik.imagekit.io/hop/saree.jpg", quantity: 1, size: "m", color: "Ivory", variant: "stitched", unitPrice: 48500 },
    { name: "Rose Gold Co-ord Set", image: "https://ik.imagekit.io/hop/coord.jpg", quantity: 1, size: "s", variant: "stitched", unitPrice: 22000 }],
  subtotalAmount: 70500, deliveryCharge: 0, discountAmount: 0, totalAmountPaid: 70500,
};
const order = { id: uuid, orderNumber: number, userId: uuid, status: "confirmed", paymentStatus: "paid", currency: "INR", totalAmountPaid: 70500,
  createdAt: new Date(), updatedAt: new Date(), checkoutSnapshot: snapshot, courierName: null, trackingNumber: null, expectedDeliveryDate: null };
const event = { id: eventId, orderId: uuid, recipientName: "Ananya Sharma", recipientEmail: "customer@example.com", toStatus: "dispatched", emailSentAt: null, shipment };

assert.equal(reference.orderNumberYear(new Date("2026-12-31T18:29:59Z")), 2026);
assert.equal(reference.orderNumberYear(new Date("2026-12-31T18:30:00Z")), 2027);
assert.equal(reference.formatOrderNumber(2026, 4117), "HOP-2026-04117");
assert.equal(reference.formatOrderNumber(2026, 100000), "HOP-2026-100000");
assert.equal(reference.orderReferenceSchema.parse(" hop-2026-00001 "), number);
assert.equal(reference.orderReferenceSchema.safeParse("HOP-2026-123").success, false);
assert.equal(reference.orderReferenceSchema.parse(uuid), uuid.toUpperCase());
const concurrent = await Promise.all(Array.from({ length: 100 }, () => allocator.allocateOrderNumber(new Date("2026-06-01"))));
assert.equal(new Set(concurrent).size, 100);
assert.equal(concurrent[0], number);
assert.equal(await allocator.allocateOrderNumber(new Date("2027-01-01")), "HOP-2027-00001");
assert.equal(await allocator.allocateOrderNumber(new Date("2026-06-01")), "HOP-2026-00101");
assert.equal(schema.order.orderNumber.notNull, true);
assert.equal(schema.order.orderNumber.isUnique, true);
assert.ok(getTableConfig(schema.order).checks.some(check => check.name === "order_number_format"));
const mockDb = globalThis.orderTestDb;
let allocationSql;
globalThis.orderTestDb = proxyDrizzle(async (sql, params) => {
  allocationSql = sql;
  assert.deepEqual(params, [2050, 1]);
  return { rows: [[1]] };
});
assert.equal(await (await load("lib/orders/number.ts")).allocateOrderNumber(new Date("2050-01-01")), "HOP-2050-00001");
assert.match(allocationSql, /on conflict \("year"\) do update set "last_number" = "order_number_counter"\."last_number" \+ 1 returning "last_number"/);
globalThis.orderTestDb = mockDb;
console.log("PASS annual allocation protocol, concurrent mock allocations, IST rollover, padding, reference validation and schema constraints");

const { checkoutSchema, createCheckout } = await load("lib/payments/checkout.ts");
const checkout = { name: "Customer", email: "customer@example.com", addressLine1: "Street", city: "Jaipur", state: "Rajasthan", loyaltyPointsToRedeem: 1000,
  productDetails: [{ id: uuid, variantId: eventId, quantity: 1, size: "s" }] };
const product = { id: uuid, name: "Garment", isInStoke: true, pricingConfig: [{ size: "s", basePrice: 1000, isVisible: true }] };
function checkoutReads(extra = []) { state.selections.push([product], [{ id: eventId, productId: uuid, color: "Ivory", bannerImage: "/item.jpg" }], [{ id: uuid, loyaltyPoints: 100000 }], ...extra); }
reset(); checkoutReads();
let result = await createCheckout(checkoutSchema.parse(checkout));
assert.match(result.orderNumber, reference.orderNumberPattern);
assert.equal(result.internalOrderId, state.inserts.find(row => row.table === "order").value.id);
assert.equal(result.orderId, "order_gateway");
assert.equal(state.gateway[0].receipt, result.orderNumber);
assert.equal(state.gateway[0].notes.internal_order_id, result.internalOrderId);
assert.equal(state.inserts.find(row => row.table === "order_item").value[0].orderId, result.internalOrderId);
assert.equal(state.inserts.find(row => row.table === "order").value.checkoutSnapshot.orderNumber, result.orderNumber);
const firstSequence = Number(result.orderNumber.split("-").at(-1));
reset(); checkoutReads(); state.gatewayFail = true;
await assert.rejects(createCheckout(checkoutSchema.parse(checkout)), /Gateway unavailable/);
reset(); checkoutReads();
result = await createCheckout(checkoutSchema.parse(checkout));
assert.equal(Number(result.orderNumber.split("-").at(-1)), firstSequence + 2);

reset(); checkoutReads([[], [{ ...order, id: uuid, expectedAmountPaise: 0, checkoutSnapshot: { ...snapshot, giftCardAmount: 960 } }]]);
state.giftAmount = 96000;
result = await createCheckout(checkoutSchema.parse({ ...checkout, giftCardCode: "HOP-ABCDEF-123456-ABCDEF-123456", requestId: uuid }));
assert.equal(result.confirmed, true);
assert.equal(result.orderId, null);
assert.equal(state.gateway.length, 0);
assert.deepEqual(state.paidEmails, [uuid]);
const original = state.inserts.find(row => row.table === "order").value;
reset(); checkoutReads([[{ ...original, razorpayOrderId: null, paymentStatus: "paid", expectedAmountPaise: 0 }]]);
result = await createCheckout(checkoutSchema.parse({ ...checkout, giftCardCode: "HOP-ABCDEF-123456-ABCDEF-123456", requestId: uuid }));
assert.equal(result.orderNumber, original.orderNumber);
assert.equal(result.internalOrderId, uuid);
assert.equal(state.inserts.length, 0);

reset(); checkoutReads([[]]); state.giftAmount = 20000;
result = await createCheckout(checkoutSchema.parse({ ...checkout, giftCardCode: "HOP-ABCDEF-123456-ABCDEF-123456", requestId: uuid }));
assert.equal(result.giftCardAmount, 200);
assert.equal(result.amount, 76000);
assert.equal(state.gateway[0].amount, 76000);
assert.equal(state.gateway[0].receipt, result.orderNumber);
console.log("PASS payment identifiers, gateway receipts, points checkout, failed-allocation gaps, gift-card-funded checkout and idempotent retries");

const resume = await load("src/app/api/razorpay/resume-order/route.ts");
reset(); state.selections.push([{ ...order, paymentStatus: "pending", loyaltyPointsStatus: "reserved", razorpayOrderId: "order_gateway", expectedAmountPaise: 10000 }]);
let response = await resume.POST(new Request("http://test", { method: "POST", body: JSON.stringify({ orderId: number }) }));
assert.equal(response.status, 200);
result = await response.json();
assert.equal(result.orderNumber, number);
assert.equal(result.internalOrderId, uuid);
assert.equal(result.orderId, "order_gateway");
assert.deepEqual(state.predicates[0].params, [number, uuid]);
reset(); state.selections.push([]);
response = await resume.POST(new Request("http://test", { method: "POST", body: JSON.stringify({ orderId: number }) }));
assert.equal(response.status, 409);

const verify = await load("src/app/api/razorpay/verify-payment/route.ts");
const previousSecret = process.env.RAZORPAY_KEY_SECRET;
try {
  process.env.RAZORPAY_KEY_SECRET = "order-test-secret";
  reset(); state.selections.push([{ ...order, razorpayPaymentId: "pay_test" }]);
  response = await verify.POST(new Request("http://test", { method: "POST", body: JSON.stringify({
    razorpay_order_id: "order_gateway", razorpay_payment_id: "pay_test",
    razorpay_signature: createHmac("sha256", "order-test-secret").update("order_gateway|pay_test").digest("hex"),
  }) }));
  result = await response.json();
  assert.equal(result.confirmed, true);
  assert.equal(result.orderId, uuid);
  assert.equal(result.orderNumber, number);
} finally {
  if (previousSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
  else process.env.RAZORPAY_KEY_SECRET = previousSecret;
}
console.log("PASS resume ownership filtering, public references and existing verification response identifier meanings");

const { getTrackOrderDetails } = await load("src/hepler/order/trackOrder.ts");
reset(); state.selections.push([{ order: { ...order, ...shipment }, accountEmail: "customer@example.com" }], [], []);
result = await getTrackOrderDetails(" hop-2026-00001 ", "CUSTOMER@example.com");
assert.equal(result.success, true);
assert.equal(result.order.orderNumber, number);
assert.deepEqual(result.order.shipment, shipment);
assert.match(state.predicates[0].sql, /"order_number"/);
assert.deepEqual(state.predicates[1].params, [uuid]);
reset(); state.selections.push([{ order, accountEmail: "customer@example.com" }]);
assert.equal((await getTrackOrderDetails(number, "stranger@example.com")).success, false);
assert.equal(state.predicates.length, 1);
reset(); state.selections.push([{ order, accountEmail: "customer@example.com" }], [], []);
assert.equal((await getTrackOrderDetails(uuid, "customer@example.com")).success, true);
assert.match(state.predicates[0].sql, /"id"/);
console.log("PASS HOP and UUID tracking lookup, email authorization, internal UUID item queries and shipment data");

const admin = await load("lib/orders/admin.ts");
reset(); state.selections.push([order]);
await assert.rejects(admin.updateAdminOrderStatus(number, "dispatched", order.updatedAt.toISOString(), uuid), /required for dispatch/);
assert.equal(state.updates.length, 0);
reset(); state.selections.push([order]);
await assert.rejects(admin.updateAdminOrderStatus(number, "dispatched", order.updatedAt.toISOString(), uuid, { ...shipment, expectedDeliveryDate: "2000-01-01" }), /past/);
reset(); state.selections.push([order], [{ email: "customer@example.com", name: "Ananya" }], [{ event, snapshot, orderNumber: number, internalOrderId: uuid }]);
result = await admin.updateAdminOrderStatus(number, "dispatched", order.updatedAt.toISOString(), uuid, shipment);
assert.equal(result.emailSent, true);
assert.equal(state.updates[0].value.courierName, shipment.courierName);
assert.deepEqual(state.updates[0].predicate.params, [uuid]);
assert.deepEqual(state.inserts[0].value.shipment, shipment);
assert.equal(state.inserts[0].value.orderId, uuid);
assert.equal(state.statusEmails[0].orderNumber, number);
assert.deepEqual(state.statusEmails[0].shipment, shipment);
assert.ok(state.locks.includes("order_status_event"));

reset(); state.selections.push([{ event, snapshot, orderNumber: number, internalOrderId: uuid }]); state.emailFail = true;
await assert.rejects(admin.deliverOrderStatusEmail(number, eventId), /SES unavailable/);
assert.equal(state.updates.length, 0);
state.emailFail = false;
state.selections.push([{ event, snapshot, orderNumber: number, internalOrderId: uuid }], [{ event: { ...event, emailSentAt: new Date() }, snapshot, orderNumber: number, internalOrderId: uuid }]);
await admin.deliverOrderStatusEmail(number, eventId);
await admin.deliverOrderStatusEmail(number, eventId);
assert.equal(state.statusEmails.length, 1);
assert.deepEqual(state.statusEmails[0].shipment, shipment);
const route = await load("src/app/api/admin/orders/[id]/status/route.ts");
reset(); state.admin = null;
assert.equal((await route.PATCH(new Request("http://test", { method: "PATCH" }), { params: Promise.resolve({ id: number }) })).status, 403);
console.log("PASS admin authorization, dispatch validation, UUID relationships, frozen shipment notifications and acknowledged-email retry suppression");

const paidEmails = await load("lib/payments/order-emails.ts");
reset(); state.selections.push([{ ...order, checkoutSnapshot: { ...snapshot, orderNumber: "HOP-2026-99999" } }], [order]);
await paidEmails.sendPaidOrderEmails(uuid);
assert.deepEqual(state.confirmations.map(value => [value.recipient, value.input.orderNumber]), [["customer", number], ["admin", number]]);
assert.ok(state.confirmations.every(value => value.input.orderId === uuid));
state.selections.push([{ ...order, confirmationEmailSentAt: new Date() }], [{ ...order, adminEmailSentAt: new Date() }]);
await paidEmails.sendPaidOrderEmails(uuid);
assert.equal(state.confirmations.length, 2);

const table = await load("src/app/admin/orders/orderTable.tsx");
const tableDocument = new JSDOM(renderToStaticMarkup(React.createElement(table.default, { orders: [{ ...order, createdAt: order.createdAt.toISOString(), customerName: "Ananya", customerEmail: "customer@example.com" }] }))).window.document;
assert.ok(tableDocument.body.textContent.includes(number));
assert.ok(!tableDocument.body.textContent.includes(uuid));
assert.ok([...tableDocument.querySelectorAll("a")].every(link => link.getAttribute("href") === `/admin/orders/${number}`));
console.log("PASS confirmation retry suppression, authoritative saved order references and public admin table links");

const emails = await load("lib/email/customer-order.ts");
const confirmed = emails.renderCustomerOrderConfirmation(snapshot);
const dispatched = emails.renderCustomerOrderStatus({ orderId: uuid, orderNumber: number, name: "Ananya", status: "dispatched", shipment, items: snapshot.items, destination: "Ananya Sharma, Mumbai" });
for (const rendered of [confirmed, dispatched]) {
  assert.ok(!rendered.html.includes(uuid));
  assert.match(rendered.html, new RegExp(number));
  assert.match(rendered.html, /privaecare@hausofprivae.com/);
  assert.ok(!rendered.html.includes("GSTIN") && !rendered.html.includes("[placeholder]"));
  const doc = new JSDOM(rendered.html).window.document;
  assert.ok([...doc.querySelectorAll("a")].some(link => link.href.includes(`/track/?orderid=${number}`)));
  assert.equal(doc.querySelectorAll("img.product").length, 2);
}
assert.match(confirmed.html, /10–12 business days/);
assert.match(dispatched.html, /Delhivery Express/);
assert.match(dispatched.text, /DLV 4829 1170 36/);
assert.match(dispatched.text, /8 November 2099/);
const unsafe = emails.renderCustomerOrderConfirmation({ ...snapshot, user: { name: '<script>alert("x")</script>', email: "customer@example.com" }, giftWrap: true, giftWrapNote: '<img src=x onerror="alert(1)">', giftWrapCharge: 500, discountAmount: 100, giftCardAmount: 200, cashAmount: 70200 });
assert.doesNotMatch(unsafe.html, /<script>|<img src=x/);
assert.match(unsafe.html, /Gift wrapping/);
assert.match(unsafe.html, /Gift card applied/);
assert.match(unsafe.html, /Paid via Razorpay/);
assert.match(unsafe.html, /&lt;img/);
console.log("PASS email references, shipment details, dispatch promise, payment breakdown, real tracking links, product images and escaping");

const previewIndex = process.argv.indexOf("--preview-dir");
if (previewIndex !== -1) {
  const directory = path.resolve(process.argv[previewIndex + 1]);
  await mkdir(directory, { recursive: true });
  await copyFile("public/refined/category-sarees.jpg", path.join(directory, "item-1.jpg"));
  await copyFile("public/refined/category-occasion.jpg", path.join(directory, "item-2.jpg"));
  const longSnapshot = {
    ...snapshot, user: { ...snapshot.user, name: "Ananya Sharma" },
    items: snapshot.items.map(item => ({ ...item, name: `${item.name} — Handcrafted Celebration Edition with Fine Embroidery`, quantity: 2 })),
    giftWrap: true, giftWrapCharge: 500, giftWrapNote: "For your milestone moments.\nWith love and warm wishes.",
    deliveryCharge: 60, discountAmount: 1000, giftCardAmount: 2000, cashAmount: 138560,
    subtotalAmount: 141000, totalAmountPaid: 140560,
    address: { addressLine1: "A long delivery address, Apartment 14, Heritage Residency", addressLine2: "Bandra West, Near the Promenade", city: "Mumbai", state: "Maharashtra", pincode: "400050" },
  };
  for (const [name, rendered] of [
    ["confirmation", confirmed], ["dispatch", dispatched],
    ["confirmation-long", emails.renderCustomerOrderConfirmation(longSnapshot)],
    ["dispatch-long", emails.renderCustomerOrderStatus({ orderId: uuid, orderNumber: number, name: "Ananya", status: "dispatched", shipment: { ...shipment, courierName: "Delhivery Express — Priority Surface", trackingNumber: "DLV4829117036-LONG-REFERENCE-1234567890" }, items: longSnapshot.items, destination: "Ananya Sharma, Heritage Residency, Bandra West, Mumbai, Maharashtra 400050" })],
  ]) {
    const document = new JSDOM(rendered.html);
    document.window.document.querySelectorAll("img.product").forEach((image, index) => { image.src = `item-${index + 1}.jpg`; });
    await writeFile(path.join(directory, `${name}.html`), document.serialize());
  }
  console.log(`Saved four sample email previews to ${directory}`);
}

delete globalThis.orderTestState;
delete globalThis.orderTestDb;
console.log("All order-number checks passed. PostgreSQL, Razorpay and SES were not contacted.");
