"""Build the public evidence archive from fixed read-only runs.

No web client, credentials, deployments, queue content, RPC arguments, response
payloads, intents or account values. Every accepted file has an explicit schema.
The exit status validates the *archive*, not the operational targets.
"""
import collections, hashlib, json, math, re, sys
from datetime import datetime
from pathlib import Path

reader = '7924e337bc8fcead1ad98fe9d9f02c215287180de8d5ea0ea78e1f741f8da18d'
run = 52431242902
inputs = Path(sys.argv[1])
out = Path('evidence')
out.mkdir(exist_ok=False)
def save(name, value):
    dest = out/name
    dest.parent.mkdir(exist_ok=True, parents=True)
    dest.write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False)+'\n')
def when(s):
    t = datetime.fromisoformat(s.replace('Z','+00:00'))
    assert t.tzinfo
    return t.timestamp()
def nth(values):
    sample = sorted(x for x in values if type(x) in (float,int) and math.isfinite(x) and x>=0)
    return sample[math.ceil(.95*len(sample))-1] if sample else None
def tally(rows,key):
    return dict(collections.Counter(str(row.get(key) or 'unspecified') for row in rows))
def fields(row,names):
    return {k:row[k] for k in names.split() if k in row and (row[k] is None or type(row[k]) in (bool,int,float))}
def label(v):
    return v if isinstance(v,str) and re.fullmatch('[A-Za-z][A-Za-z_0-9-]{0,45}',v) and not re.search(r'(?i)token|secret|password|private|^0x',v) else 'unspecified'
def fee(row):
    v=fields(row,'n start valid status ms attempts wait at until remaining belowHistorical')
    for k in ('error','category','source'):
        if row.get(k) is not None: v[k]=label(row[k])
    for k in ('gas','executor'):
        if k in row:
            assert len(row[k])==2 and all(re.fullmatch('[0-9]{1,32}',x or '') for x in row[k])
            v[k]=row[k]
    return v
def details(b):
    obj=fields(b,'buy width pause openedMs passed renewal balanceP95 balanceN verified clicks errors blocked')
    obj['reason']=label(b.get('reason'))
    obj['calls']=[m if m in ('eth_sendTransaction','eth_signTypedData_v4') else 'OTHER' for m in b.get('calls',[])]
    obj['transitions']=[label(m) for m in b.get('transitions',[])]
    obj['fees']=[fee(v) for v in b.get('fees',[])]
    for k in ('first','warm','restored'):
        obj[k]=fields(b.get(k) or {},'ms requests firstValid recovered reused')
    obj['visual']=fields(b.get('visual') or {},'visualSamples loss shrinks unsafe min max modalMin modalMax incompleteGas widthChanges')
    # No request parameters, wallet IDs, balances or response values.
    counts=collections.defaultdict(list)
    for r in b.get('samples',[]):
        key=(r.get('rpc'),label(r.get('method')),r.get('status',0),r.get('code'),bool(r.get('ok')))
        assert all(k is None or type(k) is int for k in (key[0],key[2],key[3]))
        counts[key].append(r.get('ms'))
    obj['publicRPC']=[dict(source=k[0],method=k[1],http=k[2],code=k[3],ok=k[4],n=len(v),p95=nth(v)) for k,v in counts.items()]
    return obj
