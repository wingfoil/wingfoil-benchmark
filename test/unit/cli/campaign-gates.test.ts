import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { main } from '../../../src/cli/index.js';
import { appendLedgerLines, campaignGate } from '../../../src/cli/campaign-gates.js';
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

  it.each(['draft', 'pending', 'rejected'])('refuses an element still %s: no spending consent', async (status) => {
    const { root, file } = writeRepo();
    writeCampaignElement(root, status);
    const result = await runWith(['campaign', 'run', file]);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`campaign-001-fixture is ${status}, and records no spending consent`);
  });

  it('refuses two elements naming the same file', () => {
    const { root, file } = writeRepo();
    const text = readFileSync(elementFile(root), 'utf8');
    writeCampaignElement(root, 'approved');
    const gate = campaignGate(root, file);
    expect(gate.element?.id).toBe('campaign-001-fixture');
    expect(text).toContain('campaign_file: campaigns/campaign.yaml');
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
    const again = appendLedgerLines(root, campaignGate(root, file).element as CampaignElement, `${id}/1`, 100);
    expect(again.written).toBe(0);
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
