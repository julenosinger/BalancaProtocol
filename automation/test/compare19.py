"""Compare two outputs of visual.py, retaining every changed pixel and geometry difference.
Only the three states actually captured on readTab are expected to change against 1.8.
For a deterministic repeat of 1.9 use visual.py <new> <first> without exceptions.
"""
from pathlib import Path
from PIL import Image, ImageChops
from hashlib import sha256
import json
import sys

before, after = map(Path, sys.argv[1:3])
read = lambda root: json.loads((root/'geometry.json').read_text())
old, new = read(before), read(after)
assert len(old) == 128 and set(old) == set(new)
report = []
for key in sorted(old):
    a, b = (Image.open(root/(key+'.png')).convert('RGB') for root in (before, after))
    pixel_delta = a.size != b.size or bool(ImageChops.difference(a,b).getbbox())
    geometry_delta = old[key] != new[key]
    scope = key.endswith(('-read','-loading','-provider-error'))
    if scope:
        assert any(row[0]=='lpAdd' for row in new[key]['components']), key
        assert new[key]['width'] <= int(key.split('x')[0]), key
    report.append(dict(name=key, liquidity=scope, pixelsChanged=pixel_delta,
        geometryChanged=geometry_delta, before=sha256(a.tobytes()).hexdigest(),
        after=sha256(b.tobytes()).hexdigest()))
changed = [r for r in report if r['pixelsChanged'] or r['geometryChanged']]
unexpected = [r['name'] for r in changed if not r['liquidity']]
print(json.dumps(dict(images=len(old), identical=len(old)-len(changed), differences=len(changed),
    liquidity=sum(r['liquidity'] for r in report), unexpected=unexpected)))
if len(sys.argv)>3:
    Path(sys.argv[3]).write_text(json.dumps(report, indent=2)+'\n')
assert not unexpected
