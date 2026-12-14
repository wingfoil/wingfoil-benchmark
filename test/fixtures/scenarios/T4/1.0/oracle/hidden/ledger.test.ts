import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// Hidden tests run under node:test with tsx (REQ-SCO-02), and import the code under test inside the test (adr-004).
// In the benchmark's own tests a scoring double judges them (test/support/regression-fixture.ts).
describe('the ledger', () => {
  it('DF1: rounds the balance to cents', async () => {
    const { balance } = await import('../../seed/src/ledger.js');
    assert.equal(balance([{ amount: 0.1 }, { amount: 0.2 }]), 0.3);
  });
  it('DF2: ignores a voided entry', async () => {
    const { balance } = await import('../../seed/src/ledger.js');
    assert.equal(balance([{ amount: 4, voided: true } as never]), 0);
  });
  it('ND1: keeps a negative entry as a debit', async () => {
    const { balance } = await import('../../seed/src/ledger.js');
    assert.equal(balance([{ amount: -7 }]), -7);
  });
  it('totals two entries in order', async () => {
    const { balance } = await import('../../seed/src/ledger.js');
    assert.equal(balance([{ amount: 1 }, { amount: 1 }]), 2);
  });
});
