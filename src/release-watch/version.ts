/**
 * The release watch's version arithmetic (task-176, dl-034): pure functions, no input or output.
 */

export type Tool = 'wingfoil' | 'claude-code' | 'codex';
export type Kind = 'none' | 'patch' | 'minor' | 'major';

/** The watched tools and the npm package each is published as. */
export const TOOLS: readonly { tool: Tool; pkg: string }[] = [
  { tool: 'wingfoil', pkg: 'wingfoil' },
  { tool: 'claude-code', pkg: '@anthropic-ai/claude-code' },
  { tool: 'codex', pkg: '@openai/codex' },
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
