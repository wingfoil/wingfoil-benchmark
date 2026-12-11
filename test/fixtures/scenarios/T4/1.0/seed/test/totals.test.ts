import assert from 'node:assert/strict';
import { it } from 'node:test';

it('an empty ledger is zero', async () => {
  const { balance } = await import('../src/ledger.js');
  assert.equal(balance([]), 0);
});
