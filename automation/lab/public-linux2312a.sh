#!/bin/bash
# PROMMX 2.3.12A - stage A. Public inputs only. Run as a regular user in a clean shell.
set -Eeuo pipefail
umask 077
export LC_ALL=C PATH=/usr/bin:/bin
# The bootstrap and CI supply an empty environment with just HOME and PATH.
exec 2>/dev/null
stage=HOST
stop() { printf 'A_STOP %s\n' "$stage"; exit 1; }
trap stop ERR
[[ $EUID != 0 && $(uname -s) == Linux && $(uname -m) == x86_64 ]] || stop
for cmd in basename dirname stat cut curl git jq xz tar sha256sum awk df find sort xargs sqlite3 nproc realpath timeout; do
  command -v "$cmd" >/dev/null || stop
done
[[ -d $HOME && -O $HOME && ! -L $HOME && $(realpath -e "$HOME") == "$HOME" ]] || stop
cd "$HOME"
if git rev-parse --git-dir >/dev/null 2>&1; then stop; fi
if grep -q ' - vboxsf ' /proc/self/mountinfo; then stage=SHARED_FOLDER; stop; fi
base=$HOME/PROMMX-2312A
[[ ! -L $base ]] || stop
if [[ ! -e $base ]]; then mkdir -m 700 "$base"; fi
[[ -d $base && -O $base && $(stat -c %a "$base") == 700 && $(realpath -e "$base") == "$base" ]] || stop
cd "$base"
if git rev-parse --git-dir >/dev/null 2>&1; then stop; fi
[[ ! -d sealed && ! -d lab/prepared ]] || { stage=PUBLIC_ONLY; stop; }
out=$base/public-f9422fdd
[[ ! -e $out && ! -L $out ]] || { stage=EXISTING_PUBLIC; stop; }
ram() { awk '/^MemAvailable:/{print int($2/1024)}' /proc/meminfo; }
disk=$(df -Pm . | awk 'END{print $4}')
printf 'A1 HOST linux-x64 cpu=%s ramMiB=%s availableMiB=%s swapMiB=%s freeMiB=%s\n' \
  "$(nproc)" "$(awk '/^MemTotal:/{print int($2/1024)}' /proc/meminfo)" "$(ram)" \
  "$(awk '/^SwapTotal:/{print int($2/1024)}' /proc/meminfo)" "$disk"
