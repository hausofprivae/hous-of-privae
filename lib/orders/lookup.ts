import { orderTable } from "@/db/schema";
import { eq } from "drizzle-orm";
import { orderNumberPattern, orderReferenceSchema } from "./reference";

export function orderReferenceWhere(reference: string) {
  const value = orderReferenceSchema.parse(reference);
  return orderNumberPattern.test(value)
    ? eq(orderTable.orderNumber, value)
    : eq(orderTable.id, value);
}
