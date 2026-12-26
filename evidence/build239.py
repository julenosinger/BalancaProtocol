"""Build and verify the reviewed snapshot with deterministic member metadata."""
from base64 import b64encode
from hashlib import sha256
from io import BytesIO
from json import loads
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from PIL import Image

name = 'PROMMX-2.3.9-Evidencias.zip'
root = Path('evidence/prommx239')
reports = sorted(Path('.').glob('PROMMX-2.3.9-*.md'))
assert len(reports) == 10
paths = reports + sorted(root.glob('*.*'))
source = ['automation/v5/src/IntentSettlement239.sol', 'automation/v5/test/Settlement239.t.sol',
          'automation/v5/test/Stateful239.t.sol', 'automation/v5/test/Arb239.sol',
          'vault/bundle-settlement239.cjs', 'vault/intent239.cjs', 'vault/intent239-ui.cjs',
          'vault/intent-route239.cjs', 'worker/preview239.mjs', 'worker/build.cjs',
          'automation/test/settlement239.test.cjs', 'automation/test/lab239.cjs',
          'automation/test/lanes239.cjs', 'automation/test/identity239.cjs',
          'automation/test/intent239.browser.cjs', 'automation/test/preview239.browser.cjs',
          'automation/test/adversarial239.cjs','automation/test/tape239.cjs']
paths.extend(Path(s) for s in source)
paths.extend(sorted(Path('automation/settlement239').glob('*.*')))
paths.extend(sorted(Path('.github/workflows').glob('prommx239-*.yml')))
paths.extend([Path('evidence/build239.py'),Path('.github/workflows/v5-fee-evidence.yml')])
files = {p.as_posix():p.read_bytes() for p in paths}
for p in paths:
    if p.suffix == '.jpg':
        with Image.open(p) as im:
            print('PHOTO239',p.name,im.size)
            assert im.format == 'JPEG' and min(im.size)>24
            im.verify()
    if p.suffix == '.json':
        loads(files[p.as_posix()])
assert len(list(root.glob('*.jpg'))) >= 6
assert len(loads((root/'local-browser.json').read_text())['trades']) == 20
assert len(loads((root/'public-state.json').read_text())['liveQuotes']) == 2
assert len(loads((root/'local-executor.json').read_text())['faults']) == 26
artifacts = {'99801':'b32c19a1f7cfc292f51f46368c69d347abe0e69600e559607ba46e4abbbf1dfb',
             '99901':'07e0948b99796f177882df95e2d8f04e2dec9671ea78acba0ae240d18968096a'}
for chain, expected in artifacts.items():
    assert sha256((root/('creation-'+chain+'.json')).read_bytes()).hexdigest() == expected
files['SHA256SUMS'] = ''.join(f'{sha256(data).hexdigest()}  {path}\n' for path,data in sorted(files.items())).encode()
out = BytesIO()
with ZipFile(out,'w') as z:
    for path,content in sorted(files.items()):
        entry = ZipInfo(path,(2026,12,26,0,0,0))
        entry.external_attr = 0o100644 << 16
        z.writestr(entry,content,compress_type=ZIP_DEFLATED,compresslevel=9)
source_bytes = out.getvalue()
archive = Path(name)
stored = archive.read_bytes() if archive.exists() else source_bytes
with ZipFile(BytesIO(stored)) as z:
    assert z.testzip() is None and len(z.namelist()) == len(files)
    for key,value in files.items():
        assert z.read(key) == value, key
digest = sha256(stored).hexdigest()
print('PACKAGE239',len(files),len(stored),digest)
if archive.exists():
    assert Path(name+'.sha256').read_text().strip() == digest+'  '+name
    assert source_bytes == stored
    print('ARCHIVE239 verified committed archive, manifest, source, reports, images, creation payloads and deterministic rebuild')
else:
    data = b64encode(stored).decode()
    for n in range(0,len(data),3500):
        print('ZIP239 evidence',n,data[n:n+3500])
