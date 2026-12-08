import { compose } from "../composition.js";
import { orderId } from "../../modules/orders/index.js";
import { cents } from "../../kernel/money.js";
import { checkout } from "../../workflows/checkout/index.js";
const { orders, store } = compose();
const id = orderId("demo-001");
console.log(await checkout(orders, id, cents(1299n), 2));
console.log(await orders.cancel(id));
console.log("Outbox:", store.outbox());
