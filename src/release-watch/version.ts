/**
 * The release watch's version arithmetic (task-176, dl-034): pure functions, no input or output.
 */

export type Tool = 'wingfoil' | 'claude-code' | 'codex';
export type Kind = 'none' | 'patch' | 'minor' | 'major';

/**
 * The campaign a tool's drafts are built from, as files of `campaigns/` read from main: the preset a draft extends
 * (dl-022) and, when the tool's own campaign file overrides the preset (the Codex baseline names its agent and
 * models), that file. A draft of one agent never rests on another agent's base: the Claude reference carries Claude
 * models and a Claude review loop, which dl-022 keeps apart from Codex's headline.
 */
export interface Base {
  preset: string;
  overrides?: string;
}

const CLAUDE_BASE: Base = { preset: 'presets/reference.yaml' };

/** The watched tools, the npm package each is published as and the base campaign of its drafts. */
export const TOOLS: readonly { tool: Tool; pkg: string; base: Base }[] = [
  // WingFoil is measured under the Claude reference (its pin lives in the reference's harnesses).
  { tool: 'wingfoil', pkg: 'wingfoil', base: CLAUDE_BASE },
  { tool: 'claude-code', pkg: '@anthropic-ai/claude-code', base: CLAUDE_BASE },
  {
    tool: 'codex',
    pkg: '@openai/codex',
    base: { preset: 'presets/baseline-across-agents.yaml', overrides: 'codex-baseline.yaml' },
  },
];

/** `X.Y.Z` or `vX.Y.Z` as a triple; a pre-release or any other text is undefined. */
export function parseVersion(text: string): [number, number, number] | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text.trim());
  return match === null ? undefined : [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compare(a: readonly number[], b: readonly number[]): number {
  return (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0) || (a[2] ?? 0) - (b[2] ?? 0);
}

/** The newest stable release of a list (pre-releases ignored), without a leading `v`; undefined when none. */
export function latestStable(versions: readonly string[]): string | undefined {
  let best: [number, number, number] | undefined;
  for (const text of versions) {
    const parsed = parseVersion(text);
    if (parsed !== undefined && (best === undefined || compare(parsed, best) > 0)) best = parsed;
  }
  return best === undefined ? undefined : best.join('.');
}

/**
 * What a newer release is (dl-034 point 4 and the approver's answers, N-054). WingFoil: a changed `X.Y` is a major,
 * a changed `Z` a patch. An agent: a changed `X` is a major, any other newer release a minor. Nothing newer (or a
 * version that is no release) is `none`.
 */
export function classify(tool: Tool, pinned: string, latest: string): Kind {
  const from = parseVersion(pinned);
  const to = parseVersion(latest);
  if (from === undefined || to === undefined || compare(to, from) <= 0) return 'none';
  if (tool === 'wingfoil') return to[0] !== from[0] || to[1] !== from[1] ? 'major' : 'patch';
  return to[0] !== from[0] ? 'major' : 'minor';
}
