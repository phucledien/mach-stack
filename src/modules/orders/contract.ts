import type { Cents } from "../../kernel/money.js";
import type { Result } from "../../kernel/result.js";
import type { Order, OrderId } from "./domain/order.js";
export type OrderError = "ALREADY_EXISTS" | "NOT_FOUND" | "ALREADY_CANCELLED" | "CONFLICT" | "INVALID_TIME";
export interface Orders {
  place(id: OrderId, total: Cents): Promise<Result<Order, OrderError>>;
  cancel(id: OrderId): Promise<Result<Order, OrderError>>;
  get(id: OrderId): Promise<Order | undefined>;
}
