#!/usr/bin/env bash
# The gate before a task's move to in-review (task-167, rule 5 of the code-review directive): exit 0 only when the
# full suites' summary.txt (written by scripts/full-suites.sh) has a line for this branch's HEAD commit that is not
# marked DIRTY, CHANGED or GIT-ERROR and whose every stage, TYPECHECK included (task-219), exited 0 (RUNNER may be
# `-`: a branch from before task-177 has no such stage). Exit 1 names what is missing; exit 2 when there is no repository. Reads git and the
# summary files only; runs no suite, writes nothing, starts no agent.
# The branch's commit and tree are read in the worktree that has it checked out, wherever the gate runs.
# Usage: scripts/full-suites-gate.sh [<branch>]   (default: the current branch)
set -uo pipefail
MAIN="${WFB_MAIN:-$(git worktree list --porcelain 2> /dev/null | sed -n '1s/^worktree //p')}"
[ -n "$MAIN" ] || { echo "full-suites-gate: not in a git repository, and WFB_MAIN is not set" >&2; exit 2; }
OUT="${WFB_OUT:-$MAIN/.cache/full-suites}"
branch="${1:-$(git rev-parse --abbrev-ref HEAD)}"
# The subject is the branch named, not the checkout the gate runs in: its worktree is found as full-suites.sh finds it.
dir=''
wt=''
while IFS= read -r line; do
  case "$line" in
    'worktree '*) wt="${line#worktree }" ;;
    "branch refs/heads/$branch") dir="$wt" ;;
  esac
done < <(git -C "$MAIN" worktree list --porcelain 2> /dev/null)
[ -n "$dir" ] || { echo "full-suites-gate: no worktree has $branch checked out" >&2; exit 1; }
head="$(git -C "$dir" rev-parse HEAD)" || { echo "full-suites-gate: no HEAD in $dir" >&2; exit 2; }
status="$(git -C "$dir" status --porcelain)" || { echo "full-suites-gate: git status failed in $dir" >&2; exit 2; }
if [ -n "$status" ]; then
  echo "full-suites-gate: the tree of $branch has uncommitted changes: the suites tested a commit, not this tree" >&2
  exit 1
fi
shopt -s nullglob
for file in "$OUT"/*/summary.txt; do
  while IFS= read -r line; do
    case "$line" in "$branch "*) ;; *) continue ;; esac
    sha="$(printf '%s' "$line" | awk '{print $2}' | tr -d ':')"
    [ -n "$sha" ] && [[ "$head" == "$sha"* ]] || continue
    marks="${line%%:*}"
    case "$marks" in *DIRTY* | *CHANGED* | *GIT-ERROR*) continue ;; esac
    stages="${line#*: }"
    ok=1
    for stage in LINT TYPECHECK TEST BUILD BIN DOCKER; do
      [[ "$stages" == *"$stage 0 "* ]] || ok=''
    done
    [[ "$stages" == *"RUNNER 0 "* || "$stages" == *"RUNNER - "* ]] || ok=''
    if [ -n "$ok" ]; then echo "full-suites-gate: green for $branch at ${head:0:12}: $line"; exit 0; fi
  done < "$file"
done
echo "full-suites-gate: no summary line in $OUT for $branch at ${head:0:12} with a clean tree and every stage 0:" \
  "run scripts/full-suites.sh $branch" >&2
exit 1
