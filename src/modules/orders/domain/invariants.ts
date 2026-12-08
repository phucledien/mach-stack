import type { Order } from "./order.js";
export function validOrder(order: Order): boolean {
  return order.total >= 0n && Number.isSafeInteger(order.createdAt) &&
    (order.status === "pending" || (Number.isSafeInteger(order.cancelledAt) && order.cancelledAt >= order.createdAt));
}
