// task-185 review 1, F1 (REQ-RUN-22, REQ-FMT-12): the workflow runner's harness is published with the execution's
// harness archive, from what the campaign's own run records say of it. The writer and its reader are tested together
// (bug-052's class): no record here is typed by hand.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { systemProcess } from '../../../src/core/index.js';
import { packTranscripts } from '../../../src/results/index.js';
import { runCampaign } from '../../../src/runner/index.js';
import {
  RUNNER_COMMIT,
  runnerCampaign,
  runnerDoubles,
  SERVED,
  WINGFOIL_COMMIT,
} from '../../support/workflow-runner-fixture.js';

const RUNNER_CACHE = join('.cache', 'harnesses', 'wingfoil-runner', RUNNER_COMMIT);

/** A campaign run in the baseline and wingfoil-runner arms, with the aggregate that names its runs. */
async function executed() {
  const { checked, root } = runnerCampaign();
  const ports = runnerDoubles(SERVED);
  const summary = await runCampaign(checked, { ...ports, harnessSources: { wingfoil: '/clones/wingfoil' } });
  const { id } = checked.campaign;
  writeFileSync(
    join(summary.resultsDir, 'aggregate.json'),
    JSON.stringify({
      campaign: id,
      execution: summary.execution,
      groups: [
        {
          runs: summary.runs.map(
            (run) => `${id}/${summary.execution}/${relative(summary.resultsDir, run.outputDir)}`,
          ),
        },
      ],
      slices: [],
    }),
  );
  const pack = () =>
    packTranscripts(root, `${id}/${summary.execution}`, { process: systemProcess, secrets: [] });
  return { root, summary, pack };
}

describe('the harness archive of an execution with a workflow runner arm (task-185, review 1 F1)', () => {
  it('holds the workflow runner’s cached files beside the WingFoil under test', async () => {
    const { root, summary, pack } = await executed();
    expect(summary.runs.map((run) => run.outcome)).toEqual(['completed', 'completed']);

    const packed = await pack();

    if (!packed.ok) throw new Error(JSON.stringify(packed.issues));
    expect(packed.value.harnesses).toMatchObject({ artifacts: 2, missing: [] });
    const listed = execFileSync('tar', ['-tzf', join(root, packed.value.harnesses?.archive ?? '')], {
      encoding: 'utf8',
    });
    expect(listed.split('\n').filter(Boolean)).toEqual(
      [
        ['wingfoil-runner', RUNNER_COMMIT],
        ['wingfoil', WINGFOIL_COMMIT],
      ]
        .flatMap(([tool, commit]) =>
          ['harness.json', 'installed.tgz', `${tool}.tgz`].map((file) => `${tool}/${commit}/${file}`),
        )
        .sort(),
    );
  });

  it.each(['installed.tgz', 'wingfoil-runner.tgz'])(
    'refuses a runner cache whose %s is not what the run installed',
    async (file) => {
      const { root, pack } = await executed();
      writeFileSync(join(root, RUNNER_CACHE, file), 'rebuilt to other bytes');

      const packed = await pack();

      expect(packed).toEqual({
        ok: false,
        issues: [
          {
            path: `${RUNNER_CACHE}/${file}`,
            message: 'is not what the runs installed: its digest differs from the one they recorded',
          },
        ],
      });
    },
  );
});