def rates(rows):
    good=[v for v in rows if v.get('valid')]
    bad=[v for v in rows if not v.get('valid')]
    return dict(reads=len(rows),valid=len(good),failure=tally(bad,'error'),category=tally(bad,'category'),
                source=tally(rows,'source'),status=tally(rows,'status'),attempts=tally(rows,'attempts'),
                allP95=nth(x.get('ms') for x in rows),validP95=nth(x.get('ms') for x in good))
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
def window(src,k):
    raw=json.loads(src.read_text())
    assert raw['expected']==reader and raw['adapter']=='reject-only'
    begin,end=map(when,(raw['start'],raw['end']))
    assert begin<end
    dest='window-'+str(k)
    browsers=[details(b) for b in raw['browsers']]
    single=[fee(v) for v in raw['standalone']]
    assert [v['n'] for v in single]==list(range(1,len(single)+1)) and len(single)<=8
    assert [v['width'] for v in browsers]==[1440,390,768][:len(browsers)]
    fees=[q for v in browsers for q in v['fees']]
    ok=[q for q in fees if q.get('valid')]
    first=[v['first']['ms'] for v in browsers if v['first'].get('ms') is not None]
    warm=[v['warm']['ms'] for v in browsers if v['warm'].get('reused')]
    passed=sum(v['passed'] is True for v in browsers)
    summary={
        'attempt':k, 'startUTC':raw['start'], 'endUTC':raw['end'], 'reader':reader,
        'plannedStandalone':8, 'standalone':rates(single), 'standaloneMissing':8-len(single),
        'standaloneNonoverlap':raw.get('separate') is True, 'browserFees':rates(fees),
        'memoryHits':sum(q.get('source')=='memory' for q in ok),
        'distinctIssuances':len(set(q['at'] for q in ok)),
        'plannedBrowser':3, 'attempted':len(browsers),'complete':len(first),
        'firstValidOnFirstRead':sum(b['first'].get('firstValid')==1 for b in browsers),
        'firstRecovered':sum(b['first'].get('recovered',False) for b in browsers),
        'firstP95':nth(first),'reusedCount':len(warm),'reusedP95':nth(warm),
        'balancesP95ByViewport':{x['width']:x.get('balanceP95') for x in browsers},
        'localRejects':sum(len(x['calls']) for x in browsers),'passed':passed,
        'automaticRenewalObserved':sum(x.get('renewal') is True for x in browsers),
        'outcomes':tally(browsers,'reason'),'pageErrors':sum(x['errors'] for x in browsers),
        'visual':{k:sum(x['visual'].get(k,0) for x in browsers) for k in ('loss','shrinks','unsafe','incompleteGas','visualSamples')}
    }
    assert summary['standalone']['valid']==raw['summary']['valid'] and summary['passed']==raw['summary']['passed']
    summary['windowTargets']={
        'standalone':len(single)==8 and summary['standalone']['valid']>=.99*8 and summary['standaloneNonoverlap'],
        'fullQuote':len(first)>=.99*3,'first':len(first)==3 and nth(first)<=1000,
        'reused':len(warm)==3 and nth(warm)<=100,
        'balanceByViewport':len(browsers)==3 and all(type(x.get('balanceP95')) in (int,float) and x['balanceP95']<=500 for x in browsers),
        'bothDirections':passed==3 and all(len(x['calls'])==1 and x['verified']==1 and x.get('renewal') and not x['visual'].get('incompleteGas') for x in browsers),
        'bilateralLocal':'unmeasured','settled':'unverified'}
    save(dest+'/readings.json',{'summary':summary,'browsers':browsers,'standalone':single})
    for b in browsers:
        name=str(b['width'])+'.png'
        if (src.parent/name).is_file():screenshot(src.parent/name,dest+'/'+name)
    print('PUBLIC_CI_SUMMARY',k,'compiled')
    return summary

archives=sorted((inputs/'windows').glob('observed-*/metrics.json'))
assert archives, 'missing measured artifacts'
records=[]
for idx,p in enumerate(archives,1):
    assert p.parent.name=='observed-'+str(run)+'-'+str(idx), 'missing or out-of-order observation'
    records.append(window(p,idx))
assert all(when(a['endUTC'])<when(b['startUTC']) for a,b in zip(records,records[1:]))
span=when(records[-1]['startUTC'])-when(records[0]['startUTC'])
save('windows.json',{'phase':'2.3.12A','status':'OPEN','run':run,'windows':records,
  'startToStartSeconds':span, 'timeAndCount':len(records)>=3 and span>=86400,
  'eligibility':'Independent per-window targets. No approval or financial settlement is inferred.'})
