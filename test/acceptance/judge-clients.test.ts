import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

import { main } from '../../src/cli/index.js';
import { realJudgeClients } from '../../src/cli/judge-credentials.js';
import { JUDGE_KEY_VARIABLES } from '../../src/cli/preflight.js';
import { HX_STEP_2 } from '../support/held-out-fixture.js';
import { ANSWER, judgeFixture, rateSample } from '../support/judge-fixture.js';
import type { JudgeFixtureOptions } from '../support/judge-fixture.js';
import { tempDir } from '../support/scenario-fixture.js';
import { anthropic, openai, positive, status, vendorServer } from '../support/vendor-server.js';
import type { Reply, SeenRequest } from '../support/vendor-server.js';

/**
 * scoring.feature and scenarios.feature, `bench judge` with the real clients (REQ-CLI-15, REQ-NFR-01, REQ-NFR-06,
 * task-217): the keys read from the files the variables name, the vendors replaced by local servers.
 */

const MODELS = ['claude-opus-5-6', 'gpt-6.2-sol', 'claude-sonnet-5-6'] as const;
const KEYS = { anthropic: 'sk-ant-fake-key-0000000001', openai: 'sk-openai-fake-key-0000001' } as const;

const open: { close: () => Promise<void> }[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const server of open.splice(0)) await server.close();
});

function keyFile(vendor: keyof typeof KEYS, text: string = `${KEYS[vendor]}\n`): string {
  const dir = tempDir('bench-judge-key-');
  chmodSync(dir, 0o700);
  const file = join(dir, 'key');
  writeFileSync(file, text);
  chmodSync(file, 0o600);
  vi.stubEnv(JUDGE_KEY_VARIABLES[vendor], file);
  return file;
}

async function fixture(
  replies: { readonly anthropic?: Reply[]; readonly openai?: Reply[] } = {},
  options: JudgeFixtureOptions = {},
) {
  const f = await judgeFixture({ models: MODELS, ...options });
  const servers = {
    anthropic: await vendorServer(...(replies.anthropic ?? [anthropic()])),
    openai: await vendorServer(...(replies.openai ?? [openai()])),
  };
  open.push(servers.anthropic, servers.openai);
  const files = { anthropic: keyFile('anthropic'), openai: keyFile('openai') };
  const endpoints = { anthropic: servers.anthropic.url, openai: servers.openai.url };
  f.ports.judge = {
    clients: (plan) => realJudgeClients(plan.judge, plan.usdToEur, { endpoints }),
    sampleClients: (plan) => realJudgeClients(plan.judge, plan.usdToEur, { endpoints }),
  };
  const seen = () => servers.anthropic.seen.length + servers.openai.seen.length;
  const judge = (...flags: string[]) => f.judge(f.execution, '--holdout', f.judged.holdout, ...flags);
  const ledger = () => {
    const directory = join(f.repo.root, 'docs', 'calibration');
    if (!existsSync(directory)) return '';
    return readdirSync(directory)
      .filter((name) => name.endsWith('-ledger.md'))
      .map((name) => readFileSync(join(directory, name), 'utf8'))
      .join('');
  };
  const { currency } = parse(readFileSync(f.repo.file, 'utf8')) as { currency: { usd_to_eur: number } };
  return { ...f, servers, files, seen, judge, ledger, rate: currency.usd_to_eur };
}

const judgmentsOf = (directory: string) =>
  readdirSync(directory).filter((name) => name.startsWith('judgment'));

/** The cost of each call a usage file holds. */
const costsOf = (file: string): number[] =>
  (JSON.parse(readFileSync(file, 'utf8')) as { usage: { usage: { cost_eur: number } }[] }).usage.map(
    (entry) => entry.usage.cost_eur,
  );

/** Every regular file below `directory`. */
function filesBelow(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? filesBelow(path) : [path];
  });
}

