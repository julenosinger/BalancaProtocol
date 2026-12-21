"""Read-only Chromium checks against the integrated preview, using a public watch address.
No injected wallet, service interception, artificial clock, test prices or secret-bearing URLs.
"""
import json, os, pathlib, re, sys, time
from playwright.sync_api import sync_playwright, expect

url = 'https://balanca-automation-preview.julenosinger.workers.dev'
out = pathlib.Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
account = '0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73'
rotated = '0x0295987e535f876fe420ae9babcbdecc314c627bf761d018a575ad4460b61356'
errors, reads, results = [], [], []
opts = {'executable_path': os.environ.get('CHROME')}
if os.getenv('HTTPS_PROXY'):
    opts['proxy'] = {'server': os.environ['HTTPS_PROXY']}


def response(r):
    if r.url.startswith(url+'/api/live'):
        reads.append([r.url.split('=')[-1], r.status])
    if r.url == url+'/api/wallet':
        print('Wallet read', r.request.post_data_json['source'], r.status, flush=True)


def capture(name, target=None):
    if target:
        tab(target).evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
    else:
        p.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    p.wait_for_timeout(230)
    p.screenshot(path=out/(name+'.png'))
    overflow = p.evaluate("document.documentElement.scrollWidth - innerWidth")
    results.append([name, overflow])
    print(name, 'horizontal overflow', overflow, flush=True)


def balances(key):
    click('balanceTab')
    expect(tab('ubElysium')).to_have_text('—')
    tab('includeArc').evaluate('e=>{e.checked=true}')
    tab('ubWatch').click()
    tab('ubAddress').fill(account)
    p.locator('#ubLookup [type="submit"]').click()
    ids = ['ubGateway','ubHyper','ubCoreEquity','ubElysium','ubWrap','arcAmount']
    until = time.monotonic() + 66
    while time.monotonic() < until:
        shown = p.evaluate("ids=>ids.map(k=>document.getElementById(k).textContent.trim())", ids)
        if all(v and v!='—' and re.search('[0-9]', v) for v in shown):
            break
        p.wait_for_timeout(250)
    else:
        print('Account sources', p.evaluate("['ubGatewayState','ubHyperState','ubCoreState','ubElysiumState','arcInfo'].map(k=>document.getElementById(k).textContent)"))
        raise AssertionError('Missing '+str([k for k,v in zip(ids,shown) if not re.search('[0-9]',v)]))
    print('Account', key, 'all six fields present', flush=True)
    capture(key+'-balance', 'unifiedBalance')
    tab('ubWatch').click()
    expect(tab('ubGateway')).to_have_text('—')
    expect(tab('ubWrap')).to_have_text('—')


with sync_playwright() as pw:
    br = pw.chromium.launch(**opts)
    p = br.new_page(viewport={'width':1440, 'height':900},
                    ignore_https_errors=os.getenv('PROXY_TEST_TLS')=='1')
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('response', response)
    tab = lambda id: p.locator('#'+id)
    click = lambda id: tab(id).evaluate('e=>e.click()')
    p.goto(url+'/', wait_until='domcontentloaded', timeout=90000)
    expect(tab('deskPool')).to_have_text('$0.00', timeout=55000)
    expect(tab('deskExposure')).to_have_text('0 HYPE', timeout=45000)
    expect(tab('marketState')).to_have_text('Paused')
    expect(tab('deskRatio')).to_have_text('N/A')
    print(tab('protocolSource').text_content(), tab('deskCosts').inner_text(), flush=True)
    for theme in ('Dark','Light','System'):
        p.locator('input[name="theme"][value="'+theme+'"]').evaluate('e=>e.click()')
        capture('overview-'+theme)
    for w,h in [(1920,1080),(768,1024),(390,844),(1440,900)]:
        p.set_viewport_size({'width':w,'height':h})
        capture('overview-'+str(w))
    for t in ['1h','6h','24h']:
        tab('deskPeriods').get_by_text(t, exact=True).click()
        expect(tab('deskStrategyPlot')).to_have_attribute('aria-label', re.compile(t+' · UTC'))
    expect(tab('deskDepth')).to_contain_text('HYPE', timeout=40000)
    tab('deskAmount').fill('0.01')
    expect(tab('liveQuoteStatus')).to_contain_text('Indicative', timeout=40000)
    expect(tab('deskReceive')).not_to_have_text('—')
    capture('swap')
    click('eventsTab')
    rot = p.locator('#protocolHistory a[href$="'+rotated+'"]')
    assert rot.count()>0
    expect(rot.first).to_be_visible()
    capture('activity', 'activityFeed')
    for name, label in [('readTab','WHYPE reserve'),('tradeTab','Oracle price'),('riskTab','Minimum margin')]:
        click(name)
        expect(tab('protocolMetrics')).to_be_visible()
        expect(tab('protocolMetrics')).to_contain_text(label)
        capture(name,'marketSummary')
    balances('testnet')
    tab('netSelect').select_option('mainnet')
    expect(tab('marketState')).to_have_text('Market data only', timeout=50000)
    expect(tab('deskDepth')).to_contain_text('HYPE', timeout=40000)
    expect(tab('deskPool')).to_have_text('—')
    assert not rot.count()
    capture('mainnet')
    click('tradeTab')
    expect(tab('protocolMetrics')).to_contain_text('Mark price')
    capture('mainnet-trading', 'marketSummary')
    balances('mainnet')
    tab('netSelect').select_option('testnet')
    expect(tab('deskPool')).to_have_text('$0.00', timeout=50000)
    assert len([r for r in reads if r==['testnet',200]])>1
    print('reads',reads,'errors',errors, flush=True)
    assert not errors and all(overflow<=0 for _,overflow in results)
    (out/'result.json').write_text(json.dumps(dict(screens=results, reads=reads, errors=errors)))
    br.close()
