import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryOrderStore } from '../../../../dist/modules/orders/wiring.js';
import { place, cancel } from '../../../../dist/modules/orders/domain/state-machine.js';
import { orderId } from '../../../../dist/modules/orders/index.js';
import { cents } from '../../../../dist/kernel/money.js';
// Reuse this contract suite for any future persistence adapter.
function contract(name, create) {
  test(`${name}: atomic CAS and outbox contract`, async () => {
    const store = create(); const id = orderId('c');
    const p = place(id, cents(99n), 10);
    assert.equal(await store.commit(null, p), true);
    assert.equal(await store.commit(null, p), false);
    const s = await store.read(id);
    const c = cancel(s.order, 11).value;
    assert.equal(await store.commit(s.version, c), true);
    assert.equal(await store.commit(s.version, c), false);
    assert.deepEqual(store.outbox().map(e => e.type), ['OrderPlaced', 'OrderCancelled']);
    assert.equal((await store.read(id)).order.status, 'cancelled');
  });
}
contract('memory', () => new MemoryOrderStore());