describe('scenarios.feature, bench judge with the real clients (REQ-CLI-15, REQ-NFR-06)', () => {
  it('@F4.6 A judging prints its highest cost first and its real cost last, and writes its ledger line', async () => {
    const f = await fixture();
    expect(await f.judge('--allow-spending'), f.err.join('')).toBe(0);
    const out = f.out.join('');
    expect(out).toMatch(/^judge: at most \d+\.\d{4} EUR for 1 run/);
    // 1,000 tokens in and 200 out at 4 and 20 USD, then at 2 and 10, at the campaign's rate
    const usd = 0.004 + 0.004 + 0.002 + 0.002;
    expect(f.rate).not.toBe(1);
    expect(out).toContain(`judge: cost ${(usd * f.rate).toFixed(4)} EUR in 2 calls\n`);
    expect(f.ledger()).toContain(`${usd.toFixed(4)} USD (${(usd * f.rate).toFixed(4)} €), billed`);
    expect(f.ledger()).toMatch(/\| \d{4}-\d{2}-\d{2} \| .*judging of 1 run.*2 calls/);
    expect(f.ledger()).toContain('claude-opus-5-6');
    expect(f.ledger().trimEnd().split('\n').at(-1)?.split(' | ')).toHaveLength(8);
  });

  it("@F4.6 A judge's key is refused unless its file is private, and is found in nothing written", async () => {
    const f = await fixture({ openai: [status(500, { error: { message: KEYS.openai } })] });
    await f.judge('--allow-spending');
    const written = [...filesBelow(f.repo.root), ...filesBelow(f.judged.holdout)].map((file) =>
      readFileSync(file, 'latin1'),
    );
    const all = [...written, ...f.out, ...f.err].join('\n');
    for (const key of Object.values(KEYS)) expect(all).not.toContain(key);
  });

  it('@F4.6 An error a repeat cannot mend, or an interrupt, stops the judging and stores no judgment', async () => {
    const f = await fixture({ openai: [status(401, { error: { type: 'invalid_api_key' } })] });
    expect(await f.judge('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('401');
    const names = readdirSync(f.run.runDir).filter((name) => name.startsWith('judgment'));
    expect(names).toEqual(['judgment.stopped']);
    expect(f.servers.openai.seen).toHaveLength(1);
    expect(f.ledger()).toContain('stopped');
  });

  it('@F4.6 A call whose highest possible cost does not fit in the ceiling is not made', async () => {
    const f = await fixture({}, { ceilingEur: 0.3 });
    expect(await f.judge('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('ceiling');
    expect(f.seen()).toBe(0);
    expect(readdirSync(f.run.runDir).filter((name) => name.startsWith('judgment'))).toEqual([]);
    expect(f.ledger()).toBe('');
  });

  it('@F4.6 A billed answer without a usable verdict is counted', async () => {
    const f = await fixture({ anthropic: [anthropic('not JSON')] });
    expect(await f.judge('--allow-spending')).toBe(0);
    // two of the first judge, one of the second, two of the third pass
    expect(f.servers.anthropic.seen).toHaveLength(4);
    expect(f.servers.openai.seen).toHaveLength(1);
    expect(f.out.join('')).toContain('in 5 calls');
  });
});

describe('scoring.feature, a call of the real clients (REQ-SCO-20)', () => {
  it("@F4.6 A judge's client asks its vendor with the versioned prompt, the items and the document, and nothing else", async () => {
    const f = await fixture();
    expect(await f.judge('--allow-spending'), f.err.join('')).toBe(0);
    for (const server of Object.values(f.servers)) {
      const [seen] = server.seen;
      expect(seen?.text).toContain('You check one document against a list of items.');
      expect(seen?.text).toContain('The scaled recipe keeps every ingredient');
      // The run's arm, its model, its campaign, a path of this machine and the other judge are not in the request
      for (const name of ['baseline', 'fake-model', f.execution, f.repo.root, 'tools'])
        expect(seen?.text, name).not.toContain(name);
      expect(MODELS.filter((model) => seen?.text.includes(model))).toHaveLength(1);
    }
  });

  it('@F4.6 A call whose usage never arrives is counted at its highest possible cost', async () => {
    const f = await fixture({ openai: [(response) => void response.destroy()] });
    expect(await f.judge('--allow-spending')).toBe(1);
    expect(f.out.join('')).toContain('2 counted at the highest possible cost');
    expect(f.ledger()).toContain('2 calls counted at the highest possible cost');
  });

  it('@F4.6 A vendor that gives no answer twice stops the judging: an outage is never stored as a verdict', async () => {
    const quota = status(429, { error: { type: 'insufficient_quota' } });
    const replies = {
      quota: [quota],
      failed: [openai('', { status: 'failed', usage: null })],
      unreachable: undefined,
    };
    for (const outage of ['quota', 'failed', 'unreachable'] as const) {
      const given = replies[outage];
      const f = await fixture(given === undefined ? {} : { openai: given });
      if (outage === 'unreachable') await f.servers.openai.close();
      expect(await f.judge('--allow-spending'), outage).toBe(1);
      expect(f.err.join('')).toContain("a vendor's failure stopped it");
      expect(judgmentsOf(f.run.runDir), outage).toEqual(['judgment.stopped']);
      // once more when the vendor is back: the run is still to be judged
      f.servers.anthropic.seen.length = 0;
      expect(await f.judge('--dry')).toBe(0);
      expect(f.out.join('')).toContain('1 run to judge');
    }
  });

  it('@F4.6 A vendor that is busy once is asked again, and the judgment is stored', async () => {
    const f = await fixture({ openai: [status(529), openai()] });
    expect(await f.judge('--allow-spending'), f.err.join('')).toBe(0);
    expect(judgmentsOf(f.run.runDir)).toEqual(['judgment.json']);
  });
});

describe('scenarios.feature, bench judge sample with the real clients (REQ-CLI-15, REQ-NFR-06)', () => {
  const sampled = async (replies?: Parameters<typeof fixture>[0]) => {
    const f = await fixture(replies);
    rateSample(f.repo.root, f.judged.holdout);
    const sample = (...flags: string[]) =>
      main(
        ['judge', 'sample', 'HX@1.0', 'j1', '--holdout', f.judged.holdout, ...flags],
        f.io,
        f.ports,
        f.repo.root,
      );
    const judgments = join(f.judged.holdout, 'calibration', 'HX', '1.0', 'j1', 'judgments');
    return { ...f, sample, judgments };
  };

  it('@F4.6 A sample’s judging is stored in the hold-out and its line goes to its element’s release', async () => {
    const f = await sampled();
    expect(await f.sample('--allow-spending'), f.err.join('')).toBe(0);
    expect(readdirSync(f.judgments)).toHaveLength(1);
    const ledger = readFileSync(join(f.repo.root, 'docs', 'calibration', 'v9.9-ledger.md'), 'utf8');
    expect(ledger).toContain('[task-900](../../docs/memory/task/task-900-the-calibration.md)');
    expect(ledger).toContain('`calibration/HX/1.0/j1`');
    expect(ledger).toContain('1 judged, 2 calls');
    // sample.yaml's own rate, 0.9
    expect(ledger).toContain('0.0120 USD (0.0108 €)');
    expect(ledger).toContain('5.0000 € left at launch');
  });

  it('@F4.6 What a killed process left counts against the sample’s ceiling', async () => {
    const f = await sampled();
    mkdirSync(f.judgments, { recursive: true });
    writeFileSync(join(f.judgments, 'x.progress'), JSON.stringify({ usage: [{ usage: { cost_eur: 5 } }] }));
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('ceiling of 0.0000 EUR is spent');
    expect(f.seen()).toBe(0);
  });

  it('@F4.6 A sample.yaml without the exchange rate is refused before any call', async () => {
    const f = await sampled();
    const file = join(f.repo.root, 'calibration', 'HX', '1.0', 'j1', 'sample.yaml');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/^currency:.*\n/m, ''));
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('currency');
    expect(f.seen()).toBe(0);
  });

  it('@F4.6 An interrupt ends the call in progress: its highest cost is counted, and no judgment is stored', async () => {
    // Only the listener the command added is told: the test runner's own must not end the worker
    const before = new Set(process.listeners('SIGINT'));
    const interrupt: Reply = () => {
      for (const listener of process.listeners('SIGINT')) if (!before.has(listener)) listener('SIGINT');
    };
    const f = await sampled({ openai: [interrupt] });
    expect(await f.sample('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('interrupted');
    expect(readdirSync(f.judgments).map((name) => name.endsWith('.stopped'))).toEqual([true]);
    expect(f.out.join('')).toContain('1 counted at the highest possible cost');
    expect(f.ledger()).toContain('stopped: interrupt');
    expect(f.servers.openai.seen).toHaveLength(1);
  });
});

describe('scenarios.feature, no spent amount is lost (REQ-CLI-15, REQ-NFR-06)', () => {
  it('@F4.6 A call is on disk at its highest cost before it is made, and a killed process leaves it for the next', async () => {
    const seen: string[] = [];
    let inFlight: number[] = [];
    const f = await fixture({
      openai: [
        (response, request) => {
          seen.push(...judgmentsOf(privateDir()));
          inFlight = costsOf(join(privateDir(), 'judgment.progress'));
          openai()(response, request);
        },
      ],
    });
    const privateDir = () =>
      join(f.judged.holdout, 'results', f.execution, 'runs', 'HX@1.0', 'baseline', 'fake-model', 'r1');
    expect(existsSync(privateDir())).toBe(true);
    expect(await f.judge('--allow-spending'), f.err.join('')).toBe(0);
    expect(seen).toEqual(['judgment.progress']);
    // The first call at its real cost, the one in flight above its whole output limit's
    expect(inFlight).toHaveLength(2);
    expect(inFlight[0]).toBeCloseTo(0.008 * f.rate, 10);
    expect(inFlight[1]).toBeGreaterThan(((32_000 * 10) / 1e6) * f.rate);
    expect(judgmentsOf(privateDir())).toEqual(['judgment.json']);
    // What a killed process leaves counts against the ceiling, as a stopped judgment does
    const killed = await fixture();
    const left = join(
      killed.judged.holdout,
      'results',
      killed.execution,
      'runs',
      'HX@1.0',
      'baseline',
      'fake-model',
      'r1',
    );
    writeFileSync(join(left, 'judgment.progress'), JSON.stringify({ usage: [{ usage: { cost_eur: 100 } }] }));
    expect(await killed.judge('--allow-spending')).toBe(1);
    expect(killed.err.join('')).toContain('ceiling of 0.0000 EUR is spent');
    expect(killed.seen()).toBe(0);
  });

  it('@F4.6 What a killed process left is neither overwritten nor removed by the judging after it', async () => {
    const f = await fixture();
    const directory = join(f.judged.holdout, 'results', f.execution, 'runs/HX@1.0/baseline/fake-model/r1');
    const left = JSON.stringify({ usage: [{ usage: { cost_eur: 0.5 } }] });
    writeFileSync(join(directory, 'judgment.progress'), left);
    expect(await f.judge('--allow-spending'), f.err.join('')).toBe(0);
    expect(judgmentsOf(directory).sort()).toEqual(['judgment.json', 'judgment.progress']);
    expect(readFileSync(join(directory, 'judgment.progress'), 'utf8')).toBe(left);
  });

  it('@F4.6 Where what is spent cannot be written, no call is made', async () => {
    const f = await fixture();
    const calibration = join(f.repo.root, 'docs', 'calibration');
    mkdirSync(calibration, { recursive: true });
    chmodSync(calibration, 0o500);
    expect(await f.judge('--allow-spending')).toBe(1);
    chmodSync(calibration, 0o700);
    expect(f.err.join('')).toContain('ledger');
    expect(f.seen()).toBe(0);
    chmodSync(f.run.runDir, 0o700);
    const holdout = join(
      f.judged.holdout,
      'results',
      f.execution,
      'runs',
      'HX@1.0',
      'baseline',
      'fake-model',
      'r1',
    );
    chmodSync(holdout, 0o500);
    expect(await f.judge('--allow-spending')).toBe(1);
    chmodSync(holdout, 0o700);
    expect(f.err.join('')).toContain('EACCES');
    expect(f.seen()).toBe(0);
  });

  it('@F4.6 An interrupt during the third pass’s last call stores no judgment', async () => {
    const before = new Set(process.listeners('SIGINT'));
    const no = (request: SeenRequest) => positive(request).replaceAll('"covered"', '"not covered"');
    const interrupt: Reply = () => {
      for (const listener of process.listeners('SIGINT')) if (!before.has(listener)) listener('SIGINT');
    };
    // Anthropic: the first judge, then the third pass's two calls
    const f = await fixture({
      anthropic: [anthropic(), anthropic('not JSON'), interrupt],
      openai: [openai(no)],
    });
    expect(await f.judge('--allow-spending')).toBe(1);
    expect(f.servers.anthropic.seen).toHaveLength(3);
    expect(judgmentsOf(f.run.runDir)).toEqual(['judgment.stopped']);
    expect(readFileSync(join(f.run.runDir, 'judgment.stopped'), 'utf8')).toContain('"stopped":"interrupt"');
  });

  it('@F4.6 A document too long for the prices is refused before any call, naming the run', async () => {
    const f = await fixture({}, { steps: [{ [ANSWER]: 'y'.repeat(272_001) }, HX_STEP_2.recorded] });
    expect(await f.judge('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('272000');
    expect(f.seen()).toBe(0);
  });
});

describe('scenarios.feature, the judges’ keys (REQ-NFR-01)', () => {
  const refused = async (prepare: (f: Awaited<ReturnType<typeof fixture>>) => void, named: string) => {
    const f = await fixture();
    prepare(f);
    expect(await f.judge('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain(named);
    expect(f.seen()).toBe(0);
  };

  it.each(['anthropic', 'openai'] as const)(
    '@F4.6 A missing %s key is refused, naming its variable',
    (vendor) => refused(() => vi.stubEnv(JUDGE_KEY_VARIABLES[vendor], ''), JUDGE_KEY_VARIABLES[vendor]),
  );

  it('@F4.6 A key file others can read is refused', () =>
    refused((f) => chmodSync(f.files.openai, 0o644), 'must be mode 600'));

  it('@F4.6 A key file in a directory others can read is refused', () =>
    refused((f) => chmodSync(join(f.files.openai, '..'), 0o755), 'mode 700'));

  it('@F4.6 A key file inside a git checkout is refused', () =>
    refused((f) => {
      const git = join(f.files.openai, '..', '.git');
      mkdirSync(git);
      writeFileSync(join(git, 'HEAD'), 'ref: refs/heads/main\n');
    }, 'inside a git checkout'));

  it('@F4.6 An empty key file, or one that holds more than a key, is refused without showing it', async () => {
    for (const text of ['\n', 'first-line-secret\nsecond-line-secret\n', 'clé-secret']) {
      const f = await fixture();
      keyFile('openai', text);
      expect(await f.judge('--allow-spending')).toBe(1);
      expect(f.err.join('')).toContain(JUDGE_KEY_VARIABLES.openai);
      expect(f.err.join('')).not.toContain('secret');
      expect(f.seen()).toBe(0);
    }
  });

  it("@F4.6 The dry option never reads a judge's key", async () => {
    const f = await fixture();
    for (const variable of Object.values(JUDGE_KEY_VARIABLES)) vi.stubEnv(variable, '');
    expect(await f.judge('--dry'), f.err.join('')).toBe(0);
    const pending = await fixture({}, { status: 'pending' });
    for (const variable of Object.values(JUDGE_KEY_VARIABLES)) vi.stubEnv(variable, '');
    expect(await pending.judge('--allow-spending')).toBe(1);
    expect(pending.err.join('')).toContain('consent');
    expect(pending.err.join('')).not.toContain('BENCH_JUDGE');
  });

  it("@F4.6 A panel of one vendor asks for that vendor's key alone", async () => {
    const models = ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-fable-5-2'] as const;
    const f = await fixture({}, { models, vendors: ['anthropic', 'anthropic', 'anthropic'] });
    vi.stubEnv(JUDGE_KEY_VARIABLES.openai, '');
    expect(await f.judge('--allow-spending'), f.err.join('')).toBe(0);
    expect(f.servers.anthropic.seen).toHaveLength(2);
    expect(f.servers.openai.seen).toHaveLength(0);
    const without = await fixture({}, { models, vendors: ['anthropic', 'anthropic', 'anthropic'] });
    vi.stubEnv(JUDGE_KEY_VARIABLES.anthropic, '');
    vi.stubEnv(JUDGE_KEY_VARIABLES.openai, '');
    expect(await without.judge('--allow-spending')).toBe(1);
    expect(without.err.join('')).toContain(JUDGE_KEY_VARIABLES.anthropic);
    expect(without.err.join('')).not.toContain(JUDGE_KEY_VARIABLES.openai);
    expect(without.seen()).toBe(0);
  });

  it('@F4.6 A model with no price row is refused before a key is read', async () => {
    const f = await fixture({}, { models: ['claude-opus-5-6', 'gpt-unpriced', 'claude-sonnet-5-6'] });
    for (const variable of Object.values(JUDGE_KEY_VARIABLES)) vi.stubEnv(variable, '');
    expect(await f.judge('--allow-spending')).toBe(1);
    expect(f.err.join('')).toContain('gpt-unpriced');
    expect(f.err.join('')).not.toContain('BENCH_JUDGE');
  });
});
