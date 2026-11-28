#!/bin/bash
# task-172 stage 2, inside the run's image (docker/run-image, AGENT_NAME=fake: no agent installed, offline):
# S1 set up as the wingfoil arm's setup sets it up (arms/wingfoil/setup.sh, steps 2–5) plus the runner's agent, then
# the external runner driven in container mode by its caller (this script) with the gate wrapper as fixed approver.
#   /seed  S1 1.1 seed (read-only)   /pack  the stage-1 harnesses.tar.gz (read-only)   /spike  spikes/task-172 (read-only)
#   /deps  the Benchmark's node_modules: wingfoil 0.3.2 and js-yaml (read-only)   /out  the records and logs
set -uo pipefail
VERSION=1.2.6
H=/home/node/runner-home; CO=/home/node/s1; ORIGIN=/home/node/s1-origin.git; SRC=/home/node/s1-src
REC=/out/records; STATE=/home/node/container-state
export PATH=/home/node/.local/bin:$PATH
say() { printf '\n=== %s\n' "$*"; }
fail() { echo "STOP: $*"; exit 1; }

say "the image"
node --version; git --version; command -v claude || echo "no claude installed (AGENT_NAME=fake)"

say "the agent's CLIs: wingfoil 0.3.2 as the arm installs it (a wrapper on PATH), the scripted fake as claude"
mkdir -p /home/node/.local/bin
printf '#!/bin/sh\nexec node /deps/node_modules/wingfoil/dist/cli.js "$@"\n' > /home/node/.local/bin/wingfoil
printf '#!/bin/sh\nexec node /spike/stage2/fake-claude.mjs "$@"\n' > /home/node/.local/bin/claude
chmod +x /home/node/.local/bin/wingfoil /home/node/.local/bin/claude
wingfoil --version; claude --version
export FAKE_CLAUDE_SCRIPT=/spike/stage2/fake-script.json FAKE_CLAUDE_LOG=/out/fake-claude.jsonl

say "S1 as the wingfoil arm sets it up (seed, init --template Kanban, the approver, one sw-life-cycle instance at its delivery)"
mkdir -p "$SRC" && cp -R /seed/. "$SRC/" && cd "$SRC" || fail "no seed"
# The approver's identity in the container's global git config, as the Benchmark's runner writes it before an arm's
# setup: the runner refuses a checkout whose own git config holds any key outside its allowlist (user.* included).
git config --global user.name "Benchmark Approver" && git config --global user.email approver@benchmark.localhost
git init -q -b main
git add --all && git commit -q -m "seed: S1 1.1" || fail "seed commit"
wingfoil init --template Kanban > /dev/null || fail "wingfoil init"
wingfoil dna add team.members --value "Benchmark Approver" --entry-email approver@benchmark.localhost --entry-roles approver > /dev/null || fail "dna add approver"
# What the runner arm adds to step A's setup: the runner's agent, which executes every role but the approver's
# (product-owner included: S1's request becomes a task at kanban-delivery.plan).
wingfoil dna add team.agents --value "Benchmark Runner" --entry-email benchmark-runner@wingfoil.github.io \
  --entry-executes_as developer,reviewer,qa,architect,product-owner --entry-approval_authority false > /dev/null || fail "dna add agent"
# The runner's notices file, with its markers (doctor: "docs/notices.md is missing, or lacks its open and closed markers").
mkdir -p docs && printf '# Notices\n\nThe external workflow runner\x27s notices for this run.\n\n## Open\n\n<!-- runner:open -->\n\n## Closed\n\n<!-- runner:closed -->\n' > docs/notices.md
git add docs/notices.md && git commit -q -m "chore: the runner's notices file" || fail "notices"
wingfoil workflow start sw-life-cycle > /dev/null && wingfoil workflow finalize > /dev/null && wingfoil workflow finalize > /dev/null || fail "workflow start"
git log --format='%h %an: %s' | head -n 8

say "origin, the line's checkout, and the runner home (a clone of the same origin, with the packed runner in it)"
git clone -q --bare "$SRC" "$ORIGIN" && git clone -q "$ORIGIN" "$CO" && git clone -q "$ORIGIN" "$H" || fail "clones"
mkdir -p /home/node/pack && tar -xzf /pack/harnesses.tar.gz -C /home/node/pack && chmod -R u+X,go+X /home/node/pack
P=/home/node/pack/wingfoil-runner/$VERSION
cp -R "$P/common/." "$H/" && mkdir -p "$H/.wingfoil/agents/custom" && cp "$P/adapters/claude-sonnet.yaml" "$H/.wingfoil/agents/custom/"
# The campaign's runner config (stage2/runner.s1.yaml) in place of the packed governance one: see the Execution notes.
mkdir -p "$H/config" && cp /spike/stage2/runner.s1.yaml "$H/config/runner.yaml"
ln -s /deps/node_modules "$H/node_modules"
node "$H/scripts/runner/manifest.mjs" --digest sha256:0c22a39ed7d204fc53508fb07de5e28d63a90b92f5cb6e1ee8877485642c0157 || fail "manifest"

export WINGFOIL_RUNNER_CONTAINER=1 WINGFOIL_RUNNER_STATE="$STATE"
mkdir -p "$STATE" "$REC"
cd "$H"
say "doctor"
node scripts/runner/run.mjs --container --line trunk --record-dir "$REC" --doctor; echo "doctor exit $?"

for round in 1 2 3 4 5 6; do
  say "round $round: node scripts/runner/run.mjs --container --line trunk --record-dir $REC --until-idle"
  node scripts/runner/run.mjs --container --line trunk --record-dir "$REC" --until-idle
  code=$?
  echo "run.mjs exit $code"
  [ -f "$REC/waiting.json" ] && { echo "waiting.json:"; cat "$REC/waiting.json"; }
  case "$code" in
    12) say "round $round: the wrapper rules what waits"; node /spike/gate-wrapper.mjs "$REC/waiting.json"; w=$?; echo "wrapper exit $w"; [ "$w" = 0 ] || break ;;
    0) ;;
    *) break ;;
  esac
done

say "the records"
ls -la "$REC"
for f in "$REC"/*.json; do [ -f "$f" ] || continue; [ "$(basename "$f")" = waiting.json ] && continue; echo "--- $f"; node -e '
  const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  console.log(JSON.stringify({ line: r.line, instance: r.instance, step: r.step, adapter: r.adapter, model: r.model, tokens: r.tokens, exit_status: r.exit_status, result: r.result, record_id: r.record?.id, record_role: r.record?.role, record_tier: r.record?.tier }, null, 1));' "$f"; done
say "the fake's launches"; cat /out/fake-claude.jsonl 2>/dev/null
say "the checkout"; git -C "$CO" log --format='%h %an: %s' | head -n 20; wingfoil --format json workflow status 2>/dev/null | head -c 0
cd "$CO" && wingfoil workflow status | head -n 20
say "the container ledger"; ls -la "$STATE"; cat "$STATE"/*.jsonl 2>/dev/null | cut -c1-300
