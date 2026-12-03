#!/bin/bash
# The wingfoil-runner arm's setup, step B (REQ-RUN-03, REQ-RUN-17; dl-037 B, task-173): the wingfoil arm's prelude
# (WingFoil as its documentation sets it up, the scenario's configuration, the approver: sourced from the base arm's
# directory, which the Benchmark's runner copies to ~/arm/wingfoil, never copied here), then the external runner
# installed at its pinned release. No workflow instance is opened here: the runner opens one per request
# (`run.mjs --requests`, runner 1.2.9+). The Benchmark's runner has already written the git identity, copied this
# directory to ~/arm, the base arm's to ~/arm/wingfoil, the WingFoil under test to ~/harness.tgz and the runner's files
# at its tag (the harness archive of the tool `wingfoil-runner`, T12) to ~/runner-harness.tgz; if the scenario has one,
# its configuration is in ~/scenario.
#
# Not recorded here, and not the wingfoil arm's step 5 either: the inception and specification steps of an instance.
# Step A records them complete in the one instance its setup opens; the runner opens its own instances, which start at
# `sw-life-cycle`'s inception, outside `launch.allow` (`kanban-delivery`). Whether the first instance of a run then
# waits for a step the runner never launches is NOT observed (task-173 review F3): a dry run of this arm in a container
# decides it before the arm is called ready, and the follow-up element for it is named in the task's notes.
set -euo pipefail
WORKSPACE="${WORKSPACE:-/workspace}"
export PATH="$HOME/.local/bin:$PATH"
cd "$WORKSPACE"

# The external runner's pin: tag runner-1.2.11 (task-183) and its manifest digest.
RUNNER_TAG=runner-1.2.11
RUNNER_DIGEST=sha256:ac88e8c17923cd2588daabd47a7a84a3f2040dc546d1f1c8b79e3e8eed9318be

# Steps 1 to 4 of the wingfoil arm: WingFoil under test, the project, the scenario's configuration, the approver.
# shellcheck source=../wingfoil/prelude.sh
source "$HOME/arm/wingfoil/prelude.sh"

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
# What run.mjs reads of its home besides its own files (task-185's dry run): WingFoil's run-log module from
# node_modules (the WingFoil under test, linked; js-yaml came with the archive), a package name and the project's team.
ln -s "$HOME/wingfoil" "$RUNNER_HOME/node_modules/wingfoil"
printf '{ "name": "wingfoil-runner-home", "private": true }\n' > "$RUNNER_HOME/package.json"
cp .wingfoil/dna.yaml "$RUNNER_HOME/.wingfoil/dna.yaml"
# The identity the Benchmark's runner wrote in the checkout's own git config moves to the container user's global one:
# the external runner does nothing in a checkout whose config holds user.* (exit 11), and gate.mjs commits as it.
git config --global user.name "$(git config user.name)"
git config --global user.email "$(git config user.email)"
git config --unset user.name
git config --unset user.email
# The external runner fetches `origin` before it works (task-185's dry run): a bare repository in the container, made
# from the checkout, pushed to by nobody (`push: false`).
git clone --quiet --bare "$WORKSPACE" "$HOME/origin.git"
git remote add origin "$HOME/origin.git"
git fetch --quiet origin
git branch --quiet --set-upstream-to=origin/main main
node "$RUNNER_HOME/scripts/runner/manifest.mjs" --digest "$RUNNER_DIGEST"
echo "setup done: runner ${RUNNER_TAG}, $(git log --format=%s | head -n 3 | tr '\n' '|')"
