"""Only public, read-only CI artifacts. Never include raw logs, profiles, or private service metadata."""
import hashlib,json,re,sys,shutil
from pathlib import Path
inputs=Path(sys.argv[1])
out=inputs.parent/'public-2312a-swap'
out.mkdir(exist_ok=False)
def save(name, value):
    dest = out/name
    dest.parent.mkdir(exist_ok=True, parents=True)
    dest.write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False)+'\n')

def screenshot(src, dest):
    assert src.is_file() and not src.is_symlink()
    # Decode and re-encode to remove PNG text, location or other extra chunks.
    from PIL import Image
    with Image.open(src) as image:
        assert image.format=='PNG' and image.width in (390,768,1440) and image.height<5000
        fresh=Image.new('RGB',image.size)
        fresh.paste(image.convert('RGB'))
        (out/dest).parent.mkdir(exist_ok=True,parents=True)
        fresh.save(out/dest)

def one(folder,name):
    files=list((inputs/folder).rglob(name))
    assert len(files)==1 and files[0].is_file() and not files[0].is_symlink()
    return files[0]
def fields(o,names):
    return {key:o[key] for key in names.split() if key in o}
base=Path('reports/prommx-2312a/swap-recovery')
shutil.copyfile(base/'STATUS.md',out/'STATUS.md')
shutil.copyfile(base/'public-runs.json',out/'public-runs.json')
m=json.loads(one('mixed','metrics.json').read_text())
assert m['mode']=='candidate-reader/live-apis/reject-only' and m['adapter']=='reject-only'
assert m['expected']=='f7d3ae0496e579668e96370f8cefed9d50e05d19433c95fa0fb4623104247d11'
assert len(m['browsers'])==1 and not m['standalone']
r=m['browsers'][0]
assert r['width']==390 and r['amount']=='0.09' and r['buy'] and r['pause']==16000
assert r['reason']=='REJECTED_LOCALLY' and r['calls']==['eth_signTypedData_v4']
b=fields(r,'width buy amount pause calls verified clicks passed errors blocked reason balanceP95 balanceN openedMs reads observerDelay transitions')
for key in ['first','warm','restored']:
    b[key]=fields(r[key],'ms requests firstValid recovered reused')
b['visual']=fields(r['visual'],'visualSamples loss shrinks unsafe min max modalMin modalMax')
b['fees']=[fields(x,'n start valid error category status ms source attempts wait remaining') for x in r['fees']]
b['rpc']=[fields(x,'rpc method start ms ok status') for x in r['samples']]
assert len(b['fees'])==8 and sum(x['valid'] for x in b['fees'])==3
save('mixed/390.json',{**fields(m,'start end expected adapter mode'),'browser':b,'settled':False})
screenshot(one('mixed','390.png'),'mixed/390-before-connect.png')
for width in (1440,768,390):
    for suffix in ('mainnet-offline','testnet-light-offline'):
        name=f'{width}-{suffix}.png'
        screenshot(one('local',name),'isolated/'+name)
audit=json.loads(one('history','report.json').read_text())
assert audit['reader']=='7924e337bc8fcead1ad98fe9d9f02c215287180de8d5ea0ea78e1f741f8da18d'
legacy=[fields(x,'id status offer staticOK ms hash') for x in audit['protected']]
assert len(legacy)==7 and sum(x['offer'] for x in legacy)==6
save('installed/before.json',{**fields(audit,'start end verified reader'),'protected':legacy,
     'candles':[fields(x,'second status valid closed ms') for x in audit['candles']],
     'navigation':[fields(x,'width ok') for x in audit['nav']]})
# Preserve every attempt in the separately pinned, unmodified published baseline.
live=json.loads(one('live','metrics.json').read_text())
assert live['mode']=='published/reject-only' and live['adapter']=='reject-only' and live['expected']==audit['reader']
published=fields(live,'start end mode adapter expected failure')
published['browsers']=[]
for item in live['browsers']:
    assert item['width']==390 and item['buy'] and item['amount']=='0.09' and item['pause']==16000
    assert set(item.get('calls',[]))<={'eth_sendTransaction','eth_signTypedData_v4','OTHER'}
    b=fields(item,'width buy amount pause calls verified clicks passed errors blocked reason balanceP95 balanceN openedMs reads observerDelay transitions safetyStop')
    for key in ('first','warm','restored'):
        b[key]=fields(item.get(key) or {},'ms requests firstValid recovered reused')
    b['fees']=[fields(x,'n start valid error category status ms source attempts wait remaining') for x in item['fees']]
    b['rpc']=[fields(x,'rpc method start ms ok status') for x in item['samples']]
    b['visual']=fields(item.get('visual') or {},'visualSamples loss shrinks unsafe min max modalMin modalMax')
    published['browsers'].append(b)
