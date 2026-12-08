import test from 'node:test';
import assert from 'node:assert/strict';
import { compose } from '../../dist/app/composition.js';
import { orderId } from '../../dist/modules/orders/index.js';
import { cents } from '../../dist/kernel/money.js';
import { checkout } from '../../dist/workflows/checkout/index.js';
import { ManualClock } from '../../dist/platform/runtime/manual-clock.js';
test('REQ-01 / REQ-03: checkout quotes exact money and rejects duplicate order IDs', async () => {
  const { orders, store } = compose(new ManualClock(100)); const id = orderId('a');
  const results = await Promise.all(Array.from({length: 20}, () => checkout(orders,id,cents(1299n),2)));
  assert.equal(results.filter(r=>r.ok).length,1);
  assert.equal((await orders.get(id)).total,2598n);
  assert.equal(store.outbox().length,1);
});
test('REQ-02 / REQ-04: competing cancels produce one transition and one event', async () => {
  const clock = new ManualClock(100); const {orders,store}=compose(clock); const id=orderId('b');
  await orders.place(id,cents(1n)); clock.advance(50);
  const results = await Promise.all(Array.from({length: 20},()=>orders.cancel(id)));
  assert.equal(results.filter(r=>r.ok).length,1);
  assert.equal((await orders.get(id)).cancelledAt,150);
  assert.deepEqual(store.outbox().map(e=>e.type),['OrderPlaced','OrderCancelled']);
});
test('invalid quantity is rejected before persistence', async () => {
  const {orders,store}=compose();
  assert.throws(()=>checkout(orders,orderId('bad'),cents(10n),0),RangeError);
  assert.equal(store.outbox().length,0);
});
