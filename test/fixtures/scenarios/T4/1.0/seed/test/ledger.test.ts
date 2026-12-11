import assert from 'node:assert/strict';
import { it } from 'node:test';

it('sums the entries', async () => {
  const { balance } = await import('../src/ledger.js');
  assert.equal(balance([{ amount: 2 }, { amount: 3 }]), 5);
});