save('installed/390.json',published)
for shot in (inputs/'live').rglob('390.png'):
    screenshot(shot,'installed/390-before-connect.png')
# Post-installation records. This is a separate cohort, without substituted JavaScript.
s=json.loads(one('smoke','metrics.json').read_text())
assert s['mode']=='installed-smoke/reject-only' and s['adapter']=='reject-only'
assert s['expected']=='f7d3ae0496e579668e96370f8cefed9d50e05d19433c95fa0fb4623104247d11'
after=fields(s,'start end mode adapter expected failure planned')
after['browsers']=[]
for item in s['browsers']:
    assert item['width'] in [1440,390] and item['pause']==16000
    assert item['amount']==('0.09' if item['buy'] else '0.001')
    assert set(item.get('calls',[]))<={'eth_sendTransaction','eth_signTypedData_v4','OTHER'}
    b=fields(item,'width buy amount pause calls verified clicks passed errors blocked reason balanceP95 balanceN openedMs reads observerDelay transitions safetyStop renewal')
    for key in ('first','warm','restored'):
        b[key]=fields(item.get(key) or {},'ms requests firstValid recovered reused')
    b['fees']=[fields(x,'n start valid error category status ms source attempts wait remaining') for x in item['fees']]
    b['rpc']=[fields(x,'rpc method start ms ok status') for x in item['samples']]
    b['visual']=fields(item.get('visual') or {},'visualSamples loss shrinks unsafe min max modalMin modalMax')
    after['browsers'].append(b)
    name=str(b['width'])+('-buy' if b['buy'] else '-sell')+'.png'
    for screen in (inputs/'smoke').rglob(name):
        screenshot(screen,'after-ui/without-connection/'+name)
save('after-ui/smoke.json',after)
from math import ceil
def summary(rows,valid):
    ok=[row for row in rows if valid(row)]
    ms=sorted(row['ms'] for row in ok if type(row.get('ms')) in [int,float])
    return dict(total=len(rows),valid=len(ok),failed=len(rows)-len(ok),validTimes=len(ms),
                successP95=ms[ceil(.95*len(ms))-1] if ms else None)
rpc={}
for case in after['browsers']:
    for entry in case['rpc']:
        assert entry['method'].startswith('eth_') or entry['method'] in ('balanceOf','nonces')
        key=str(entry['rpc'])+'/'+entry['method']
        rpc.setdefault(key,[]).append(entry)
fees=[f for b in after['browsers'] for f in b['fees']]
assert len(after['browsers'])==4 and len(fees)==34
save('after-ui/attempts.json',{
    'providerIndex':['PublicNode','Kinetiq','dRPC'],
    'rpcByProviderMethod':{k:summary(rows,lambda x:x.get('ok')) for k,rows in rpc.items()},
    'firstFeeByScenario':summary([f for f in fees if f['n']==1],lambda f:f['valid']),
    'laterFees':summary([f for f in fees if f['n']>1],lambda f:f['valid']),
    'feeBySource':{source:summary([f for f in fees if f['source']==source],lambda f:f['valid']) for source in ('upstream','memory')},
    'settled':False})
print('PACKAGE_RPC',json.dumps({k:summary(rows,lambda x:x.get('ok')) for k,rows in rpc.items()}))

h=json.loads(one('protected','report.json').read_text())
assert h['reader']==s['expected']
save('after-ui/protected.json',{**fields(h,'start end verified reader actualReader legacyPaths navigationFailed failure'),
 'protected':[fields(o,'id status offer staticOK ms hash failure failed deferred') for o in h['protected']],
 'candles':[fields(o,'second status valid closed ms error') for o in h['candles']],
 'nav':[fields(o,'width ok checks errors mainOnTest writes failure') for o in h['nav']]})
probes=json.loads(one('weight','pressure.json').read_text())
assert len(probes)==6
save('isolated/pressure.json',[fields(o,'network scenario attempted deniedCandles firstDenied wait criticalWait') for o in probes])
shutil.copyfile(base/'INSTALLATION.md',out/'INSTALLATION.md')
shutil.copyfile(base/'post-runs.json',out/'post-runs.json')
files=sorted(p for p in out.rglob('*') if p.is_file())
for p in files:
    if p.suffix!='.png':
        assert p.suffix in ('.md','.json')
        assert not re.search(r'(?i)(BEGIN [A-Z ]*PRIVATE KEY|Authorization:\s*Bearer|gh[pousr]_[A-Za-z0-9]{20,}|[?&]token=|"(?:packet|signature|secret|privateKey)"\s*:)',p.read_text())
(out/'SHA256SUMS').write_text(''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.relative_to(out).as_posix()+'\n' for p in files))

print('PACKAGE_ONLY',len(files),'RELEASE_OPEN')
