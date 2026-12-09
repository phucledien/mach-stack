import type { Decision, Order, OrderId } from "../domain/order.js";
export type Snapshot = Readonly<{ order: Order; version: number }>;
// Adapter contract: check version, write order and append event atomically.
// expectedVersion=null means the record must not exist.
export interface OrderStore {
  read(id: OrderId): Promise<Snapshot | undefined>;
  commit(expectedVersion: number | null, decision: Decision): Promise<boolean>;
}