(( disk >= 3072 )) || { stage=SPACE; stop; }
tmp=$(mktemp -d "$base/.prep.XXXXXXXX")
trap 'case "$tmp" in "$base"/.prep.????????) rm -rf -- "$tmp";; esac' EXIT
export HOME=$tmp/home TMPDIR=$tmp/tmp
mkdir "$HOME" "$TMPDIR" "$tmp/bundle"
root=$tmp/bundle
cd "$root"
mkdir -p tools runtime audit-2312a source/vault
get() {
  curl -qfsSL --proto '=https' --proto-redir '=https' --connect-timeout 15 --max-time 240 \
    --retry 2 --retry-max-time 280 --output "$2" "$1" 2>/dev/null
}
verify() { printf '%s  %s\n' "$1" "$2" | sha256sum --check --status -; }
stage=NODE_DOWNLOAD
archive=node-v24.14.0-linux-x64.tar.xz
get "https://nodejs.org/download/release/v24.14.0/$archive" "$tmp/node.tar.xz"
stage=NODE_SHA256
verify 41cd79bb7877c81605a9e68ec4c91547774f46a40c67a17e34d7179ef11729df "$tmp/node.tar.xz"
stage=NODE_CHECK
tar -xJf "$tmp/node.tar.xz" --strip-components=1 --no-same-owner -C tools
export PATH="$root/tools/bin:/usr/bin:/bin"
[[ $(node -p 'process.platform+" "+process.arch+" "+process.version') == 'linux x64 v24.14.0' ]]
[[ $(npm --version) == 11.9.0 ]]
[[ $(sqlite3 :memory: 'select 1;') == 1 ]]
printf 'A2 NODE 24.14.0 NPM 11.9.0 SQLITE %s\n' "$(sqlite3 :memory: 'select sqlite_version();')"
stage=GIT_INPUT
ref=f9422fdd5846df9db5edd6b1f856ca30e839fff8
source_ref=9eb0532e3a03c08512cb1b425defd4f8cf9256d5
audit=automation/dynamic2312a/audit
origin=https://raw.githubusercontent.com/julenosinger/BalancaProtocol
n=0
while read -r hash file; do
  case "$file" in
    "$audit"/*) path=audit-2312a/$(basename "$file"); rev=$ref ;;
    *) path=source/$file; rev=$source_ref ;;
  esac
  mkdir -p "$(dirname "$path")"
  n=$((n+1))
  stage=PUBLIC_FETCH_$n
  get "$origin/$rev/$file" "$path"
  stage=PUBLIC_SHA256_$n
  verify "$hash" "$path"
done <<'PINS'
5ae27ab76fa68af90aea2d010bcf813d180d1497d38fd81cb87ea13981f34940 automation/infra2312a/installed.cjs
bd9a76ca6b45bbadd990dc9234378a24b66803f60a4e47ab658b1da3d4a6970f automation/infra2312a/compose.cjs
fc3ebe3e0776b99ae9be677c891abd068f9fd32dd50b2d7c065743d0fb7bf843 market/candles238.cjs
3619a418d4030bf7b68160e133d77dfb01454af71f55b7f35a24396e41e98d6d automation/infra2312a/reliability.cjs
9e2aa59f5ffd0620a0655c530f4db48152241670ee11f9588893f2eccf729ee8 automation/live2312a/stage.cjs
70bbaf1b08cb94c49188c2dcd3bafaffd56cf720bfb0e7f7ced4ec145c334ac2 automation/live2311/stage-executor.cjs
41b87464bf947eacbec799a57ada8627cf12434e68055e4864f12e699b9b8099 automation/dynamic2312a/audit/driver.cjs
929a27c30d48b655e6e5b865bb1138fb5d3a29f4f9714e3fc649f059d0849d34 automation/dynamic2312a/audit/seal.cjs
8fb157bf303c7ed56105fad6446ad5b8e7152d4ae0f21f963d88bde37138001e automation/dynamic2312a/audit/meter.cjs
981f262d2ab72947d09e200fd9ca72507270fdbedaf2989a415f214d5000882a automation/dynamic2312a/audit/plan.cjs
327ec8d787246fa843623735ebab5e9f9f2a4d3a3afb28fb834b8131f5e451ea automation/dynamic2312a/audit/budget.cjs
1ec27917a10a2c1c8d36066a95ace0e15fbbd69569275dee1a17a022eb12638c automation/dynamic2312a/audit/exercise.cjs
c7b5ff79480220a7f617191e6ff9d6e3e8ea4f44965bba43d22e342f098a35b2 automation/dynamic2312a/audit/audit.test.cjs
9a5aca7623a7050cd11e5d6cd7fa9de41df9eaeebb23d8b0572c91bcf1962028 automation/dynamic2312a/audit/compat.cjs
fcb41c0923071e82dac5943feeb0179969bfb5ded5255fc8c2c9260bbec38999 automation/dynamic2312a/audit/lab-smoke.cjs
PINS
[[ $n == 15 ]]
printf 'A3 PUBLIC_OK audit=9 sources=6\n'
stage=WORKERD_DOWNLOAD
asset=runtime/workerd-linux-64.gz
get 'https://github.com/cloudflare/workerd/releases/download/v1.20261227.1/workerd-linux-64.gz' "$asset"
stage=WORKERD_SHA256
verify 6b76bad682c1b0be5609b00d54f7b79af3a5e5c4890642e5c2625d48c46c89d3 "$asset"
[[ $(stat -c %s "$asset") == 50270767 ]]
# All selected transitive packages and native glibc binaries are explicit.
# No lifecycle scripts, global install, inherited npm user configuration or unpinned execution.
cat > "$tmp/inventory" <<'SRI'
sdk miniflare 4.20260730.0 sha512-1Z9SB9r/o//80UA02Re3QhtcecSHAyAjf5EcKBfQVlQrCg7Miy79hl2PvtkwFLIaJ5rcrOPdDcRr577okwZPsg==
sdk @cspotcode/source-map-support 0.8.1 sha512-IchNf6dN4tHoMFIn/7OE8LWZ19Y6q/67Bmf6vnGREv8RSbBVb9LPJxEcnwrcwX6ixSvaiGoomAUvu4YSxXrVgw==
sdk @jridgewell/trace-mapping 0.3.9 sha512-3Belt6tdc8bPgAtbcmdtNJlirVoTmEb5e2gC94PnkwEW9jI6CAHUeoG85tjWP5WquqfavoMtMwiG4P926ZKKuQ==
sdk @jridgewell/resolve-uri 3.1.2 sha512-bRISgCIjP20/tbWSPWMEi54QVPRZExkuD9lJL+UIxUKtwVJA8wW1Trb1jMs1RFXo1CBTNZ/5hpC9QvmKWdopKw==
sdk @jridgewell/sourcemap-codec 1.6.0 sha512-T7jf+5zgsZHwNJ4lvQ7/aezbyk0nNX+zJVWpmHA7VYsEx7a7qr5Rg5IbtJFqkgze5Y2sruq1RUY8Q837Od7iFw==
sdk sharp 0.35.2 sha512-FVtFjtBCMiJS6yb5CX7Sop45WFMpeGw6oRKuJnXYgf/f1ms/D7LE/ZUSNxnW7rZ/dbslQWYkoqFHGPaDBtaK4w==
sdk @img/colour 1.1.0 sha512-Td76q7j57o/tLVdgS746cYARfSyxk8iEfRxewL9h4OMzYhbW4TAcppl0mT4eyqXddh6L/jwoM75mo7ixa/pCeQ==
sdk detect-libc 2.1.2 sha512-Btj2BOOO83o3WyH59e8MgXsxEQVcarkUOpEYrubB0urwnN10yQ364rsiByU11nZlqWYZm05i/of7io4mzihBtQ==
sdk semver 7.8.5 sha512-Y7/KDsb8LjooZpwaqGyulO6DQlksgCncchHGk+sZIY4SBvUocMBEFH5Ur1fI4dV+Jvl0w6cjvucaIi40puRioA==
sdk @img/sharp-libvips-linux-x64 1.3.1 sha512-+c8ukgwU62DS54nCAjw7keOfHUkmr0B5QHEdcOqRnodF/MNXJbVI8Eopoj4B/0H8Asr65I+A4Amrn7a85/md6A==
sdk @img/sharp-linux-x64 0.35.2 sha512-gi0zFJJRLswfCZmHtJdikXPOc5u7qamSOS3NHedLqLd4W8Q0NqjdBr6TTRIgsfFjqfTsHFgdfvJ9LwqSgcHiAA==
sdk undici 7.28.0 sha512-cRZYrTDwWznlnRiPjggAGxZXanty6M8RV1ff8Wm4LWXBp7/IG8v5DnOm74DtUBp9OONpK75YlPnIjQqX0dBDtA==
sdk workerd 1.20260730.1 sha512-zmfNIjwYSWFY5chGBOjWtH3xAE7p97FTC6vR4Ep98290ho6AeAR/NVcBD274YCLEUYzqm8yxdtZlxMybU8a3jA==
sdk @cloudflare/workerd-linux-64 1.20260730.1 sha512-ouyPOSMbiKPeSwUJUvxtMcxGAXs2J4aPE4T5ABIYX5ClcQx5j5bbHTmnqOQEY8sAuLTPjH7dY+iB6UI5ISlwwA==
sdk ws 8.21.0 sha512-Vsp28b7DRcimFQvrqu2Wek3z1iYxDCWqHYB8Qsnk/S4RfaCQzPGPyBNuVjJV3cd6UiKtUtp6sNM77gWvzcCH+g==
sdk youch 4.1.0-beta.10 sha512-rLfVLB4FgQneDr0dv1oddCVZmKjcJ6yX6mS4pU82Mq/Dt9a3cLZQ62pDBL4AUO+uVrCvtWz3ZFUL2HFAFJ/BXQ==
sdk @poppinss/colors 4.1.6 sha512-H9xkIdFswbS8n1d6vmRd8+c10t2Qe+rZITbbDHHkQixH5+2x1FDGmi/0K+WgWiqQFKPSlIYB7jlH6Kpfn6Fleg==
sdk kleur 4.1.5 sha512-o+NO+8WrRiQEE4/7nwRJhN1HWpVmJm511pBHUxPLtp0BUISzlBplORYSmTclCnJvQq2tKu/sgl3xVpkc7ZWuQQ==
sdk @poppinss/dumper 0.6.5 sha512-NBdYIb90J7LfOI32dOewKI1r7wnkiH6m920puQ3qHUeZkxNkQiFnXVWoE6YtFSv6QOiPPf7ys6i+HWWecDz7sw==
sdk @sindresorhus/is 7.2.0 sha512-P1Cz1dWaFfR4IR+U13mqqiGsLFf1KbayybWwdd2vfctdV6hDpUkgCY0nKOLLTMSoRd/jJNjtbqzf13K8DCCXQw==
sdk supports-color 10.2.2 sha512-SS+jx45GF1QjgEXQx4NJZV9ImqmO2NPz5FNsIHrsDjh2YsHnawpan7SNQ1o8NuhrbHZy9AZhIoCUiCeaW/C80g==
sdk @speed-highlight/core 1.2.24 sha512-qeW2e1l78afw8VhRPfPQ1Gjj+KU5XFQ/OFV5ti6eTa9bruO7mJyZtA4vw0ofqmA3tKCkROE9xLk3VZoeRc98nw==
sdk cookie 1.1.1 sha512-ei8Aos7ja0weRpFzJnEA9UHJ/7XQmqglbRwnf2ATjcB9Wq874VKH9kfjjirM6UhU2/E5fFYadylyhFldcqSidQ==
sdk youch-core 0.3.3 sha512-ho7XuGjLaJ2hWHoK8yFnsUGy2Y5uDpqSTq1FkHLK4/oqKtyUU1AFbOOxY4IpC9f0fTLjwYbslUz0Po5BpD1wrA==
sdk @poppinss/exception 1.2.3 sha512-dCED+QRChTVatE9ibtoaxc+WkdzOSjYTKi/+uacHWIsfodVfpsueo3+DKpgU5Px8qXjgmXkSvhXvSCz3fnP9lw==
sdk error-stack-parser-es 1.0.5 sha512-5qucVt2XcuGMcEGgWI7i+yZpmpByQ8J1lHhcL7PwqCwu9FPP3VUXzT4ltHe5i2z9dePwEHcDVOAfSnHsOlCXRA==
compiler esbuild 0.25.12 sha512-bbPBYYrtZbkt6Os6FiTLCTFxvq4tt3JKall1vRwshA3fdVztsLAatFaZobhkBC8/BrPetoa0oksYoKXoG4ryJg==
compiler @esbuild/linux-x64 0.25.12 sha512-uqZMTLr/zR/ed4jIGnwSLkaHmPjOjJvnm6TVVitAa08SLS9Z0VM8wIRx7gWbJB5/J54YuIMInDquWyYvQLZkgw==
SRI
cat > "$tmp/check.cjs" <<'CHECK'
'use strict'
const fs=require('node:fs'), assert=require('node:assert/strict')
const [, , file, group, phase]=process.argv
const pins=new Map(fs.readFileSync(file,'utf8').trim().split('\n').map(s=>s.split(' '))
  .filter(([g])=>g===group).map(([,name,version,integrity])=>[name,{version,integrity}]))
assert.equal(pins.size,group==='sdk'?26:2)
if(phase==='plan'){
  const dependencies=Object.fromEntries([...pins].map(([name,p])=>[name,p.version]))
  fs.writeFileSync('package.json',JSON.stringify({private:true,dependencies},null,2)+'\n',{flag:'wx'})
  process.exit(0)
}
const pkgs=JSON.parse(fs.readFileSync('package-lock.json')).packages
for(const [key,entry] of Object.entries(pkgs)){
  if(!key)continue
  assert.ok(entry.resolved.startsWith('https://registry.npmjs.org/'))
  assert.match(entry.integrity,/^sha512-[A-Za-z0-9+/]{86}==$/)
  assert.ok(key.startsWith('node_modules/'))
  if(!pins.has(key.substring(13)))assert.equal(entry.optional,true)
}
for(const [name,p] of pins){
  const e=pkgs['node_modules/'+name]
  assert.equal(e.integrity,p.integrity)
  assert.equal(e.version,p.version)
  assert.equal(e.resolved,'https://registry.npmjs.org/'+name+'/-/'+name.split('/').pop()+'-'+p.version+'.tgz')
}
if(phase==='installed'){
  const dirs=[]
  for(const d of fs.readdirSync('node_modules')){
    if(d==='.package-lock.json')continue
    if(d.startsWith('@'))for(const f of fs.readdirSync('node_modules/'+d))dirs.push(d+'/'+f)
    else dirs.push(d)
  }
  assert.deepEqual(dirs.sort(),[...pins.keys()].sort())
  for(const [name,p] of pins){
    const path='node_modules/'+name
    assert.equal(fs.lstatSync(path).isSymbolicLink(),false)
    const pkg=JSON.parse(fs.readFileSync(path+'/package.json'))
    assert.equal(pkg.version,p.version)
    assert.equal(pkg.name,name)
    assert.ok(!fs.existsSync(path+'/node_modules'))
  }
}
CHECK
export npm_config_registry=https://registry.npmjs.org/ npm_config_ignore_scripts=true npm_config_strict_ssl=true
export npm_config_cache="$tmp/npm-cache" npm_config_userconfig=/dev/null npm_config_update_notifier=false
opts=(--omit=optional --no-bin-links --ignore-scripts --no-audit --no-fund --loglevel=error)
for group in sdk compiler; do
  cd "$root"
  if [[ $group == compiler ]]; then cd source/vault; fi
  stage=LOCK_$group
  node "$tmp/check.cjs" "$tmp/inventory" "$group" plan
  npm install --package-lock-only "${opts[@]}" >"$tmp/npm.log" 2>&1
  stage=SRI_$group
  node "$tmp/check.cjs" "$tmp/inventory" "$group" lock
  stage=INSTALL_$group
  npm ci "${opts[@]}" >"$tmp/npm.log" 2>&1
  stage=VERIFY_$group
  node "$tmp/check.cjs" "$tmp/inventory" "$group" installed
done
cd "$root"
stage=BINARIES
node - <<'JS'
const a=require('node:assert/strict')
const e=require('./source/vault/node_modules/esbuild')
a.equal(e.version,'0.25.12')
a.match(e.transformSync('let ok: boolean=true',{loader:'ts'}).code,/true/)
const w=require('workerd')
a.equal(w.compatibilityDate,'2026-07-30')
a.equal(typeof require('miniflare').Miniflare,'function')
JS
node_modules/@cloudflare/workerd-linux-64/bin/workerd --version >"$tmp/july"
grep -qx 'workerd 2026-07-30' "$tmp/july"
printf 'A4 SRI_OK 28/28 MINIFLARE 4.20260730.0 WORKERD 1.20260730.1 ESBUILD 0.25.12\n'
stage=AUDIT
node --test --test-reporter=tap --test-concurrency=1 audit-2312a/audit.test.cjs >"$tmp/audit.tap" 2>&1
grep -qx '# pass 36' "$tmp/audit.tap"
for key in fail cancelled skipped todo; do grep -qx "# $key 0" "$tmp/audit.tap"; done
printf 'A5 AUDIT_OK 36/36\n'
stage=RUNTIME_SQLITE
timeout 210 node audit-2312a/lab-smoke.cjs "$root" >"$tmp/smoke" 2>&1
for n in 1 2; do grep -qx "RUNTIME_ONLY 2026-12-27 4 $n CONSUMERS 0" "$tmp/smoke"; done
[[ $(grep -c '^BIN_VERIFIED workerd 2026-12-27 v8 ' "$tmp/smoke") == 2 ]]
printf 'A6 WORKERD 2026-12-27 DATES 4/4 SQLITE_RESTART 1->2\n'
stage=FREEZE
# Preserve the root toolchain and the exact packages for a later, separate lab.
rm -rf -- "$root/state" "$root"/probe-*
printf '%s\n' "$ref" > PUBLIC_COMMIT
printf '%s\n' '86abcd55de210b5c290ac2c05f27a27d1256f4b699b5201b5874d3c69d935386' > MANIFEST_PIN
find . -type l -printf '%p -> %l\n' | sort > LINKS.txt
find . -type f -print0 | sort -z | xargs -0 sha256sum > "$tmp/FILES.sha256"
mv "$tmp/FILES.sha256" .
sha256sum --check --status FILES.sha256
seal=$(sha256sum FILES.sha256 | cut -d' ' -f1)
cd "$base"
mv -Tn "$root" "$out"
[[ ! -d $root && -f $out/FILES.sha256 ]]
printf 'A7 LOCAL_SEAL %s\n' "$seal"
printf 'A_OK PUBLIC_ONLY HANDLERS=0/14 OFFLINE=NOT_CHECKED\n'
