import type { Cents } from "../../../kernel/money.js";
declare const idBrand: unique symbol;
export type OrderId = string & { readonly [idBrand]: true };
export function orderId(value: string): OrderId {
  if (!value.trim()) throw new RangeError("Empty order ID");
  return value as OrderId;
}
type Base = Readonly<{ id: OrderId; total: Cents; createdAt: number }>;
export type PendingOrder = Base & Readonly<{ status: "pending" }>;
export type CancelledOrder = Base & Readonly<{ status: "cancelled"; cancelledAt: number }>;
export type Order = PendingOrder | CancelledOrder;
export type OrderEvent = Readonly<{ type: "OrderPlaced" | "OrderCancelled"; orderId: OrderId; at: number }>;
export type Decision = Readonly<{ order: Order; event: OrderEvent }>;
