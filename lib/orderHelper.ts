import { orderItemsTable, orderTable } from "@/db/schema";
import { db } from "./db";
import { allocateOrderNumber } from "./orders/number";

export const createNewMasterOrder = async (order: any) => {
  try {
    const result = await db
      .insert(orderTable)
      .values({ totalAmountPaid: 0, ...order, orderNumber: await allocateOrderNumber() })
      .returning();
      return result ? result[0]?.id : null;
  } catch (error) {
    return { msg: "error: ", error };
  }
};

export const createProductOrder = async (order: any) => {
  const insertOrderDetails = order?.productDetails?.map((item: any) => {
    return {
      orderId: order.orderId as string,
      productId: item.id,
      productVariantId: item.variantId ?? null,
      quantity: item.quantity,
      size: item.size,
      color: item.color,
      variant: item.variant ?? "stitched",
    };
  });
  try {
    const result = await db
      .insert(orderItemsTable)
      .values(insertOrderDetails)
      .returning();
    return result ? result : null;
  } catch (error) {
    return { msg: "error: ", error };
  }
};
