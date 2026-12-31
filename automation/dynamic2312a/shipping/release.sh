#!/usr/bin/env bash
# Build and reproduce from the same commit, npm lockfile and reader 02 ledger.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
cd "$root"
here=automation/dynamic2312a/shipping
dest="$1"
[[ "$dest" = /* && ! -e "$dest" && -f "$2" ]]
mkdir -p "$dest/site" "$dest/infrastructure"
bash automation/dynamic2312a/build.sh "$dest/site"
rm "$dest/site/reader.js"
node "$here/capacity-build.cjs" "$dest/infrastructure"
node "$here/risk-build.cjs" "$dest/infrastructure"
node "$here/economy-build.cjs" "$dest/private"
node -e 'require("./automation/dynamic2312a/shipping/capacity-provider.cjs").build(process.argv[1])' "$dest/private"
node "$here/history-link.cjs" "$dest/private" "$dest/infrastructure"
node "$here/readers.cjs" "$dest/readers" "$2" "$3"
node "$here/release.cjs" "$dest"
(
 cd "$dest"
 sha256sum -c --quiet SHA256SUMS
 find . -name '*.mjs' -print0 | xargs -0 -n1 node --check
 tar --sort=name --mtime=@0 --format=gnu --mode=u+rwX,go-rwx --owner=0 --group=0 --numeric-owner -cf - . | gzip -n > "$dest.tar.gz"
)
sha256sum "$dest.tar.gz"
