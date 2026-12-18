"""Read-only watch mode. --live uses public addresses without a wallet provider."""
import os, re, runpy, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from decimal import Decimal, getcontext
getcontext().prec=100

base=Path(__file__).resolve().parent
fixtures=runpy.run_path(str(base/'unified.browser.py'))
burn='0x000000000000000000000000000000000000dead'
vault='0x010461c14e146ac35fe42271bdc1134ee31c703a'
live='--live' in sys.argv

def check(browser,env,width,theme):
    page=browser.new_page(viewport={'width':width,'height':960},ignore_https_errors=live)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(45000 if live else 6000)
    responses=[]
    def capture(response):
        if response.url=='https://api.hyperliquid.xyz/info' and response.request.method=='POST' and response.request.post_data_json.get('user')==vault:
            responses.append(response)
    if live:page.on('response',capture)
    if not live:
        page.add_init_script(fixtures['fixture']+"""
const original=fetch
window.fetch=async(url,opts)=>{
 if(kind==='down')return {ok:false,status:429}
 const r=await original(url,opts)
 if(kind==='divergent'&&JSON.parse(opts.body).type==='clearinghouseState'){
   const data=await r.json()
   data.marginSummary.totalNtlPos='400.000000000000000001'
   return {ok:true,json:async()=>data}
 }
 return r
}
""")
    page.goto(os.getenv('PREVIEW',(base/'index.html').as_uri()),timeout=60000)
    page.get_by_role('radio',name=theme).check()
    page.click('button[data-env='+env+']')
    page.click('#balanceTab')
    assert page.is_disabled('#ubRefresh')
    def watch(address):
        page.click('#ubWatch')
        page.fill('#ubAddress','0x'+'0'*40)
        page.click('#ubLookup button[type=submit]')
        assert page.is_visible('#ubDialog')
        page.fill('#ubAddress',address)
        page.click('#ubLookup button[type=submit]')
        assert 'Public address · '+address in page.inner_text('#ubStatus')
        assert page.inner_text('#ubGateway')=='—'
    def refresh(button):
        page.click('#ub'+button)
        page.locator('#ubRefresh:enabled').wait_for()
    watch(burn)
    if live:
        refresh('GatewayState')
        print(env,page.inner_text('#ubGatewayState'),page.inner_text('#ubGateway'),page.inner_text('#ubCount'),
              page.locator('#ubDomains tr').all_text_contents(),page.locator('#ubSegments span').all_text_contents(),flush=True)
        rows=page.locator('#ubDomains tr td:nth-child(2)')
        amounts=[Decimal(x.replace(',','')) for x in rows.all_text_contents()]
        assert sum(amounts)==Decimal(page.inner_text('#ubGateway').split()[0].replace(',',''))>0
        percentages=[r.get_attribute('title') for r in rows.all() if r.get_attribute('title')]
        print(percentages,flush=True)
        assert sum(Decimal(x.split('%')[0]) for x in percentages)==100
        assert page.locator('#ubSegments span').count()>=(2 if env=='testnet' else 1)
        if env=='mainnet':
            page.click('#ubWatch')
            watch(vault)
            refresh('CoreState')
            print(env,*[page.inner_text('#ub'+k) for k in ['CoreState','CoreEquity','CoreMargin','CoreWithdrawable','Exposure','PositionCount']],flush=True)
            assert page.inner_text('#ubCoreEquity').endswith(' USD')
            data=responses[-1].json()
            margin=data['marginSummary']
            positions=[i['position'] for i in data['assetPositions'] if Decimal(i['position']['szi'])]
            gross=sum(Decimal(i['positionValue']) for i in positions)
            total=Decimal(margin['totalNtlPos'])
            print(data['time'],len(positions),'short',sum(Decimal(i['szi'])<0 for i in positions),gross,total,flush=True)
            assert len(positions)>1
            for name,amount in [('Equity',margin['accountValue']),('Margin',margin['totalMarginUsed']),('Withdrawable',data['withdrawable'])]:
                assert Decimal(page.inner_text('#ubCore'+name).split()[0].replace(',',''))==Decimal(amount)
            if gross==total:
                assert page.locator('#ubPositions tr').count()==len(positions)
                assert Decimal(page.inner_text('#ubExposure').split()[0].replace(',',''))==gross
                page.click('#ubPositionCount')
                for side in ['Long','Short']:assert side in page.inner_text('#ubPositions')
            else:
                assert page.inner_text('#ubExposure')=='—'
                assert page.locator('#ubPositions tr').count()==0
                assert 'Positions unavailable' in page.inner_text('#ubCoreState')
    else:
        assert not page.evaluate('balanceCalls.length')
        refresh('GatewayState')
        assert page.evaluate('balanceCalls.length')==1
        old=page.inner_text('#ubGatewayState')
        assert re.search(r'\d\d:\d\d:\d\d',old)
        page.evaluate("kind='divergent'")
        refresh('CoreState')
        assert page.inner_text('#ubCoreEquity')=='12,750.00 USD'
        assert page.inner_text('#ubExposure')=='—'
        assert 'Positions unavailable' in page.inner_text('#ubCoreState')
        assert page.inner_text('#ubGatewayState')==old
        page.evaluate("kind='normal'")
        refresh('Refresh')
        assert 'Complete' in page.inner_text('#ubStatus')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.evaluate("kind='down'")
        refresh('Refresh')
        assert 'Unavailable' in page.inner_text('#ubStatus')
        assert '429' in page.inner_text('#ubCoreState')
        page.evaluate("kind='late'")
        page.click('#ubGatewayState')
        page.wait_for_function('()=>!!window.release')
        page.click('#ubWatch')
        page.evaluate('release()')
        assert page.is_disabled('#ubRefresh')
        assert page.inner_text('#ubGateway')=='—'
        watch(vault)
        page.click('#homeTab')
        page.click('#balanceTab')
        assert page.is_disabled('#ubRefresh')
    assert not errors,errors
    print('PASS',env,width,theme,flush=True)
    page.close()

with sync_playwright() as p:
    opts={'executable_path':os.getenv('CHROME')}
    if live and os.getenv('HTTPS_PROXY'):opts['proxy']={'server':os.environ['HTTPS_PROXY']}
    browser=p.chromium.launch(**opts)
    check(browser,'testnet',360,'Dark')
    check(browser,'mainnet',1366,'Light')
    if not live:check(browser,'testnet',820,'System')
    browser.close()
