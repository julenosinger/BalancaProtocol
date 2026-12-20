"""Owner-supplied export. Local failure injection by default. LIVE_READ=1 opts into public reads only."""
import json, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

file = Path(os.environ['BALANCA_MANIFEST']).resolve()
url = os.getenv('PREVIEW', Path(__file__).with_name('index.html').resolve().as_uri())
live = os.getenv('LIVE_READ') == '1'
rpc = 'testnet-rpc.elysium.kinetiq.xyz'
allowed = {'eth_chainId','eth_getBlockByNumber','eth_getCode','eth_getLogs',
           'eth_call','eth_getTransactionByHash','eth_getTransactionReceipt'}
violations, requests, faults = [], [], []
def network(route):
    req = route.request
    host = urlparse(req.url).hostname
    if req.method != 'POST':
        return route.continue_()
    body = req.post_data_json
    if host == rpc:
        rows = body if isinstance(body,list) else [body]
        if not all(x.get('method') in allowed for x in rows):
            violations.append(req.url)
            return route.abort()
        if isinstance(body,list):
            requests.append(rows)
        if not live:
            return route.fulfill(status=429,headers={'Access-Control-Allow-Origin':'*',
                'Access-Control-Expose-Headers':'Retry-After','Retry-After':'10'},body='busy')
    elif host in ('api.hyperliquid-testnet.xyz','api.hyperliquid.xyz') and urlparse(req.url).path == '/info':
        if not live:
            return route.abort()
    elif not live and host=='rpc.elysium.kinetiq.xyz':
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
    page.add_init_script("""const transport=window.fetch; window.samples=[];
      window.fetch=async(...args)=>{
        const r=await transport(...args);
        if(String(args[0]).includes('testnet-rpc.')&&r.ok)
          window.samples.push([JSON.parse(args[1].body),await r.clone().json()]);
        return r
      }""")
    def enter():
        page.click('#monitorBtn')
        page.select_option('#netSelect','testnet')
        page.click('#protocolSettings')
        if not page.evaluate('document.querySelector("#forgePanel").open'):
            page.click('#forgePanel summary')
    page.goto(url)
    enter()
    page.set_input_files('#forgeManifest',file)
    page.evaluate("()=>{for(let i=0;i<4;i++)document.querySelector('#forgeVerify').click()}")
    page.wait_for_function("()=>/^(Verified at|Not verified)/.test(document.querySelector('#forgeStatus').textContent)")
    status=page.inner_text('#forgeStatus')
    print(status)
    if live:
        assert status.startswith('Verified at')
        summary=json.loads(page.text_content('#forgeView'))
        assert summary['paused'] and summary['mandate']['maxAge']=='300'
        assert summary['address']==summary['mandate']['vault']
        assert summary['mandate']['address']==summary['rolesAndLimits']['hedgeMandate']
        assert page.text_content('#pairHeading')=='WHYPE / USDC'
        assert page.text_content('#marketState')=='Paused'
        assert sum(x['method']=='eth_getTransactionReceipt' for batch in requests for x in batch)==2
        print('LIVE',summary)
        if os.getenv('RPC_CAPTURE'):
            Path(os.environ['RPC_CAPTURE']).write_text(json.dumps(page.evaluate('window.samples')))
    else:
        assert 'temporarily unavailable' in status and len(requests)<=1
        page.reload()
        enter()
        assert 'restored' in page.inner_text('#forgeStatus')
        page.evaluate("""()=>{document.querySelector('#forgeVerify').click();
          window.dispatchEvent(new Event('balanca-wallet-change'))}""")
        assert 'Wallet changed' in page.inner_text('#forgeStatus')
        page.evaluate("""()=>{document.querySelector('#forgeVerify').click();
          const s=document.querySelector('#netSelect');s.value='mainnet';s.dispatchEvent(new Event('change'))}""")
        page.wait_for_timeout(300)
        assert not page.text_content('#forgeView')
        assert 'restored' not in page.text_content('#forgeStatus')
        page.select_option('#netSelect','testnet')
        assert 'restored' in page.text_content('#forgeStatus')
        print('PASS synthetic 429, repeat clicks, reload, wallet cancellation and isolated network restore')
    assert not violations and not faults,(violations,faults)
    browser.close()
