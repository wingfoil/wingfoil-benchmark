/**
 * What `run.json` says of the harnesses a run installed (REQ-FMT-06, REQ-FMT-12), written and read here alone: the
 * runner writes every harness through {@link harnessRecords} and whoever publishes their files reads them through
 * {@link recordedHarnesses}, so that no kind of harness can be recorded and left out of the archive (task-185, review 1
 * F1; bug-052's class).
 */

/** The keys of `run.json` that record a harness: the arm's own tool, and the external workflow runner (REQ-RUN-22). */
const HARNESS_KEYS = ['harness', 'workflow_runner'] as const;

export type HarnessKey = (typeof HARNESS_KEYS)[number];

/** A harness as the runner installed it. */
export interface InstalledHarness {
  readonly tool: string;
  readonly version?: string | undefined;
  readonly commit: string;
  readonly tarballSha256: string;
  readonly installedSha256: string;
}

/** What a record says of one harness; nothing in it is taken as read. */
export interface RecordedHarness {
  readonly tool?: unknown;
  readonly commit?: unknown;
  readonly version?: unknown;
  readonly installed_sha256?: unknown;
  readonly tarball_sha256?: unknown;
}

/** The `run.json` entries of the harnesses a run installed: every key is given, undefined when it installed none. */
export function harnessRecords(
  installed: Readonly<Record<HarnessKey, InstalledHarness | undefined>>,
): Record<string, unknown> {
  return Object.fromEntries(
    HARNESS_KEYS.flatMap((key) => {
      const harness = installed[key];
      if (harness === undefined) return [];
      return [
        [
          key,
          {
            tool: harness.tool,
            ...(harness.version === undefined ? {} : { version: harness.version }),
            commit: harness.commit,
            tarball_sha256: harness.tarballSha256,
            installed_sha256: harness.installedSha256,
            // The artifact the run installed (REQ-FMT-12, REQ-FMT-06 as amended): for WingFoil, installed_sha256.
            artifact_sha256: harness.installedSha256,
          },
        ],
      ];
    }),
  );
}

/** Every harness a `run.json` records. */
export function recordedHarnesses(record: Readonly<Record<string, unknown>>): RecordedHarness[] {
  return HARNESS_KEYS.flatMap((key) => {
    const harness = record[key];
    return typeof harness === 'object' && harness !== null ? [harness] : [];
  });
}
