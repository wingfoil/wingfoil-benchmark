#!/usr/bin/env bash
# task-172 stage 1 (criterion 1): the external runner's files packed as a campaign's harnesses.tar.gz would hold
# them, then extracted into a fresh folder where manifest.mjs checks them against the pinned digest.
#
# Layout of the archive, one harness directory as under .cache/harnesses/<tool>/<version>/ (REQ-FMT-12):
#   wingfoil-runner/<version>/common/   every file scripts/runner/MANIFEST.sha256 lists, at its repository path,
#                                       and MANIFEST.sha256 itself (manifest.mjs finds it two folders above itself)
#   wingfoil-runner/<version>/adapters/ the adapters the line's tiers name (.wingfoil/agents/custom/<name>.yaml)
#   wingfoil-runner/<version>/config/runner.yaml   the Benchmark's runner config, never runner.local.yaml
# Never packed: config/runner.local.yaml, the ledger or its key (the runner's state folder, outside the repository).
#
# Usage: spikes/task-172/pack.sh <repo> <out dir> <expected digest sha256:…>
set -euo pipefail
repo="$(cd "${1:?repo}" && pwd)"
out="${2:?out dir}"
expected="${3:?expected digest}"
version="$(cat "$repo/scripts/runner/VERSION")"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
root="$stage/wingfoil-runner/$version"
mkdir -p "$root/common/scripts/runner" "$root/adapters" "$root/config"

# The common files, by the manifest's own list. A machine file the repository leaves out stays out, as
# manifest.mjs allows (scripts/setup/codex-apparmor.sh here: the Benchmark runs no Codex line).
while read -r _sum path kind; do
  if [ ! -e "$repo/$path" ] && [ "${kind:-}" = machine ]; then echo "left out (machine file, not in the repository): $path"; continue; fi
  mkdir -p "$root/common/$(dirname "$path")"
  cp "$repo/$path" "$root/common/$path"
done < "$repo/scripts/runner/MANIFEST.sha256"
cp "$repo/scripts/runner/MANIFEST.sha256" "$root/common/scripts/runner/MANIFEST.sha256"

# The adapters the line's tiers name, read from config/runner.yaml (lines.*.tiers values).
adapters="$(node -e '
  const yaml = require(process.argv[1] + "/node_modules/yaml");
  const config = yaml.parse(require("node:fs").readFileSync(process.argv[1] + "/config/runner.yaml", "utf8"));
  const names = new Set(Object.values(config.lines ?? {}).flatMap((l) => Object.values(l.tiers ?? {})));
  console.log([...names].sort().join("\n"));
' "$repo")"
for name in $adapters; do cp "$repo/.wingfoil/agents/custom/$name.yaml" "$root/adapters/$name.yaml"; done
cp "$repo/config/runner.yaml" "$root/config/runner.yaml"

# What must never be in it.
if find "$root" \( -name 'runner.local.yaml' -o -name 'ledger*' -o -name '*.key' \) | grep -q .; then
  echo "pack: a local override, the ledger or its key is in the pack" >&2; exit 1
fi

# The Benchmark's reproducible tar flags (src/results/transcripts.ts REPRODUCIBLE).
mkdir -p "$out"
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode=u=rw,go=r --format=gnu \
  --use-compress-program='gzip -n' -cf "$out/harnesses.tar.gz" -C "$stage" wingfoil-runner
echo "archive: $out/harnesses.tar.gz sha256 $(sha256sum "$out/harnesses.tar.gz" | cut -d' ' -f1)"
tar -tzf "$out/harnesses.tar.gz"

# Extracted into a folder of its own, and checked there with the packed manifest.mjs.
check="$(mktemp -d)"
tar -xzf "$out/harnesses.tar.gz" -C "$check"
echo "extracted: $check"
# The gap this stage found: --mode=u=rw,go=r gives every directory mode 0644 too, so the extracted tree cannot be
# entered. The reader's workaround, until the pack's flags give directories their x bit (u=rwX,go=rX):
echo "directories as packed: $(find "$check" -maxdepth 1 -mindepth 1 -printf '%M %p\n')"
chmod -R u+X,go+X "$check"
echo "\$ node $check/wingfoil-runner/$version/common/scripts/runner/manifest.mjs --digest $expected"
node "$check/wingfoil-runner/$version/common/scripts/runner/manifest.mjs" --digest "$expected"
