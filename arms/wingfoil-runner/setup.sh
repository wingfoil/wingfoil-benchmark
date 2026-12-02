#!/bin/bash
# The wingfoil-runner arm's setup, step B (REQ-RUN-03, REQ-RUN-17; dl-037 B, task-173): steps 1 to 4 are the wingfoil
# arm's (WingFoil as its documentation sets it up, the scenario's configuration, the approver), then the external
# runner is installed at its pinned release. No workflow instance is opened here: the runner opens one per request
# (`run.mjs --requests`, runner 1.2.9+). The Benchmark's runner has already written the git identity, copied this
# directory to ~/arm, the WingFoil under test to ~/harness.tgz and the runner's files at its tag (the harness archive of
# the tool `wingfoil-runner`, T12) to ~/runner-harness.tgz; if the scenario has one, its configuration is in ~/scenario.
set -euo pipefail
WORKSPACE="${WORKSPACE:-/workspace}"
export PATH="$HOME/.local/bin:$PATH"
cd "$WORKSPACE"

# The external runner's pin: tag runner-1.2.11 (task-183) and its manifest digest.
RUNNER_TAG=runner-1.2.11
RUNNER_DIGEST=sha256:ac88e8c17923cd2588daabd47a7a84a3f2040dc546d1f1c8b79e3e8eed9318be

# 1. The WingFoil under test, outside the workspace, called `wingfoil` (never `npx wingfoil`).
mkdir -p "$HOME/.local/bin"
tar -xzf "$HOME/harness.tgz" -C "$HOME"
printf '#!/bin/sh\nexec node %s/wingfoil/dist/cli.js "$@"\n' "$HOME" > "$HOME/.local/bin/wingfoil"
chmod +x "$HOME/.local/bin/wingfoil"
echo "WingFoil under test: commit $(cat "$HOME/wingfoil/.wingfoil-commit"), at $(command -v wingfoil)"

# 2. The project, as WingFoil's documentation sets it up: `init`'s Kanban scaffold.
wingfoil init --template Kanban > /dev/null

# 3. The scenario's configuration, if any (dl-005), copied over init's files, committed once.
if [ -d "$HOME/scenario" ]; then
  cp -R "$HOME/scenario/." "$WORKSPACE/"
  git add --all
  git commit --quiet --message "chore(wingfoil): apply the scenario configuration"
fi

# 4. The approver member, as the wingfoil arm adds it (same rule, same identities).
team="$(wingfoil --format json dna show team)"
agent_email="$(git config user.email)"
if [ "$agent_email" = "developer@benchmark.localhost" ]; then
  if ! grep -qi '"developer@benchmark\.localhost"' <<< "$team"; then
    wingfoil dna add team.members --value "Benchmark Developer" --entry-email developer@benchmark.localhost \
      --entry-roles developer > /dev/null
  fi
elif ! grep -qi '"approver@benchmark\.localhost"' <<< "$team"; then
  wingfoil dna add team.members --value "Benchmark Approver" --entry-email approver@benchmark.localhost \
    --entry-roles approver > /dev/null
fi

# 5. What the runner arm adds (task-172's stage 2, each found by a refusal of the runner): the runner's agent, which
#    executes every role but the approver's, product-owner included; the runner's notices file with its markers.
wingfoil dna add team.agents --value "Benchmark Runner" --entry-email benchmark-runner@wingfoil.github.io \
  --entry-executes_as developer,reviewer,qa,architect,product-owner --entry-approval_authority false > /dev/null
mkdir -p docs
if [ ! -f docs/notices.md ]; then
  printf '# Notices\n\nThe external workflow runner\x27s notices for this run.\n\n## Open\n\n<!-- runner:open -->\n\n## Closed\n\n<!-- runner:closed -->\n' > docs/notices.md
  git add docs/notices.md
  git commit --quiet --message "chore: the runner's notices file"
fi

# 6. The runner at its pinned release, outside the workspace, its files checked against the manifest digest with its
#    own manifest.mjs (the archive holds common/, adapters/ as the spike's pack did). Its S1 configuration is this
#    arm's runner.yaml; the campaign's wrapper loop runs `run.mjs --container --requests <the scenario's requests>
#    --until-idle` and answers each exit 12 with gate-wrapper.mjs.
RUNNER_HOME="$HOME/runner-home"
mkdir -p "$RUNNER_HOME"
tar -xzf "$HOME/runner-harness.tgz" -C "$HOME"
cp -R "$HOME/wingfoil-runner/${RUNNER_TAG#runner-}/common/." "$RUNNER_HOME/"
mkdir -p "$RUNNER_HOME/config" "$RUNNER_HOME/.wingfoil/agents/custom"
cp "$HOME/arm/runner.yaml" "$RUNNER_HOME/config/runner.yaml"
cp "$HOME/wingfoil-runner/${RUNNER_TAG#runner-}/adapters/"*.yaml "$RUNNER_HOME/.wingfoil/agents/custom/"
node "$RUNNER_HOME/scripts/runner/manifest.mjs" --digest "$RUNNER_DIGEST"
echo "setup done: runner ${RUNNER_TAG}, $(git log --format=%s | head -n 3 | tr '\n' '|')"
