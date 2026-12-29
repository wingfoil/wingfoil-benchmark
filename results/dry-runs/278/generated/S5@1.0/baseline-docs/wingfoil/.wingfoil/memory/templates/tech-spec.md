---
id: ""
type: tech-spec
title: ""
status: draft
contributor: ""        # optional — who originated this contribution, if not the git author; credited for AI-generated work derived from it
credit: ""             # optional — free-text credit note
reported_by: []        # optional — LIST of the feedback notes this element answers, as provenance only; restate each note in this element, never copy it
format: 1
---

<!-- tech-spec body. `wingfoil memory add` copies this scaffold, setting only `id`, `title` and
     `status` (and any `--tags` or `--set` value). Fill the required frontmatter fields and replace
     these placeholder comments yourself; `wingfoil memory submit` then checks the required fields,
     moves `status` forward and commits the document as you left it, naming in the commit body the
     content it carries. -->

<!-- Replacing an earlier tech-spec? This starter scaffold has no `supersedes:` field, and the starter
     `memory.yaml` no `superseded` state, so approving this tech-spec retires nothing. To use the
     trigger, add `supersedes: ""` to this scaffold (it holds the full id of the replaced element, e.g.
     "spec-2-memory-yaml-schema", never a short form) and give the type its own `states:` in
     `memory.yaml` whose `sequence` ends in a state listed in `gates`, then an approved state
     listed in `waiting`, then `superseded`: the trigger fires only when `memory approve` lands
     in that `waiting` state, and approve moves only out of a gate. Otherwise retire the replaced element with `wingfoil memory deprecate`, naming
     this one in `--reason`. -->
