"""Compare the two *unmodified* 128-frame captures. No baseline writes."""
import json
import sys
from pathlib import Path
from PIL import Image, ImageChops

old, new, control = map(Path, sys.argv[1:])
before, after = [json.loads((d / 'geometry.json').read_text()) for d in (old, new)]
projection = json.loads((control/'geometry.json').read_text())
assert projection.keys() == before.keys()
assert before.keys() == after.keys() and len(before) == 128
allowed = {f'{viewport}-{theme}-{scene}'
           for viewport in ['1920x1080','1440x900','768x1024','390x844']
           for theme in ['Dark','Light'] for scene in ['events','review-dialog']}
diffs, errors = set(), []
def item(geo, key):
    return next((x for x in geo['components'] if x[0] == key), None)
def compare(a, b, box=None):
    if box:
        a, b = a.crop(box), b.crop(box)
    return a.size == b.size and ImageChops.difference(a,b).getbbox() is None
def check(ok, error):
    if not ok:
        errors.append((scene, error))

for scene, baseline in before.items():
    current = after[scene]
    a,b = [Image.open(d / (scene+'.png')).convert('RGB') for d in (old,new)]
    if baseline != current or not compare(a,b):
        diffs.add(scene)
    if scene not in allowed:
        check(scene not in diffs, 'unexpected pixel or geometry change')
        continue
    # Only the Activity route and the backdrop of its review dialog may change.
    for key in ('deskStrategyPlot','deskSwapPreview','marketSummary','deskOperations'):
        check(not item(current,key), 'leaked '+key)
    check(bool(item(current,'activityFeed')), 'activity missing')
    check(bool(item(baseline,'deskSwapPreview')) and bool(item(baseline,'marketSummary')), 'wrong historical input')
    check(current['width'] == baseline['width'] == a.width == b.width, 'width')
    for key in ('deskNav','eventsTab','homeTab','accountMenu','protocolSettings'):
        check(item(baseline,key) == item(current,key), 'navigation '+key)
    # Do not compare the colors of a translucent backdrop over two different pages.
    # Check every candidate pixel against an independently projected Activity route.
    a = Image.open(control / (scene+'.png')).convert('RGB')
    if not compare(a,b):
        delta = ImageChops.difference(a,b).getbbox() if a.size==b.size else (a.size,b.size)
        print('delta',scene,delta, [x[0] for x in current['components'] if x not in projection[scene]['components']][:20])
    check(compare(a,b), 'projected Activity pixels')
    check(current == projection[scene], 'projected Activity geometry')
    nav = item(current,'deskNav')
    check(nav is not None, 'navigation missing')
    if nav:
        check(compare(a,b,(0,0,b.width,int(nav[3]+nav[5]))), 'navigation pixels')
    if scene.endswith('-review-dialog'):
        dialog = item(current,'txReview')
        check(bool(dialog) and dialog == item(baseline,'txReview'), 'dialog geometry')
        if dialog:
            # Exclude translucent rounded corners. Compare both solid bands
            # including every label, field and button inside the dialog.
            x,y,w,h=dialog[2:6]
            for dx,dy in ((16,2),(2,16)):
                box = (round(x+dx),round(y+dy),round(x+w-dx),round(y+h-dy))
                check(compare(a,b,box), 'dialog pixels '+str(box))
    else:
        check(b.height <= a.height, 'unexpected Activity growth')
    print('activity comparison',scene,a.size,b.size,'dialog' if item(current,'txReview') else 'page')
print('Images',len(after),'differences',len(diffs),sorted(diffs))
print('Unapproved changes',errors)
assert diffs == allowed and not errors
