#!/usr/bin/env bash
# The review guard (task-167): reports when the main checkout moved while a review round ran. `start` records, in a
# file under the checkout's git directory (never in its work tree), the checkout's HEAD, the newest entry of its
# reflog, its current branch and the commit every local branch points at; `check` compares the same facts with the
# record. A review or helper agent works in a temporary directory of its own: the main checkout must not move.
# The record belongs to the caller's own worktree (one file per worktree under <git dir>/review-guard/), so two
# sessions running rounds at once never overwrite each other's baseline.
# Exit 0 and `review-guard: unchanged` when equal; exit 1 when the main checkout moved: one line per difference
# (`HEAD moved`, `reflog moved`, `current branch moved`, `branch <current> moved`), then the reflog entries written
# since start (their subjects: reset, checkout, commit, ...). Any other local branch is shared by every session: its
# change is a `note:` line (with the worktree that has it checked out), never exit 1, and not the round's to repair.
# Exit 2 when there is no record or no repository.
# Reads git only, writes only its record, starts no agent.
# Usage: scripts/review-guard.sh start|check [<main-checkout>]   (default: the first entry of `git worktree list`)
set -uo pipefail
mode="${1:-}"
case "$mode" in start | check) ;; *) echo "usage: review-guard.sh start|check [<main-checkout>]" >&2; exit 2 ;; esac
main="${2:-$(git worktree list --porcelain 2> /dev/null | sed -n '1s/^worktree //p')}"
[ -n "$main" ] || { echo "review-guard: not in a git repository" >&2; exit 2; }
gitdir="$(git -C "$main" rev-parse --absolute-git-dir 2> /dev/null)" || { echo "review-guard: $main is not a git repository" >&2; exit 2; }
caller="$(git rev-parse --show-toplevel 2> /dev/null || echo "$main")"
key="$(basename "$caller" | tr -c 'A-Za-z0-9._-' '_')-$(printf %s "$caller" | cksum | cut -d' ' -f1)"
record="$gitdir/review-guard/$key.record"

facts() {
  echo "head $(git -C "$main" rev-parse HEAD 2> /dev/null || echo none)"
  echo "reflog $(git -C "$main" reflog -1 --format='%H %gd %gs' 2> /dev/null || true)"
  echo "count $(git -C "$main" reflog show HEAD 2> /dev/null | wc -l)"
  echo "current $(git -C "$main" symbolic-ref -q --short HEAD 2> /dev/null || echo detached)"
  git -C "$main" for-each-ref --format='branch %(refname:short) %(objectname)' refs/heads
}

if [ "$mode" = start ]; then
  { mkdir -p "$gitdir/review-guard" && facts > "$record"; } || { echo "review-guard: cannot write $record" >&2; exit 2; }
  echo "review-guard: recorded in $record"
  exit 0
fi

[ -f "$record" ] || { echo "review-guard: no record for this worktree in $gitdir/review-guard: run start first" >&2; exit 2; }
now="$(facts)"
recorded="$(cat "$record")"
moved=0
line() { grep -m1 "^$2 " <<< "$1" | cut -d' ' -f2-; }
report() { echo "review-guard: $1"; moved=1; }
[ "$(line "$recorded" head)" = "$(line "$now" head)" ] || report "HEAD moved"
[ "$(line "$recorded" reflog)" = "$(line "$now" reflog)" ] || report "reflog moved"
[ "$(line "$recorded" current)" = "$(line "$now" current)" ] || report "current branch moved"
mine=" $(line "$now" current) $(line "$recorded" current) "
holder() { # the worktree that has branch $1 checked out, if any
  git -C "$main" worktree list --porcelain 2> /dev/null | awk -v b="refs/heads/$1" '/^worktree /{w=substr($0,10)} $0=="branch " b{print w}'
}
subject() { git -C "$main" reflog show "refs/heads/$1" -1 --format='%gs' 2> /dev/null || true; }
branch_change() { # name verb
  local name="$1" verb="$2" where
  if [[ "$mine" == *" $name "* ]]; then
    report "branch $name $verb (the main checkout's branch; last reflog entry: $(subject "$name"))"
  else
    where="$(holder "$name")"
    echo "review-guard: note: branch $name $verb; not the main checkout's branch${where:+, checked out in $where}; another session's change unless the round made it (last reflog entry: $(subject "$name"))"
  fi
}
while read -r _ name sha; do
  [ -n "$name" ] || continue
  was="$(grep -m1 "^branch $name " <<< "$recorded" | cut -d' ' -f3)"
  if [ -z "$was" ]; then branch_change "$name" added; elif [ "$was" != "$sha" ]; then branch_change "$name" moved; fi
done < <(grep '^branch ' <<< "$now")
while read -r _ name _; do
  [ -n "$name" ] || continue
  grep -q "^branch $name " <<< "$now" || branch_change "$name" removed
done < <(grep '^branch ' <<< "$recorded")
if [ "$moved" -ne 0 ]; then
  fresh=$(($(line "$now" count) - $(line "$recorded" count)))
  if [ "$fresh" -gt 0 ]; then
    echo "review-guard: reflog entries written to the main checkout's HEAD since start (newest first):"
    git -C "$main" reflog show HEAD --format='  %h %gs' 2> /dev/null | head -n "$fresh"
  fi
else
  echo "review-guard: unchanged"
fi
exit "$moved"
