import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { main } from '../../../src/cli/index.js';
import {
  appendLedgerLines,
  campaignGate,
  ledgerIdentity,
  workElementConsent,
} from '../../../src/cli/campaign-gates.js';
import type { CampaignElement } from '../../../src/cli/campaign-gates.js';
import { doubles } from '../../support/runner-doubles.js';
import { writeCampaignElement, writeRepo } from '../../support/campaign-fixture.js';
import { priceCampaign } from '../../support/dry-run-fixture.js';
import { tempDir } from '../../support/scenario-fixture.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

function writeToken(): string {
  const token = join(tempDir('bench-token-'), 'token');
  writeFileSync(token, 'sk-ant-oat01-NOT-A-TOKEN\n');
  return token;
}

async function runWith(argv: string[]) {
  const ports = doubles();
  let stdout = '';
  let stderr = '';
  const io = { stdout: (text: string) => (stdout += text), stderr: (text: string) => (stderr += text) };
  const code = await main(argv, io, { docker: ports.docker, git: ports.git, agent: ports.agent });
  return { code, stdout, stderr };
}

const elementFile = (root: string) => join(root, 'docs', 'memory', 'campaign', 'campaign-001-fixture.md');

describe('the gates of bench campaign run (task-166)', () => {
  it('refuses a campaign file no element names, with the reason', async () => {
    const { root, file } = writeRepo();
    rmSync(elementFile(root));
    const result = await runWith(['campaign', 'run', file]);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('not started: no campaign element');
    expect(result.stderr).toContain('campaigns/campaign.yaml');
    expect(existsSync(join(root, 'results'))).toBe(false);
  });

  it.each(['draft', 'pending', 'rejected'])(
    'refuses an element still %s: no spending consent',
    async (status) => {
      const { root, file } = writeRepo();
      writeCampaignElement(root, status);
      const result = await runWith(['campaign', 'run', file]);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain(`campaign-001-fixture is ${status}, and records no spending consent`);
    },
  );

  it('refuses two elements naming the same file', () => {
    const { root, file } = writeRepo();
    const second = readFileSync(elementFile(root), 'utf8').replace(
      'id: campaign-001-fixture',
      'id: campaign-002-other',
    );
    writeFileSync(join(root, 'docs', 'memory', 'campaign', 'campaign-002-other.md'), second);
    const gate = campaignGate(root, file);
    expect(gate.element).toBeUndefined();
    expect(gate.issues[0]?.message).toContain(
      'not started: campaign-001-fixture, campaign-002-other all name',
    );
  });

  it('writes one ledger line per finished run, and a second pass adds nothing already there', async () => {
    const { root, file } = writeRepo();
    priceCampaign(file);
    vi.stubEnv('BENCH_AGENT_TOKEN_FILE', writeToken());
    vi.stubEnv('BENCH_WINGFOIL_REPO', root);
    const result = await runWith(['campaign', 'run', file, '--allow-spending']);
    expect(result.code).toBe(0);
    const ledger = readFileSync(join(root, 'docs', 'calibration', 'v0.0-ledger.md'), 'utf8');
    const lines = ledger.split('\n').filter((line) => line.includes('campaign run S'));
    expect(lines.length).toBeGreaterThan(0);
    expect(result.stdout).toContain(`ledger: ${lines.length} line`);
    expect(lines[0]).toContain('campaign-001-fixture approved at launch');
    const id = /results\/([0-9a-f]{12})\/1\//.exec(lines[0] ?? '')?.[1] ?? '';
    const again = appendLedgerLines(
      root,
      campaignGate(root, file).element as CampaignElement,
      `${id}/1`,
      100,
    );
    expect(again.written).toBe(0);
  });

  it('a resume after the element moved to running writes no line twice (the Consent cell is not the identity)', async () => {
    const { root, file } = writeRepo();
    priceCampaign(file);
    vi.stubEnv('BENCH_AGENT_TOKEN_FILE', writeToken());
    vi.stubEnv('BENCH_WINGFOIL_REPO', root);
    const result = await runWith(['campaign', 'run', file, '--allow-spending']);
    expect(result.code).toBe(0);
    const ledgerFile = join(root, 'docs', 'calibration', 'v0.0-ledger.md');
    const runLines = () =>
      readFileSync(ledgerFile, 'utf8')
        .split('\n')
        .filter((line) => line.includes('campaign run S'));
    const before = runLines();
    expect(before.length).toBeGreaterThan(1);
    const id = /results\/([0-9a-f]{12})\/1\//.exec(before[0] ?? '')?.[1] ?? '';

    writeCampaignElement(root, 'running');
    const element = campaignGate(root, file).element as CampaignElement;
    const again = appendLedgerLines(root, element, `${id}/1`, 100);
    expect(again.written).toBe(0);
    const after = runLines();
    expect(after).toEqual(before);
    expect(new Set(after.map(ledgerIdentity)).size).toBe(after.length);
    expect(after.every((line) => line.includes('approved at launch'))).toBe(true);
  });

  it('keys a ledger line on its run directory and attempt, not on its other cells', () => {
    const line = (consent: string, kind = '') =>
      `| 2026-01-01 | e | campaign run S1 1, b arm (x${kind}) | ${consent} | m | 1 € | 0 | \`results/x/1/runs/S1/b/m/r1/\`; none |`;
    expect(ledgerIdentity(line('a approved at launch'))).toBe(ledgerIdentity(line('a running at launch')));
    expect(ledgerIdentity(line('a', '; attempt 2'))).not.toBe(ledgerIdentity(line('a')));
    expect(ledgerIdentity('| Date | Element |')).toBe('| Date | Element |');
  });

  it('passes an approved element, and a dry run checks the same gates and writes nothing', async () => {
    const { root, file } = writeRepo();
    const dry = await runWith(['campaign', 'run', file, '--dry-run']);
    expect(dry.code).toBe(0);
    expect(dry.stdout).toContain('dry run: the gates pass');
    expect(existsSync(join(root, 'results'))).toBe(false);
    expect(existsSync(join(root, 'docs', 'calibration'))).toBe(false);

    writeCampaignElement(root, 'pending');
    const refused = await runWith(['campaign', 'run', file, '--dry-run']);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('not started:');
  });
});

describe('workElementConsent, an allow list of statuses (requirements 1.81, N-147 point 8)', () => {
  const write = (type: string, status: string): string => {
    const root = tempDir('bench-consent-');
    mkdirSync(join(root, 'docs', 'memory', type), { recursive: true });
    writeFileSync(join(root, 'docs', 'memory', type, 'x-1.md'), `---\nstatus: ${status}\n---\nbody\n`);
    return root;
  };
  const cases: readonly (readonly [string, string, boolean])[] = [
    ['task', 'backlog', true],
    ['task', 'in-progress', true],
    ['task', 'in-review', true],
    ['task', 'done', false],
    ['task', 'approved', false],
    ['task', 'pending', false],
    ['task', 'deprecated', false],
    ['task', 'bogus', false],
    ['task', '""', false],
    ['bug', 'approved', true],
    ['bug', 'fixed', false],
    ['bug', 'deprecated', false],
    ['bug', 'pending', false],
    ['bug', 'bogus', false],
    ['bug', '""', false],
  ];
  for (const [type, status, consent] of cases) {
    it(`a ${type} with status ${status} records ${consent ? 'consent' : 'none'}`, () => {
      expect(workElementConsent(write(type, status), 'x-1')?.consent).toBe(consent);
    });
  }
});
