"""Compare complete Phase 2.3 fixture renders. The Risk body is the only expected change here.
Open forms, quotes, System mode and the deployment tool have separate checks in ux231.cjs.
"""
from pathlib import Path
from PIL import Image, ImageChops
from hashlib import sha256
import json
import sys

before, after, output = map(Path, sys.argv[1:4])
old, new = [json.loads((root / 'geometry.json').read_text()) for root in (before, after)]
assert len(old) == 128 and set(old) == set(new)
report = []
for name in sorted(old):
    a, b = [Image.open(root / (name + '.png')).convert('RGB') for root in (before, after)]
    different = a.size != b.size or bool(ImageChops.difference(a, b).getbbox())
    geometry = old[name] != new[name]
    checks = []
    if name.endswith('-risk'):
        left, right = [state[name]['components'] for state in (old, new)]
        ids = {row[0] for row in right}
        height = round(left[0][3] + left[0][5])
        header = (0, 0, a.width, height)
        checks = [
            left[0][1] == 'HEADER' and left[:next(i for i,c in enumerate(left) if c[0]=='monitor')]
            == right[:next(i for i,c in enumerate(right) if c[0]=='monitor')],
            not ImageChops.difference(a.crop(header), b.crop(header)).getbbox(),
            {'riskStats','priceShock','hedgeScenario','scenarioOutput','readPosition','confirmPosition'} <= ids,
            not ids.intersection({'deskAmount','deskStrategyPlot','deskDecision','deskSwapPreview'}),
            new[name]['width'] <= int(name.split('x')[0]),
        ]
    report.append(dict(name=name, pixelsChanged=different, geometryChanged=geometry,
        before=sha256(a.tobytes()).hexdigest(), after=sha256(b.tobytes()).hexdigest(),
        passed=all(checks) if checks else not different and not geometry, checks=checks))
changed = [r['name'] for r in report if r['pixelsChanged'] or r['geometryChanged']]
unexpected = [r['name'] for r in report if not r['passed']]
summary = dict(images=len(old), identical=len(old)-len(changed), changed=changed, unexpected=unexpected)
print(json.dumps(summary))
output.write_text(json.dumps(dict(summary=summary, cases=report), indent=2)+'\n')
assert not unexpected
