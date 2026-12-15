import { z } from "zod";

export const orderNumberPattern = /^HOP-\d{4}-\d{5,}$/;
export const orderReferenceSchema = z.string().trim().max(64).transform(value => value.toUpperCase())
  .pipe(z.union([z.string().uuid(), z.string().regex(orderNumberPattern)]));

export function orderNumberYear(now = new Date()) {
  return Number(new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata", year: "numeric" }).format(now));
}

export function formatOrderNumber(year: number, sequence: number) {
  if (!Number.isInteger(year) || year < 1000 || year > 9999 || !Number.isSafeInteger(sequence) || sequence < 1) {
    throw new Error("Invalid order number allocation");
  }
  return `HOP-${year}-${String(sequence).padStart(5, "0")}`;
}
