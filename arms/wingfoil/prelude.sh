# The wingfoil arm's shared setup prelude (REQ-RUN-03, adr-003 decisions 3, 6, 8, 9; task-173 review F2): WingFoil set up
# as its documentation sets it up, the scenario's configuration, the approver. SOURCED by setup.sh (step A) and by the
# setup of every step-of arm (arms/wingfoil-runner, step B), never run alone: it expects `set -euo pipefail`,
# WORKSPACE and PATH from the caller, and the current directory the workspace.

# 1. The WingFoil under test, outside the workspace, called `wingfoil` (never `npx wingfoil`).
mkdir -p "$HOME/.local/bin"
tar -xzf "$HOME/harness.tgz" -C "$HOME"
printf '#!/bin/sh\nexec node %s/wingfoil/dist/cli.js "$@"\n' "$HOME" > "$HOME/.local/bin/wingfoil"
chmod +x "$HOME/.local/bin/wingfoil"
echo "WingFoil under test: commit $(cat "$HOME/wingfoil/.wingfoil-commit"), at $(command -v wingfoil)"

# 2. The project, as WingFoil's documentation sets it up: `init`'s Kanban scaffold, no workflow of the benchmark's own
#    (experiment design 1.5). `init` commits by itself.
wingfoil init --template Kanban > /dev/null

# 3. The scenario's configuration, if any (dl-005): copied over init's files, committed once.
if [ -d "$HOME/scenario" ]; then
  cp -R "$HOME/scenario/." "$WORKSPACE/"
  git add --all
  git commit --quiet --message "chore(wingfoil): apply the scenario configuration"
fi

# 4. The approver member, after the scenario's configuration, which may bring its own dna.yaml; added
#    only if no member has its e-mail yet. `dna add` commits by itself (since WingFoil v0.2.2; usage note N33
#    asked for this verb), and WingFoil reads approval authority from the committed dna.yaml (v0.2.2,
#    v0.3.0, v0.3.1 and v0.3.2, which decide every transition from HEAD). The team is
#    read whole first, as JSON: `grep -q` closing a pipe early would fail it under pipefail. A scenario's
#    dna.yaml naming another member "Benchmark Approver", or with no `approver` role, makes `dna add`
#    refuse, and the setup fail.
#    In a scenario with a separate approver (task-118, dl-029 option (b1)) the runner has written the developer's
#    identity instead: the agent is then declared a developer only, and the scenario's dna.yaml names its approver.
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
