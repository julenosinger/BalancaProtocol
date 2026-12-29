#!/usr/bin/env bash
# Build on top of C in a disposable tree. Never edit the base checkout or earlier Workers.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
cd "$root"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
git archive HEAD | tar -x -C "$out"
ln -s "$root/vault/node_modules" "$out/vault/node_modules"
(
 cd "$out"
 git apply --check automation/live2311/2311c.patch
 git apply automation/live2311/2311c.patch
 for file in monitor.js vault/{atomic232,bundle-settlement239,intent-route239,intent239-ui,lp2311-model,market234,public-lp2311,renew2311a}.cjs vault/quote-start2311.js worker/pool-proofs2311a.cjs; do
  grep -q prommx-2311b-preview "$file"
  sed -i 's/prommx-2311b-preview/prommx-2312-preview/g' "$file"
 done
 sed -i 's@https://elysium-rpc.publicnode.com @https://elysium-rpc.publicnode.com https://elysium.drpc.org @g' worker/build.cjs
 node automation/live2312/overlay.cjs
 for file in monitor.js vault/{atomic232,bundle-settlement239,intent-route239,intent239-ui,lp2311-model,market234,public-lp2311,renew2311a}.cjs vault/quote-start2311.js worker/pool-proofs2311a.cjs vault/public-lp2311.json automation/live2312/{check,draft.browser}.cjs; do
  sed -i 's/prommx-2312-preview/prommx-2312a-preview/g' "$file"
 done
 node automation/live2312a/overlay.cjs
 node automation/live2312a/networks.cjs
 node automation/v5/derive.cjs
 if [[ "${2:-}" = review ]]; then
  node automation/live2312a/slow-review.cjs
  exit 0
 fi
 export PROMMX_PARALLEL2311B=99901 PROMMX_PARALLEL2311A=99901 PROMMX_PARALLEL2311=99901 PROMMX_LIVE239=99901
 node vault/bundle-settlement239.cjs
 PROMMX_SETTLEMENT_BUILD=239 node worker/build.cjs > "$1/candidate.mjs"
 cp worker/parallel2312a.mjs "$1/index.mjs"
 cp vault/forge-reader.js "$1/reader.js"
 node --check "$1/candidate.mjs"
 node --check "$1/index.mjs"
 grep -q 'https://elysium.drpc.org' "$1/candidate.mjs"
 sha256sum "$1/"{reader.js,index.mjs,candidate.mjs}
 if [[ "${2:-}" = check ]]; then
  node automation/live2312a/networks.browser.cjs "$1/candidate.mjs" "$1/network-shots"
  sed -e 's/prommx-2311b-preview/prommx-2312a-preview/g' -e 's/2311B\.2/2312A.1/g' automation/live2311/inspect2311b.cjs > automation/live2311/inspect-c.cjs
  node automation/live2311/inspect-c.cjs "$1/index.mjs"
  sed 's/prommx-2311b-preview/prommx-2312a-preview/g' automation/live2311/renewal2311b.browser.cjs > automation/live2311/cycles-c.cjs
  node automation/live2311/cycles-c.cjs "$1/candidate.mjs"
  trap 'cp -r cycles2311b "$1/cycles-c"' EXIT
  node --test automation/live2311/rpc2311c.test.cjs automation/live2312/*.test.cjs
  node --test automation/live2312a/*.test.cjs
  node automation/live2312a/check.cjs "$1/index.mjs"
  node automation/live2312/check.cjs "$1/index.mjs"
  node automation/live2312/draft.browser.cjs "$1/candidate.mjs"
  sed -e 's/prommx-2311a-preview/prommx-2312a-preview/g' -e 's/LP2311A SYNTHETIC/LP2312 SYNTHETIC/g' automation/live2311/immediate2311a.browser.cjs > automation/live2311/immediate2312.browser.cjs
  node automation/live2311/immediate2312.browser.cjs cycles2311b/lp
 fi
)
