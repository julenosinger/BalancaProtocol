"""No signer. Six chain contexts and offline paper orders on the published app or local files."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

url=os.getenv('PREVIEW',Path(__file__).with_name('index.html').resolve().as_uri())
live=url.startswith('https:')
with sync_playwright() as p:
    opts={'executable_path':os.getenv('CHROME')}
    if live and os.getenv('HTTPS_PROXY'):opts['proxy']={'server':os.environ['HTTPS_PROXY']}
    browser=p.chromium.launch(**opts)
    for i,key in enumerate(['simulation','testnet','hyperevm-testnet','arc-testnet','mainnet','hyperevm-mainnet','arc-mainnet']):
        page=browser.new_page(viewport={'width':[360,820,1366][i%3],'height':930},ignore_https_errors=live)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('dialog',lambda d:(errors.append(d.message),d.dismiss()))
        page.goto(url,timeout=75000)
        page.set_default_timeout(25000 if live else 8000)
        page.get_by_role('radio',name=['Dark','Light','System'][i%3]).check()
        if key!='simulation':
            page.click('[data-env='+key.split('-')[-1]+']')
            page.select_option('#netSelect',key)
            page.click('#readTab')
            page.click('#paperMode > summary')
            page.click('#readCustody')
            page.locator('#readCustody:enabled').wait_for()
            print(key,page.inner_text('#custody'))
        page.click('#hcApply')
        def order():return page.inner_text('#hcOrder')
        assert 'Prepared' in order(),page.inner_text('#hcState')
        page.click('#hcSend')
        assert 'Submitted' in order() and 'Filled 0.00' in order()
        page.click('#hcPartial')
        assert 'Partial' in order()
        page.click('#hcFill')
        assert order().startswith('Filled')
        page.select_option('#hcMode',index=1)
        page.click('#txConfirm')
        page.fill('#hcSwap','2')
        page.click('#hcApply')
        assert order().startswith('Filled'),page.inner_text('#hcState')
        page.select_option('#simMarket','Crash')
        page.click('#hcPlan')
        assert 'divergence' in page.inner_text('#hcState')
        page.click('#router summary')
        page.click('#runProof')
        assert 'Simulated finalization' in page.inner_text('#proofResult')
        page.select_option('#proofCase','Wrong recipient')
        page.click('#runProof')
        assert 'Recovery required' in page.inner_text('#proofResult')
        page.select_option('#simRoute','8')
        for _ in range(6):page.click('#advance')
        assert 'Reconciled' in page.inner_text('#progress')
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert not errors,errors
        print('PASS',key)
        page.close()
    browser.close()
