#!/bin/bash
# The wingfoil arm's setup, step A (REQ-RUN-03, adr-003 decisions 3, 6, 8, 9; REQ-RUN-17; dl-021 step A, task-114):
# WingFoil set up as its documentation sets it up (prelude.sh, shared with the step-of arms), then one workflow instance
# opened. The runner has already written the git identity (Benchmark Approver), copied this directory to ~/arm, the
# WingFoil under test to ~/harness.tgz and, if the scenario has one, its configuration to ~/scenario.
set -euo pipefail
# WORKSPACE and HOME are set otherwise only when the runner snapshots this configuration for the
# baseline-docs generator (task-015), in a one-off container with a build directory as its home.
WORKSPACE="${WORKSPACE:-/workspace}"
export PATH="$HOME/.local/bin:$PATH"
cd "$WORKSPACE"

# Steps 1 to 4: WingFoil under test, the project, the scenario's configuration, the approver.
# shellcheck source=prelude.sh
source "$(dirname "${BASH_SOURCE[0]}")/prelude.sh"

# 5. One workflow instance, opened by the setup (dl-021 step A): the scenario starts from a project already past its
#    inception and specification, so those two steps are recorded complete here, and the instance waits at its
#    delivery. The agent opens a new instance for a later request (the manual's rule; task-107's option A: on 0.3.1's
#    Kanban scaffold an instance's delivery runs once, then reaches its sunset).
wingfoil workflow start sw-life-cycle > /dev/null
wingfoil workflow finalize > /dev/null
wingfoil workflow finalize > /dev/null
echo "setup done: $(git log --format=%s | head -n 3 | tr '\n' '|')"
