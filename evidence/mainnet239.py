"""Deterministic Mainnet evidence set. Preserve the earlier release archive separately."""
from hashlib import sha256
from io import BytesIO
from json import loads
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path('automation/activation239')
paths = sorted(root.glob('*.*'))
for d, pattern in [('automation/settlement239', '*.*'), ('automation/v5/src', '*239*.sol'),
                   ('automation/v5/test', '*239*.sol'), ('automation/test', '*239*.cjs'),
                   ('vault', 'intent*239*.cjs'), ('.github/workflows','prommx239-*.yml')]:
    paths.extend(Path(d).glob(pattern))
paths.extend(map(Path, ['vault/latency239.cjs', 'vault/bundle-settlement239.cjs',
                        'automation/identity-ethers.mjs', 'vault/package-lock.json', 'automation/v5/foundry.toml',
                        'evidence/mainnet239.py']))
files = {p.as_posix(): p.read_bytes() for p in sorted(paths)}
assert len(files) == len(paths)
assert not any(name.endswith(('.env', '.db', '.sqlite', '.pem', '.key')) for name in files)
plan = loads((root/'plan-99901.json').read_text())
creation = loads((root/'creation-99901.json').read_text())
assert plan['chain'] == creation['chain'] == 99901
assert plan['creationHash'] == creation['creationHash'] == '0xa547a1f423b67e1490ead82c27415b1a6ae05713f3510a131bf7f01eb364b7e1'
assert int(plan['gasLimit']) * int(plan['maxFeePerGas']) == int(plan['cap']) == 3760862000000000
assert len(bytes.fromhex(creation['creation'][2:])) == 16720
results = loads((root/'performance-results.json').read_text())
assert results['display']['attempts'] == 8
assert len(results['local']['cases']) == 10
assert results['productionCoordinator']['count'] == 415
assert 'automation/v5/test/ContractWallet239.t.sol' in files
files['SHA256SUMS'] = ''.join(f'{sha256(data).hexdigest()}  {path}\n' for path,data in sorted(files.items())).encode()

def make():
    stream = BytesIO()
    with ZipFile(stream, 'w') as archive:
        for path, data in sorted(files.items()):
            info = ZipInfo(path, (2026,12,26,0,0,0))
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    return stream.getvalue()

out = make()
assert out == make()
with ZipFile(BytesIO(out)) as z:
    assert z.testzip() is None and sorted(z.namelist()) == sorted(files)
    for path, data in files.items():
        assert z.read(path) == data
name='PROMMX-2.3.9-Mainnet-Evidencias.zip'
digest=sha256(out).hexdigest()
Path(name).write_bytes(out)
Path(name+'.sha256').write_text(f'{digest}  {name}\n')
print('MAINNET_ARCHIVE239',len(files),len(out),digest)
