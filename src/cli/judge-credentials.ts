import { readFileSync, realpathSync } from 'node:fs';

import { fail, ok } from '../core/index.js';
import type { Issue, Result } from '../core/index.js';
import { judgeClient, judgePriceOf, noPrice } from '../scoring/index.js';
import type { JudgeClient } from '../scoring/index.js';

import type { JudgeClients } from './judge-shared.js';
import { JUDGE_KEY_VARIABLES, notSetRefusal, privateCredentialFile, variableValue } from './preflight.js';

/**
 * The judges' real clients as `bench judge` and `bench judge sample` make them (REQ-CLI-15, REQ-NFR-01, task-217): one
 * per model of the pin, for its vendor, with the key read from the file the vendor's variable names. The commands ask
 * for them last, after every guard, and `--dry` never does.
 */

type Vendor = keyof typeof JUDGE_KEY_VARIABLES;
interface Judge {
  readonly vendor: Vendor;
  readonly model: string;
}

/** The key of `vendor`, from the file its variable names: no message shows the file's content. */
function judgeKey(vendor: Vendor): Result<string> {
  const variable = JUDGE_KEY_VARIABLES[vendor];
  const file = variableValue(variable);
  if (file === undefined) return fail([notSetRefusal(variable)]);
  const problem = privateCredentialFile(file);
  if (problem !== undefined) return fail([{ path: variable, message: `is invalid: ${problem}` }]);
  const key = readFileSync(realpathSync(file), 'utf8').trim();
  // One word a header can hold: anything else is not a key
  return /^[\x21-\x7e]+$/.test(key)
    ? ok(key)
    : fail([{ path: variable, message: `is invalid: ${file} must hold one API key and nothing else` }]);
}

/**
 * The clients of a pin's panel and third pass. A model with no price row is refused before a key is read. `endpoints`
 * is the tests' own: the command never gives it, so no variable or flag can send a key to another host.
 */
export function realJudgeClients(
  judge: { readonly panel: readonly [Judge, Judge]; readonly third: Judge },
  usdToEur: number,
  options: { readonly endpoints?: Readonly<Record<Vendor, string>> } = {},
): Result<JudgeClients> {
  const judges = [...judge.panel, judge.third];
  const unpriced = judges.filter((entry) => judgePriceOf(entry.vendor, entry.model) === undefined);
  if (unpriced.length > 0) return fail(unpriced.map(noPrice));
  const keys = new Map<Vendor, string>();
  const issues: Issue[] = [];
  for (const vendor of new Set(judges.map((entry) => entry.vendor))) {
    const key = judgeKey(vendor);
    if (key.ok) keys.set(vendor, key.value);
    else issues.push(...key.issues);
  }
  if (issues.length > 0) return fail(issues);
  const clients: JudgeClient[] = [];
  for (const entry of judges) {
    const made = judgeClient(entry, {
      key: keys.get(entry.vendor) as string,
      usdToEur,
      ...(options.endpoints === undefined ? {} : { baseUrl: options.endpoints[entry.vendor] }),
    });
    if (!made.ok) return made;
    clients.push(made.value);
  }
  const [first, second, third] = clients as [JudgeClient, JudgeClient, JudgeClient];
  return ok({ panel: [first, second], third });
}
