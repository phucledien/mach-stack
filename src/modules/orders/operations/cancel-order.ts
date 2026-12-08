import { err, ok } from "../../../kernel/result.js";
import type { OrderId } from "../domain/order.js";
import { cancel } from "../domain/state-machine.js";
import type { Orders } from "../contract.js";
import type { OrderStore } from "../ports/order-store.js";
export async function cancelOrder(store: OrderStore, id: OrderId, now: number): ReturnType<Orders["cancel"]> {
  if (!Number.isSafeInteger(now)) return err("INVALID_TIME");
  const snapshot = await store.read(id);
  if (!snapshot) return err("NOT_FOUND");
  const decision = cancel(snapshot.order, now);
  if (!decision.ok) return decision;
  return await store.commit(snapshot.version, decision.value) ? ok(decision.value.order) : err("CONFLICT");
}
