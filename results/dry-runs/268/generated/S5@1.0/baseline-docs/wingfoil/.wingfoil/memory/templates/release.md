---
id: ""
type: release
title: ""
status: draft
backlog_committed:     # optional — the count of the release's tasks when its backlog was committed; the baseline later additions are counted against
waves: []              # optional — the release's wave keys, e.g. [w0]; a later wave is appended when the previous one is re-planned
format: 1
---

<!-- release body. `wingfoil memory add` copies this scaffold, setting only `id`, `title` and
     `status` (and any `--tags` or `--set` value). Fill the required frontmatter fields and replace
     these placeholder comments yourself; `wingfoil memory submit` then checks the required fields,
     moves `status` forward and commits the document as you left it, naming in the commit body the
     content it carries. -->

## Scope changes

<!-- One row per task added after the backlog was committed: the task, the element it came from (a bug,
     a decision-log, a review finding), when it was admitted, and the count against `backlog_committed`. -->

| Task | From | Admitted at | Count vs backlog_committed |
|---|---|---|---|
