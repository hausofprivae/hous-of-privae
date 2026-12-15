# HOP order numbers and customer emails

Orders retain UUID primary keys and relationships. `orderNumber` is their public reference: `HOP-YYYY-NNNNN`, starting at `00001` each year in Asia/Kolkata. The series grows past five digits when needed.

`order_number_counter` allocates numbers with an atomic PostgreSQL UPSERT, outside the checkout transaction. Failed or repeated attempts can leave gaps; allocated numbers are never recycled. Idempotent gift-card checkouts return the original saved order number.

Checkout responses include `orderNumber` alongside `internalOrderId` (UUID) and `orderId` (Razorpay's ID, or null for a fully gift-card-funded order). Payment verification retains its existing UUID `orderId` meaning and also returns `orderNumber`. Do not interchange these identifiers.

Tracking, admin order routes, payment resumption and fully gift-card-funded confirmation retries accept HOP references or UUID aliases. Tracking still requires the order email, and private endpoints retain their authentication/ownership checks. Foreign keys and financial idempotency keys use UUIDs.

## Dispatch and notifications

To mark an order dispatched or shipped, enter courier name, tracking number and expected delivery date in admin. The date must be today or later in India. Shipment details are saved on the order and copied into its status event, so retrying an email uses the original dispatch details. Shipment information is also shown on the tracking page.

Customer confirmations and dispatch emails use the supplied ivory/gold/burgundy designs, purchase snapshots, HOP references and links to the order tracking page. Confirmation estimates are **10–12 business days**. Customer care is `privaecare@hausofprivae.com`. No invoice downloads or sample legal details are claimed.

## Database prerequisite

This change only updates Drizzle schema declarations. It does not generate or apply migrations, execute backfills, or change any database. Before deploying, separately apply the declared order number column/unique constraint, annual counter table, shipment columns and event shipment snapshot column. There are no existing orders to backfill, as confirmed for this task. Do not deploy code that queries these columns before the database has them.

## Local verification

Run `node tests/run-order-number-tests.mjs`, `node tests/run-gift-wrap-tests.mjs` and `npx tsc --noEmit --incremental false`.

The order-number runner mocks the database, Razorpay and SES, and checks allocation protocol, rollover, payment identifiers, checkout retries, lookup authorization, dispatch validation, notification snapshots and email rendering. Mock concurrency does not establish PostgreSQL locking behavior. Existing database integration runners create disposable tables; they were not run as part of this schema-only task.
