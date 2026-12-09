import { err, ok } from "../../../kernel/result.js";
import type { Cents } from "../../../kernel/money.js";
import type { OrderId } from "../domain/order.js";
import { place } from "../domain/state-machine.js";
import type { Orders } from "../contract.js";
import type { OrderStore } from "../ports/order-store.js";
export async function placeOrder(store: OrderStore, id: OrderId, total: Cents, now: number): ReturnType<Orders["place"]> {
  if (!Number.isSafeInteger(now)) return err("INVALID_TIME");
  const decision = place(id, total, now);
  return await store.commit(null, decision) ? ok(decision.order) : err("ALREADY_EXISTS");
}
