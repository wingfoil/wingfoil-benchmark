#!/bin/bash
# The fixture arm's setup (REQ-RUN-03). It says who and where it ran, which the docker suite reads
# back from setup/log.txt, and changes nothing the agent will see.
set -euo pipefail
# The run's user is the host's ids with no passwd entry (bug-070), so it is printed as ids, never by name; and the
# home it takes as its own must be writable to it.
touch "$HOME/.fixture-home-writable"
rm "$HOME/.fixture-home-writable"
echo "fixture setup ran as $(id -u):$(id -g) in $(pwd), from $(dirname "$0")"
