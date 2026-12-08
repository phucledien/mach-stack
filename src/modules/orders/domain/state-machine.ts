import { err, ok, type Result } from "../../../kernel/result.js";
import type { Cents } from "../../../kernel/money.js";
import type { Decision, Order, OrderId } from "./order.js";
export function place(id: OrderId, total: Cents, now: number): Decision {
  return { order: { id, total, createdAt: now, status: "pending" }, event: { type: "OrderPlaced", orderId: id, at: now } };
}
export function cancel(order: Order, now: number): Result<Decision, "ALREADY_CANCELLED" | "INVALID_TIME"> {
  if (order.status === "cancelled") return err("ALREADY_CANCELLED");
  if (now < order.createdAt) return err("INVALID_TIME");
  return ok({ order: { ...order, status: "cancelled", cancelledAt: now }, event: { type: "OrderCancelled", orderId: order.id, at: now } });
}
