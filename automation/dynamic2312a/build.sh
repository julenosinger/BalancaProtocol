#!/usr/bin/env bash
# Build only a disposable copy of the existing preview. Never publish this test bundle.
set -euo pipefail
out="$1"
test -d "$out"
python3 - "$out" <<'PY'
import sys,pathlib
p=pathlib.Path
b=p('automation/live2312a/build2312a.sh').read_text()
anchor=' node automation/live2312a/networks.cjs\n'
assert b.count(anchor)==1
extra="""
 test ! -d .git
 node automation/dynamic2312a/recovery.cjs
 node - <<'JS'
 const fs=require('node:fs')
 const html=fs.readFileSync('index.html','utf8')
 const mark='<script src="vault/forge-reader.js"></script>'
 if(html.split(mark).length!==2)throw Error('ambiguous')
 require('./vault/node_modules/esbuild').buildSync({entryPoints:['automation/dynamic2312a/panel.cjs'],bundle:true,
  platform:'browser',globalName:'DynamicPanel',outfile:'vault/dynamic2312a.js'})
 fs.writeFileSync('index.html',html.replace(mark,mark+'<script src="vault/dynamic2312a.js"></script>'))
JS
"""
(p(sys.argv[1])/'isolated.sh').write_text(b.replace(anchor,anchor+extra))
PY
bash "$out/isolated.sh" "$out"
