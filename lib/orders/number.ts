import { db } from "@/lib/db";
import { orderNumberCounter } from "@/db/schema";
import { sql } from "drizzle-orm";
import { formatOrderNumber, orderNumberYear } from "./reference";

// A single autocommitted UPSERT allocates a unique number across all instances.
// Call before the checkout transaction: failed checkouts leave harmless gaps,
// and the annual counter lock is never held while contacting the payment gateway.
export async function allocateOrderNumber(now = new Date()) {
  const year = orderNumberYear(now);
  const [counter] = await db.insert(orderNumberCounter).values({ year, lastNumber: 1 })
    .onConflictDoUpdate({
      target: orderNumberCounter.year,
      set: { lastNumber: sql`${orderNumberCounter.lastNumber} + 1` },
    }).returning({ sequence: orderNumberCounter.lastNumber });
  if (!counter) throw new Error("Unable to allocate order number");
  return formatOrderNumber(year, counter.sequence);
}
