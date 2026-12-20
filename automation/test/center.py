"""Only load the authorized status surface. No transaction, wallet or control calls."""
import os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(sys.argv[1])
out.mkdir(exist_ok=True,parents=True)
base='https://balanca-automation-testnet.julenosinger.workers.dev'
with sync_playwright() as p:
 opts={'executable_path':os.getenv('CHROME')}
 if os.getenv('HTTPS_PROXY'):
  opts['proxy']={'server':os.environ['HTTPS_PROXY']}
 browser=p.chromium.launch(**opts)
 page=browser.new_page(ignore_https_errors=os.getenv('LAB_IGNORE_TLS')=='1',timezone_id='UTC')
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('request',lambda r:errors.append(r.url) if r.method!='GET' or not r.url.startswith(base+'/') else None)
 r=page.goto(base+'/automation',timeout=60000)
 assert r.status==200
 assert 'Automation Control Center' in page.text_content('h1')
 assert 'Disabled' in page.inner_text('.metrics')
 for w,h in [(1920,1080),(1440,900),(768,1024),(390,844)]:
  page.set_viewport_size({'width':w,'height':h})
  for theme in ['Dark','Light','System']:
   page.select_option('#theme',theme)
   assert page.evaluate('document.body.className')==theme.lower()
   assert page.evaluate('document.documentElement.scrollWidth')<=w
   assert not page.evaluate("Array.from(document.querySelectorAll('td,th,section,article')).some(e=>e.scrollWidth>e.clientWidth+1)")
   page.screenshot(path=str(out/f'{w}-{theme}.png'),full_page=True)
  print('PASS',w,h,'Dark, Light, System')
 page.click('summary')
 assert page.is_visible('details[open] p')
 with page.expect_navigation():page.click('#reload')
 assert not errors,errors
 browser.close()
