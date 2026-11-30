---
id: task-181-an-external-evidence-page-on-the-site-from-a-register-of-sources-with-their-grades-and-a-verification-date
type: task
title: "An external-evidence page on the site, from a register of sources with their grades and a verification date"
status: in-progress
release: v0.4
wave: W20
features: []          # e.g. [F1.1, F3.1]
acceptance: []        # e.g. [campaign.feature, scenarios.feature]
requirements: [REQ-RES-09, REQ-RES-02, REQ-NFR-05]
fixes: []             # optional: the bugs this task fixes, e.g. [bug-005-a-bug-cannot-name-…]
tags: ["site","results","v0.4"]
---

## Context

[plan-006](../../plans/plan-006-release-v0.4.md)'s external-benchmarks triage (the approver, 2026-11-25), row 9: the
site gains a page of external evidence, apart from the results, as soon as possible, since it costs little. The
sources are those of [X_external-benchmarks-2026-11-25.md](../../01_vision/X_external-benchmarks-2026-11-25.md). An
external figure is context and a source of hypotheses, never a result: the page says so, and no results page reads
the register.

**Done** means: the site builds a page listing each external source with who ran it, its date, its grade (A–D, as the
vision note defines them), what it measured, the figures cited with their marks, and the date the figure was last
verified at its primary source; the page is linked from the method page and kept apart from every result.

## Acceptance criteria

1. A register under `eligibility/` or `site-content/` (its place decided in the Design, next to
   `eligibility/register.yaml`): one entry per source with name, URL, kind, date, who ran it, grade, the figures it
   gives and, for each figure, `verified: <date>` or `unverified` (red-first: a loader test refuses an entry without a
   grade or a figure without its verification state).
2. Only verified figures are rendered as figures; an unverified one is rendered as "not yet verified", never as a
   number (red-first).
3. `bench site build` writes the page deterministically (REQ-NFR-05), linked from the method page, with the statement
   that the figures are not the benchmark's results (red-first: a site test).
4. The register's first content: the sources of the vision note, with every figure `unverified` until it is re-read
   at its primary source; verifying them is not part of this task.
5. Checks: `scripts/pre-review.sh main`, the site and docs tests, the full suites on the approver's go; an independent
   review (dl-020).

## Design

- **Register:** `site-content/external-evidence.yaml`, beside the other site content (profiles, catalogue, contests),
  not under `eligibility/`: that folder holds the register the campaign gate reads (REQ-FMT-11), and no gate reads this
  one. One entry per source: `id`, `name`, `url` (+ `more_urls`), `kind`, `date`, `run_by`, `grade` (A–D),
  `grade_note`, `measured`, `figures` (each `label`, `value`, optional `mark` S or 2nd, and `verified: <date>` or
  `unverified`). B− of the vision note is grade B with the minus in `grade_note`.
- **Loader and page:** `src/site/external-evidence.ts` (`loadExternalEvidence`, `figureHtml`,
  `externalEvidenceHtml`, `externalEvidencePage`), strict zod schema: a source without a grade, a grade outside A–D, a
  figure without its verification state, a source named twice, an empty register are refused naming the field.
  `buildSite` writes `external-evidence.html` beside `eligibility.html`; a missing or invalid register refuses the
  build, as the eligibility page's does.
- **Rendering rule:** an unverified figure shows its label and "not yet verified", never its value; a verified one
  shows value, mark and date. A source's "last verified" is the latest of its figures' dates, else "not yet verified".
- **Apart from results:** the page opens with the statement that the figures are not this benchmark's results; the
  method page links it (paragraph `{#external-evidence}`, in the method statements test); no result page reads the
  register (a test checks `category-c.html` does not mention it).
- **Dates:** REQ-RES-02's "no date outside the landing page" is about the execution's date; this page must show the
  register's dates (sources', verifications'). Two tests that scanned every page for dates now exempt this page only.
- **Content:** the 17 sources of the vision note, with their key figures, every one `unverified` (criterion 4).

## Execution notes

Built on branch `task/task-181-…` in two commits. Red-first tests: `test/unit/site/external-evidence.test.ts` (loader
refusals, unverified rendered without its number, verified with number/mark/date, the statement, the repository
register's 17 sources all unverified, the build writes the page deterministically, links it from the method page,
refuses a missing or gradeless register); `build.test.ts` and `bench.test.ts` count 20 pages;
`method-statements.test.ts` owns the new method paragraph's source.

Checks: `npm run pre-review -- main`: markdown, prettier, eslint, tsc, touched tests and the 32 related test files
green. Its `test:bin` stage is red on one test not touched by this task: `test/bin/bench.test.ts` "a campaign refuses
to start above the ceiling" gets "no campaign element in docs/memory/campaign/ names campaigns/c.yaml" instead of the
budget-guard message (the campaign gate of task-166; the fixture does not file the element). The site bin test passes
after its page count moved to 20. That failing test needs its own element: not filed here, this step adds none.
The full suites are not run: they wait for the approver's go (criterion 5). The independent review (dl-020) is the
review step's.

Review round (2026-11-30, the park's two points and their class): requirements 1.64 (after main's 1.63, merged into the
branch) amends REQ-RES-02 (the page and its register in the page and read lists; the register's dates an explicit
exception to "no date") and REQ-RES-09 (the page's contents: grades A–D, verified or unverified, apart from every
result); traceability 1.11 matches; the code comments, the register header and the method-statements source cite the
amended requirements. Structural solution: `test/unit/site/site-spec.test.ts` ties each page name and page family
`src/site/` writes, and each `site-content/` file, to a requirement that names it. It found one more member of the
class, `judgements.html` (named by no requirement since 1.49), now named in 1.64's REQ-RES-02 amendment. Checks: the
site-spec test 29 green.

Review round 2 (2026-11-30): the park found `npm run lint` red at prettier on `site-spec.test.ts` (new in 621984d2); the
earlier note "pre-review red only on test:bin" was not taken from the last diff. Fixed by `npm run format` on that file
(commit 4ecfd886, the only file changed). Checks on that final commit, from the scripts' output: `npm run lint`
(eslint . and prettier --check .) green, "All matched files use Prettier code style!". `npm run pre-review -- main`
(stops at its first red stage, so the markdown, eslint, tests and tests-related stages before it passed) printed
`pre-review: test:bin is red` and nothing after: `test/bin/bench.test.ts` "a campaign refuses to start above the
ceiling" fails (1 failed, 21 passed in 4 files), the stderr being "no campaign element in docs/memory/campaign/ names
campaigns/c.yaml as its campaign_file". That test is not touched by this task (bug-056, task-182); `pre-review: green`
is therefore NOT reached, and criterion 5's pre-review is red on that one pre-existing test only. Practice from now:
every check result in these notes is copied from the script's output on the final commit.

Not done, by design: re-reading the figures at their primary sources (criterion 4); every figure stays `unverified`.
`wingfoil` commands: `workflow next` and `memory submit` behaved as declared.
