"""Read-only public diagnostic. Simulated wallet returns account and chain only, dismiss all reviews."""
import json, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

file = Path(os.environ['BALANCA_MANIFEST']).resolve()
url = os.getenv('PREVIEW', Path(__file__).with_name('index.html').resolve().as_uri())
live = os.getenv('LIVE_READ') == '1'
assert live and url.startswith('https://'), 'Opt in with LIVE_READ=1 and PREVIEW=https://...'
rpc = 'testnet-rpc.elysium.kinetiq.xyz'
allowed = {'eth_chainId','eth_getBlockByNumber','eth_getCode','eth_getLogs',
           'eth_estimateGas','eth_getTransactionCount','eth_call','eth_getTransactionByHash','eth_getTransactionReceipt'}
violations, requests, faults = [], [], []
def network(route):
    req = route.request
    host = urlparse(req.url).hostname
    if req.method != 'POST':
        return route.continue_()
    body = req.post_data_json
    if host in (rpc,'rpc.hyperliquid-testnet.xyz'):
        rows = body if isinstance(body,list) else [body]
        if not all(x.get('method') in allowed for x in rows):
            violations.append(req.url)
            return route.abort()
        if isinstance(body,list):
            requests.append(rows)

    elif host in ('api.hyperliquid-testnet.xyz','api.hyperliquid.xyz') and urlparse(req.url).path == '/info':
        if body.get('type') not in {'metaAndAssetCtxs','l2Book','clearinghouseState','userFills','userFunding','historicalOrders','openOrders'}:
            violations.append(req.url)
            return route.abort()
    else:
        violations.append(req.url)
        return route.abort()
    route.continue_()

with sync_playwright() as p:
    opts={'executable_path':os.getenv('CHROME')}
    if os.getenv('HTTPS_PROXY') and (live or url.startswith('https:')):
        opts['proxy']={'server':os.environ['HTTPS_PROXY']}
    browser=p.chromium.launch(**opts)
    page=browser.new_page(ignore_https_errors=os.getenv('LAB_IGNORE_TLS')=='1')
    page.set_default_timeout(100000)
    page.on('pageerror',lambda e:faults.append(str(e)))
    page.route('**/*',network)
    def enter():
        page.click('#monitorBtn')
        page.select_option('#netSelect','testnet')
        page.click('#protocolSettings')
        if not page.evaluate('document.querySelector("#forgePanel").open'):
            page.click('#forgePanel summary')
    import time
    start=time.monotonic()
    def response(r):
        if r.request.method=='POST':
            q=r.request.post_data_json
            print(round(time.monotonic()-start,2),r.status,round(r.request.timing['responseStart']),urlparse(r.url).hostname,[x.get('method',x.get('type')) for x in (q if isinstance(q,list) else [q])])
    page.on('response',response)
    page.on('requestfailed',lambda r: print('FAIL',r.url,r.failure))
    page.on('dialog',lambda d:(violations.append(d.message),d.dismiss()))
    page.goto(url)
    enter()
    start=time.monotonic()
    page.set_input_files('#forgeManifest',file)
    page.evaluate("()=>{for(let i=0;i<4;i++)document.querySelector('#forgeVerify').click()}")
    page.wait_for_function("()=>/^(Verified at|Not verified)/.test(document.querySelector('#forgeStatus').textContent)")
    status=page.inner_text('#forgeStatus')
    print(status,round(time.monotonic()-start,2))
    if live:
        assert status.startswith('Verified at')
        summary=json.loads(page.text_content('#forgeView'))
        print('SNAPSHOT',summary['block'],summary['paused'],summary['mandate'],summary['limits'])
        assert summary['paused'] and summary['mandate']['maxAge']=='300'
        assert summary['address']==summary['mandate']['vault']
        assert summary['mandate']['address']==summary['rolesAndLimits']['hedgeMandate']
        assert page.text_content('#pairHeading')=='WHYPE / USDC'
        assert page.text_content('#marketState')=='Paused'
        assert sum(x['method']=='eth_getTransactionReceipt' for batch in requests for x in batch)==2
    page.click('#closeSettings')
    page.click('#riskTab')
    page.click('#positionPanel summary')
    page.evaluate("""window.ethereum={request:async({method})=>{if(method==='eth_accounts')return ['0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12'];if(method==='eth_chainId')return '0x185d9';throw Error('forbidden')}}""")
    for mode in ['readPosition','witnessPosition']:
        print(mode);start=time.monotonic()
        if mode=='readPosition':
            page.evaluate("mode=>document.getElementById(mode).onclick()",mode)
        else:
            page.evaluate("()=>{window.done=false;witnessPosition.onclick().finally(()=>window.done=true)}")
            page.locator("#txConfirm:visible, #txCancel:visible").first.wait_for()
            print('MODAL',page.inner_text('#txReview'))
            assert 'attestPosition' in page.inner_text('#txReview') and page.is_enabled('#txConfirm')
            if os.getenv('SHOTS'):
                for theme in ['dark','light']:
                    page.evaluate("light=>document.body.classList.toggle('light',light)",theme=='light')
                    page.locator('#txReview').screenshot(path=os.environ['SHOTS']+'/'+theme+'.png')
            page.click('#txCancel')
            page.wait_for_function("()=>window.done")
        print('END',round(time.monotonic()-start,2),page.text_content('#protocolAction')[:180],page.text_content('#orderView')[:960])
        if mode=='readPosition':
            assert json.loads(page.text_content('#orderView'))['sourcesAgree'] is True
        else:
            assert 'Cancelled before signing' in page.text_content('#protocolAction')
    page.evaluate("window.dispatchEvent(new Event('balanca-wallet-change'))")
    print('SWITCH',page.text_content('#protocolSource'),page.text_content('#forgeStatus'),page.text_content('#protocolMetrics')[:80])
    assert not violations and not faults,(violations,faults)
    assert 'Historical snapshot' in page.text_content('#protocolSource')
    browser.close()