lines=['# PROMMX 2.3.12A • Janelas do Preview publicado', '',
       'Fase aberta. Este pacote agrupa somente material já publicado pelo GitHub Actions neste repositório. O sucesso do empacotamento verifica os arquivos. A aceitação operacional permanece pendente.',
       '', '[Janelas originais](https://github.com/julenosinger/BalancaProtocol/actions/runs/52431242902) · [Baseline anterior](https://github.com/julenosinger/BalancaProtocol/tree/4b74280e49f7265ab22e2c0eaef79cc4ff24bfe6/reports/prommx-2312a/expiration)',
       '', '[Sondagem por método](https://github.com/julenosinger/BalancaProtocol/actions/runs/52429782466) · [Validação pareada](https://github.com/julenosinger/BalancaProtocol/actions/runs/52429145388)',
       '', '[Regressão](https://github.com/julenosinger/BalancaProtocol/actions/runs/52433768057) · [Histórico](https://github.com/julenosinger/BalancaProtocol/actions/runs/52433767973) · [Candidato isolado](https://github.com/julenosinger/BalancaProtocol/actions/runs/52433768021) · [Capacidade isolada](https://github.com/julenosinger/BalancaProtocol/actions/runs/52433768013)',
       '', 'O arquivo [checks-1](https://github.com/julenosinger/BalancaProtocol/actions/runs/52434998172) registra uma falha do instrumento de medição. Status 0 indica ausência de medição. O arquivo [checks-2](https://github.com/julenosinger/BalancaProtocol/actions/runs/52435329034) registra a verificação posterior, incluindo respostas 409. Ambas as execuções foram reprovadas.',
       '', 'As capturas do diretório candidate vêm de testes isolados. As pastas window-N contêm capturas mascaradas da página publicada. Os dados de cada janela são independentes. Os RPCs 0, 1 e 2 do navegador correspondem a PublicNode, Kinetiq e dRPC.',
       '',
       'As colunas de tempo usam milissegundos e o método do posto mais próximo. A contagem de aprovações refere-se aos cenários do navegador com carteira de recusa.', '',
       '| Tentativa | Início UTC | Avulsas válidas | Tarifas no navegador | Cotações completas | Recuperações iniciais | Cenários aprovados | p95 inicial | p95 reutilizado |',
       '|---|---|---|---|---|---|---|---|---|']
for v in records:
    standalone=v['standalone']
    fees=v['browserFees']
    lines.append(f"| {v['attempt']} | {v['startUTC']} | {standalone['valid']}/8 | {fees['valid']}/{fees['reads']} | {v['complete']}/3 | {v['firstRecovered']} | {v['passed']}/3 | {v['firstP95']} | {v['reusedP95']} |")
lines += ['',f'Intervalo entre inícios de janelas de {span/3600:.3f} horas.',
          'A primeira janela reprovou o critério operacional. As falhas permanecem nos denominadores. Os tempos de espera na carteira e os resultados de liquidações reais não podem ser deduzidos dessas recusas.',
          'Os detalhes por requisição, as tentativas internas, as categorias de falha e os tempos de saldo estão nos arquivos readings.json de cada janela.']
(out/'JANELAS.md').write_text('\n'.join(lines)+'\n')
# Read only previously published, numeric CI results. No Cloudflare or
# other external inputs, collection, screenshots, services, access or raw logs.
for attempt in (1,2):
    files=list((inputs/('checks'+str(attempt))).rglob('report.json'))
    assert len(files)==1
    public=json.loads(files[0].read_text())
    nav=[fields(x,'width errors writes mainOnTest checks ok failedAfter') for x in public['nav']]
    checks=[fields(x,'second status valid closed ms') for x in public['candles']]
    historical=[fields(x,'staticOK offer status failed ms deferred') for x in public['protected']]
    assert len(historical)==7
    save('checks-'+str(attempt)+'.json',{'verified':public.get('verified') is True,
         'navigation':nav, 'candles':checks, 'legacyPaths':public.get('legacyPaths') is True,
         'order':['2.3.9','2.3.10','2.3.11','2.3.11A','2.3.11B','2.3.11C','2.3.12'],
         'protected':historical})
for width in (1440,768,390):
    for suffix in ('mainnet-offline','testnet-light-offline'):
        name=f'{width}-{suffix}.png'
        files=list((inputs/'local').rglob(name))
        assert len(files)==1
        screenshot(files[0],'candidate/'+name)
files=sorted(p for p in out.rglob('*') if p.is_file())
for p in files:
    if p.suffix!='.png':
        assert p.suffix in ('.md','.json')
        assert not re.search(r'(?i)(BEGIN [A-Z ]*PRIVATE KEY|Authorization:\s*Bearer|gh[pousr]_[A-Za-z0-9]{20,}|[?&]token=|"(?:packet|signature|secret|privateKey)"\s*:)',p.read_text())
(out/'SHA256SUMS').write_text(''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.relative_to(out).as_posix()+'\n' for p in files))
print('OPEN',len(records),'observed windows',span,'seconds between starts')
