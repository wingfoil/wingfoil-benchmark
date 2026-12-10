---
id: task-196-runner-1.2.19-for-line-trunk-the-patch-its-digest-and-the-checks-dl-046
type: task
title: "Runner-1.2.19 for line trunk: the patch, its digest and the checks (dl-046)"
status: in-progress
release: v0.4
wave: W22
features: []
acceptance: []
requirements: [REQ-NFR-02, REQ-NFR-01]
fixes: []
tags: ["process","runner","governance","v0.4"]
---

## Context

The apply step of
[plan-012](../../plans/plan-012-governance-evolution-runner-1.2.19-the-integration-prompt-on-merge-the-readable-log-and-the-release-file-fixes.md),
which carries [dl-046](../decision-log/dl-046-runner-1.2.19-for-line-trunk-through-one-task.md). It moves line
`trunk`'s external workflow runner from runner-1.2.16 (task-192) to runner-1.2.19 (tagged 2026-12-09). Prepared on
2026-12-10, while task-194 was on the line. It waits for dl-046's approval.

Every file it changes is outside every runner role's allowlist, so it is built in a session, like task-183, task-189
and task-192. The line is stopped between two steps for the merge and the home's update. It is filed under W22 because
that is the wave open when it runs. It is governance, not part of W22's "Ends with"; plan-006 and rel-v0.4 name it
after task-194, which edits both, is done.

**Done** means:
- the home runs runner-1.2.19;
- its `--doctor` and `--check-config` answer `ok`;
- the first run after the restart opens no notice that the move caused.

## Acceptance criteria

1. **The patch** (characterization). `patches/from-1.2.16-to-1.2.19.patch` of the runner package applies cleanly to
   `main` and changes only common files of the manifest under `scripts/runner/` (6 in plan-012's probe). Each changed
   file equals the tag `runner-1.2.19`'s `common/` copy (`cmp`).
2. **The digest** (characterization). `node scripts/runner/manifest.mjs --check --digest <the tag's digest>` answers ok.
   The tag's digest is `sha256:d39042ccde3d9fa4465f5c7ea945acb59a83b1a7accd8b241cbb23f311d7fc9c` (plan-012's probe).
3. **The runner's tests** (characterization). `node --test scripts/runner/runner.test.mjs` is green; the notes give the
   counts (172 passed, 1 skipped in plan-012's probe).
4. **The version mentions** (red first). `test/unit/docs/runner-config.test.ts` pins `scripts/runner/VERSION` at
   `1.2.19` and the manifest digest at the tag's (its test "runs runner-1.2.16, whose common files match dl-045's
   digest" moves to 1.2.19 and dl-046), then the patch makes it pass. `docs/pack-deviations.md` D8 names runner-1.2.19
   and its digest. The wingfoil-runner arm's pins (`arms/wingfoil-runner/`, its tests, dl-021's row B) stay at 1.2.16:
   moving them is a later benchmark task.
5. **The configuration** (characterization). `node scripts/runner/run.mjs --check-config` answers ok with the home's
   `config/runner.local.yaml` in place, with no warning about a check that no command decides. No key of
   `config/runner.yaml` changes (dl-046 item 4); a key worth setting goes to a new element, named in the notes.
6. **Checks.** Prettier on every changed file, `npm run -s typecheck` (a red that is on `main` before the change goes
   in the notes; bug-058 is), `node scripts/checks/governance-valid.mjs` ok, the full suites green on the branch at its
   final HEAD with the log named in the Review notes, and an independent review (dl-020).
7. **After the merge and the push** (observation, recorded in the notes; the home's update is the approver's): from the
   home, `run.mjs --line trunk --doctor` and `--check-config` answer ok at 1.2.19, and the dry run proposes the step
   the line expects.

## Design

- **Order of the commits.** The red test of item 4 first, then the patch as one commit, then the docs.
- **The patch or `run.mjs --update`.** Either is fine. `--update` applies the patch in a temporary worktree from
  `trusted_ref` and checks the digest with the installed runner; it is the approver's command, from the home. If the
  approver runs it, the task's branch is the one it creates and the build continues from there.
- **Nothing else.** dl-046 keeps this task to the version. Behaviour changes the line will see need no change here:
  the merge wording of the integrating prompt, directives named only when present, `memory amend` out of the verbs, the
  120-column console.
- **The stop.** The approver stops the loop before the merge with `node scripts/runner/run.mjs --line trunk --stop`
  from the home.

## Execution notes

<!-- What happened while building: deviations, blockers, follow-ups (filed as elements, never left
     here). For every `wingfoil` command: declared vs observed behaviour. -->
