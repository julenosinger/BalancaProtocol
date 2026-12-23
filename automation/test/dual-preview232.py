"""Public read-only UX after the owner's deposits. No wallet or RPC interception."""
import os, json, sys, pathlib
from playwright.sync_api import sync_playwright, expect

root = 'https://balanca-automation-preview.julenosinger.workers.dev'
out = pathlib.Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
summary = {}
with sync_playwright() as pw:
    opts = {'executable_path':os.environ['CHROME']}
    if os.getenv('HTTPS_PROXY'):
        opts['proxy'] = {'server':os.environ['HTTPS_PROXY']}
    b = pw.chromium.launch(**opts)
    page = b.new_page(ignore_https_errors=os.getenv('PROXY_TEST_TLS')=='1')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(75000)
    item = lambda id: page.locator('#'+id)
    def capture(label):
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.screenshot(path=out/(label+'.png'))
    page.goto(root+'/#testnet/liquidity',wait_until='domcontentloaded')
    expect(item('lpStatus')).to_have_text('Open',timeout=65000)
    for id,value in [('lpWHYPE','0.004'),('lpUSDC','5')]:
        expect(item(id)).to_have_text(value)
    for control in ['lpPause','lpResume']:
        assert item(control).is_disabled()
    for mode in ['Add','Remove']:
        item('lp'+mode).click()
        item('lpToken').select_option('quote')
        item('lpAmount').fill('1')
        assert item('lpSubmit').is_disabled()
        capture(mode)
        item('lpClose').click()
    summary['ledger'] = [item(k).inner_text() for k in ['lpBlock','lpWHYPE','lpUSDC','lpFee','lpValue']]
    item('homeTab').click()
    expect(item('deskExposure')).to_contain_text('0.004')
    assert item('deskPool').inner_text() not in ('—','$0.00')
    summary['net'] = item('deskExposure').inner_text()
    item('netSelect').select_option('mainnet')
    item('readTab').click()
    expect(item('lpNetwork')).to_contain_text('Mainnet')
    for k in ['lpWHYPE','lpUSDC','lpValue']:
        expect(item(k)).to_have_text('—')
    for name in ['testnet','mainnet']:
        page.goto(root+'/v5/'+name,wait_until='domcontentloaded')
        if name=='testnet':
            expect(item('scope')).to_contain_text('0x527f651ab9b72e21f45ed5f63289d0ab0e85d60a15fa74aa11bcad9ebad32ad9',timeout=45000)
        else:
            expect(item('status')).to_contain_text('roles.json',timeout=45000)
            assert '0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d' not in page.inner_text('body')
        assert item('confirm').is_disabled()
        for width in [390,768,1440,1920]:
            page.set_viewport_size({'width':width,'height':900})
            for theme in ['dark','light']:
                page.emulate_media(color_scheme=theme)
                capture(name+'-'+theme+'-'+str(width))
        summary[name] = item('status').inner_text()
    assert not errors, errors
    print(json.dumps(summary))
    b.close()
