#!/usr/bin/env bash
# The review guard (task-167): reports when the main checkout moved while a review round ran. `start` records, in a
# file under the checkout's git directory (never in its work tree), the checkout's HEAD, the newest entry of its
# reflog, its current branch and the commit every local branch points at; `check` compares the same facts with the
# record. A review or helper agent works in a temporary directory of its own: the main checkout must not move.
# Exit 0 and `review-guard: unchanged` when equal; exit 1 and one line per difference (`HEAD moved`, `reflog moved`,
# `branch <name> moved|added|removed`) when it moved; exit 2 when there is no record or no repository.
# Reads git only, writes only its record, starts no agent.
# Usage: scripts/review-guard.sh start|check [<main-checkout>]   (default: the first entry of `git worktree list`)
set -uo pipefail
mode="${1:-}"
case "$mode" in start | check) ;; *) echo "usage: review-guard.sh start|check [<main-checkout>]" >&2; exit 2 ;; esac
main="${2:-$(git worktree list --porcelain 2> /dev/null | sed -n '1s/^worktree //p')}"
[ -n "$main" ] || { echo "review-guard: not in a git repository" >&2; exit 2; }
gitdir="$(git -C "$main" rev-parse --absolute-git-dir 2> /dev/null)" || { echo "review-guard: $main is not a git repository" >&2; exit 2; }
record="$gitdir/review-guard.record"

facts() {
  echo "head $(git -C "$main" rev-parse HEAD 2> /dev/null || echo none)"
  echo "reflog $(git -C "$main" reflog -1 --format='%H %gd %gs' 2> /dev/null || true)"
  echo "current $(git -C "$main" symbolic-ref -q --short HEAD 2> /dev/null || echo detached)"
  git -C "$main" for-each-ref --format='branch %(refname:short) %(objectname)' refs/heads
}

if [ "$mode" = start ]; then
  facts > "$record" || { echo "review-guard: cannot write $record" >&2; exit 2; }
  echo "review-guard: recorded in $record"
  exit 0
fi

[ -f "$record" ] || { echo "review-guard: no record in $gitdir: run start first" >&2; exit 2; }
now="$(facts)"
recorded="$(cat "$record")"
moved=0
line() { grep -m1 "^$2 " <<< "$1" | cut -d' ' -f2-; }
report() { echo "review-guard: $1"; moved=1; }
[ "$(line "$recorded" head)" = "$(line "$now" head)" ] || report "HEAD moved"
[ "$(line "$recorded" reflog)" = "$(line "$now" reflog)" ] || report "reflog moved"
[ "$(line "$recorded" current)" = "$(line "$now" current)" ] || report "current branch moved"
while read -r _ name sha; do
  [ -n "$name" ] || continue
  was="$(grep -m1 "^branch $name " <<< "$recorded" | cut -d' ' -f3)"
  if [ -z "$was" ]; then report "branch $name added"; elif [ "$was" != "$sha" ]; then report "branch $name moved"; fi
done < <(grep '^branch ' <<< "$now")
while read -r _ name _; do
  [ -n "$name" ] || continue
  grep -q "^branch $name " <<< "$now" || report "branch $name removed"
done < <(grep '^branch ' <<< "$recorded")
[ "$moved" -eq 0 ] && echo "review-guard: unchanged"
exit "$moved"
