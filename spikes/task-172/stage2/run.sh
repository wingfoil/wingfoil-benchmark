#!/bin/bash
# task-172 stage 2 on the host: build the run's image with the fake agent (nothing downloaded but the pinned base), then
# run in-container.sh in it, offline (--network none), niced. Usage: spikes/task-172/stage2/run.sh <repo> <stage-1 out> <out>
set -euo pipefail
repo="$(cd "${1:?repo}" && pwd)"; pack="$(cd "${2:?stage-1 out dir}" && pwd)"; out="${3:?out dir}"
mkdir -p "$out"; out="$(cd "$out" && pwd)"
spike="$repo/spikes/task-172"

image=task-172-spike:latest
nice -n 19 ionice -c3 docker build --quiet --build-arg AGENT_NAME=fake -t "$image" "$repo/docker/run-image"
nice -n 19 ionice -c3 docker run --rm --network none --name task-172-spike \
  -v "$pack:/pack:ro" -v "$spike:/spike:ro" -v "$repo/node_modules:/deps/node_modules:ro" -v "$repo/scenarios/S1/1.1/seed:/seed:ro" -v "$out:/out" \
  "$image" bash /spike/stage2/in-container.sh
