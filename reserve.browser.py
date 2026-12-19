"""Paper scenarios only. No transaction or wallet provider."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
url=os.getenv('PREVIEW',Path(__file__).with_name('index.html').resolve().as_uri())
with sync_playwright() as p:
    opts={'executable_path':os.getenv('CHROME')}
    if url.startswith('https') and os.getenv('HTTPS_PROXY'):opts['proxy']={'server':os.environ['HTTPS_PROXY']}
    browser=p.chromium.launch(**opts)
    page=browser.new_page(viewport={'width':360,'height':850},ignore_https_errors=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(60000 if url.startswith('https') else 6000)
    page.goto(url)
    def controls():page.get_by_text('Protocol hedge account · Paper only',exact=True).click()
    controls()
    page.click('#createPaper')
    assert 'paper-' in page.inner_text('#paperIdentity')
    page.fill('#reserveHold','4500')
    page.click('#hcApply')
    assert 'unreserved' in page.inner_text('#hcState')
    page.fill('#reserveHold','100')
    page.click('#hcApply')
    page.click('#hcSend')
    page.click('#hcPartial')
    partial=page.inner_text('#hcOrder')
    assert 'Partial' in partial
    page.click('#timeoutPaper')
    page.reload()
    controls()
    page.click('#resumePaper')
    assert page.inner_text('#hcOrder')==partial,page.inner_text('#hcState')
    page.click('#hcFill')
    assert page.inner_text('#hcOrder').startswith('Filled')
    page.click('#revokePaper')
    assert 'revoked' in page.inner_text('#paperIdentity')
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not errors,errors
    print('PASS account setup, reserved funds, timeout, reload, exact partial restore, completion, revocation and mobile width')
    browser.close()
