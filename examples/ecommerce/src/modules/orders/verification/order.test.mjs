import test from 'node:test';
import assert from 'node:assert/strict';
import { orderId } from '../../../../dist/modules/orders/index.js';
import { place, cancel } from '../../../../dist/modules/orders/domain/state-machine.js';
import { validOrder } from '../../../../dist/modules/orders/domain/invariants.js';
import { cents } from '../../../../dist/kernel/money.js';
test('REQ-02: cancellation is terminal and time cannot move backward', () => {
  const p = place(orderId('a'), cents(20n), 100).order;
  assert.equal(cancel(p, 99).ok, false);
  const c = cancel(p, 100);
  assert.equal(c.ok, true);
  assert.equal(cancel(c.value.order, 101).ok, false);
});
test('INV-01: generated valid orders preserve total and timestamps through cancellation', () => {
  // Deterministic generated cases, not a full property-testing framework.
  for (let i = 0; i < 512; i++) {
    const p = place(orderId(`id-${i}`), cents(BigInt(i * 137)), i).order;
    const result = cancel(p, i + 50);
    assert.equal(result.ok, true);
    assert.equal(result.value.order.total, p.total);
    assert.equal(result.value.order.id, p.id);
    assert.equal(result.value.order.createdAt, p.createdAt);
    assert.equal(validOrder(result.value.order), true);
  }
});
