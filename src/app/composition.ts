import { createOrders, MemoryOrderStore } from "../modules/orders/wiring.js";
import { systemClock, type Clock } from "../platform/runtime/clock.js";
export function compose(clock: Clock = systemClock) {
  const store = new MemoryOrderStore();
  return { orders: createOrders(store, clock), store };
}
