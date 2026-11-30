import { planRelease, readPins, type Plan } from './plan.js';
import { classify, latestStable, TOOLS, type Tool } from './version.js';

/**
 * The watch (task-176, dl-034). Every input is injected, so a test runs it on fixtures and the script wires the real
 * ones. It writes only on a branch it cut, never starts an agent and refuses an agent credential in its environment.
 */

export interface WatchState {
  /** ISO time of the last check. */
  lastRun: string;
  /** The last release prepared per tool. */
  seen: Partial<Record<Tool, string>>;
}

export interface WatchDeps {
  now: () => Date;
  env: Record<string, string | undefined>;
  /** `npm view <pkg> versions --json`. */
  registry: (pkg: string) => string[] | Promise<string[]>;
  /** The tag range's log, `v<from>..v<to>`. */
  changelog: (tool: Tool, from: string, to: string) => string | Promise<string>;
  /**
   * A file of the repository as main holds it (`git show main:<path>`), never the working tree: the branch is cut
   * from main, so its drafts and the pins they move from are main's.
   */
  readMain: (path: string) => string;
  /** Whether the checkout has no uncommitted change, which `git switch -c` would carry onto the new branch. */
  isClean: () => boolean;
  /** Whether a local branch of that name exists (an earlier run cut it). */
  branchExists: (name: string) => boolean;
  readState: () => WatchState | undefined;
  writeState: (state: WatchState) => void;
  currentBranch: () => string;
  createBranch: (name: string) => void;
  writeFile: (path: string, content: string) => void;
  commit: (message: string) => void;
  print: (line: string) => void;
}

export interface WatchOutcome {
  ran: boolean;
  branches: string[];
  /** The plan behind each branch, in order. */
  plans: Plan[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const CREDENTIALS = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'OPENAI_API_KEY',
  'CODEX_API_KEY',
];

export async function runWatch(deps: WatchDeps): Promise<WatchOutcome> {
  const present = CREDENTIALS.filter((name) => (deps.env[name] ?? '') !== '');
  if (present.length > 0)
    throw new Error(
      `the release watch spends nothing and refuses an agent credential in its environment: ${present.join(', ')} (REQ-NFR-01)`,
    );

  const now = deps.now();
  const previous = deps.readState();
  if (previous !== undefined && now.getTime() - Date.parse(previous.lastRun) < DAY_MS) {
    deps.print('release-watch: checked less than a day ago, nothing to do');
    return { ran: false, branches: [], plans: [] };
  }

  const pins = readPins(deps.readMain);
  const seen: WatchState['seen'] = { ...previous?.seen };
  const branches: string[] = [];
  const plans: Plan[] = [];
  // After each prepared branch, so a later tool's failure leaves the earlier ones seen. The check's time stays the
  // previous one until the loop ends: a failed run is retried at the next run, not a day later.
  const saveProgress = (): void =>
    deps.writeState({ lastRun: previous?.lastRun ?? new Date(0).toISOString(), seen: { ...seen } });
  for (const { tool, pkg, base } of TOOLS) {
    const latest = latestStable(await deps.registry(pkg));
    if (latest === undefined || seen[tool] === latest) continue;
    const kind = classify(tool, pins[tool], latest);
    if (kind === 'none') continue;
    const overrides = base.overrides;
    const plan = planRelease({
      tool,
      kind,
      pinned: pins[tool],
      latest,
      changelog: await deps.changelog(tool, `v${pins[tool]}`, `v${latest}`),
      date: now.toISOString().slice(0, 10),
      base,
      preset: deps.readMain(`campaigns/${base.preset}`),
      ...(overrides === undefined ? {} : { overrides: deps.readMain(`campaigns/${overrides}`) }),
      packageJson: deps.readMain('package.json'),
    });
    if (deps.branchExists(plan.branch)) {
      // Cut by an earlier run whose state was lost or never written: already prepared, never cut again.
      seen[tool] = latest;
      saveProgress();
      deps.print(`release-watch: ${tool} ${latest} already prepared on ${plan.branch}`);
      continue;
    }
    if (!deps.isClean())
      throw new Error(
        'the release watch refuses a checkout with uncommitted changes: the branch is cut from main and would carry them',
      );
    deps.createBranch(plan.branch);
    const branch = deps.currentBranch();
    if (branch === 'main' || branch === 'master')
      throw new Error(
        `the release watch never writes on main: it is on '${branch}' after cutting ${plan.branch}`,
      );
    for (const [path, content] of plan.files) deps.writeFile(path, content);
    deps.commit(`chore(release-watch): ${tool} ${latest} (${kind}), pins and drafts prepared`);
    seen[tool] = latest;
    saveProgress();
    branches.push(plan.branch);
    plans.push(plan);
    deps.print(`release-watch: ${tool} ${latest} (${kind}) prepared on ${plan.branch}`);
    deps.print(
      `  the approver's consent runs, if wanted (nothing here spends): ${plan.commands.join('  |  ')}`,
    );
  }
  deps.writeState({ lastRun: now.toISOString(), seen });
  return { ran: true, branches, plans };
}
