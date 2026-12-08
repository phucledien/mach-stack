import type { Cents } from "../../kernel/money.js";
import type { Orders, OrderId } from "../../modules/orders/index.js";
import { quote } from "../../modules/pricing/index.js";
export function checkout(orders: Orders, id: OrderId, unitPrice: Cents, quantity: number) {
  return orders.place(id, quote(unitPrice, quantity));
}
