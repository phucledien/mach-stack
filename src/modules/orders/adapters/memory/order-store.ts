import type { Decision, OrderEvent, OrderId } from "../../domain/order.js";
import { validOrder } from "../../domain/invariants.js";
import type { OrderStore, Snapshot } from "../../ports/order-store.js";
// Single-process demo only. No awaits inside commit's critical section.
export class MemoryOrderStore implements OrderStore {
  private readonly records = new Map<OrderId, Snapshot>();
  private readonly events: OrderEvent[] = [];
  async read(id: OrderId): Promise<Snapshot | undefined> {
    const value = this.records.get(id);
    return value ? structuredClone(value) : undefined;
  }
  async commit(expectedVersion: number | null, decision: Decision): Promise<boolean> {
    const current = this.records.get(decision.order.id);
    if ((current?.version ?? null) !== expectedVersion) return false;
    if (!validOrder(decision.order)) throw new Error("Invalid order");
    this.records.set(decision.order.id, { order: structuredClone(decision.order), version: (expectedVersion ?? 0) + 1 });
    this.events.push(structuredClone(decision.event));
    return true;
  }
  outbox(): readonly OrderEvent[] { return structuredClone(this.events); }
}
