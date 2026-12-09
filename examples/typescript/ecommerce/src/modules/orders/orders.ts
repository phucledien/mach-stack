import type { Orders } from "./contract.js";
import type { OrderStore } from "./ports/order-store.js";
import { placeOrder } from "./operations/place-order.js";
import { cancelOrder } from "./operations/cancel-order.js";
// Structural clock port keeps business module independent of platform implementations.
export function createOrders(store: OrderStore, clock: { now(): number }): Orders {
  return {
    place: (id, total) => placeOrder(store, id, total, clock.now()),
    cancel: (id) => cancelOrder(store, id, clock.now()),
    get: async (id) => (await store.read(id))?.order,
  };
}
