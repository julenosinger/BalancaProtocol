"""Read the public preview. Exercise wallet denial with a disconnected fixture only."""
import os, hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
url='https://balanca-automation-preview.julenosinger.workers.dev/v5/testnet'
with sync_playwright() as api:
 options=dict(executable_path=os.environ['CHROME'])
 if os.getenv('HTTPS_PROXY'): options['proxy']={'server':os.environ['HTTPS_PROXY']}
 browser=api.chromium.launch(**options)
 for width,mode in [(390,'dark'),(768,'light'),(1440,'dark'),(1920,'light')]:
  page=browser.new_page(viewport={'width':width,'height':900},color_scheme=mode,
                        ignore_https_errors=os.getenv('PROXY_TEST_TLS')=='1')
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.add_init_script("""window.methods=[];window.ethereum={request:async ({method})=>{
  methods.push(method);if(method==='eth_requestAccounts'||method==='eth_accounts')return ['0x0000000000000000000000000000000000001234'];throw Error('DENIED')}}""")
  r=page.goto(url,timeout=55000)
  assert r.ok and '/v5/deploy.js' in r.text()
  expect(page.locator('#scope')).to_contain_text('527f651ab9b72e21f45ed5f63289d0ab0e85d60a15fa74aa11bcad9ebad32ad9',timeout=45000)
  assert not errors and page.locator('#confirm').is_disabled()
  assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
  page.locator('#connect').click()
  expect(page.locator('#status')).to_contain_text('TESTNET TREASURY')
  assert page.evaluate('methods')==['eth_requestAccounts','eth_accounts']
  if width==390:
   body=page.evaluate("async()=>await (await fetch('/v5/manifest.json')).text()")
   assert body==Path('automation/v5/manifest23.json').read_text()
   print('manifest SHA-256',hashlib.sha256(body.encode()).hexdigest())
  print('PASS',width,mode,'denied before signing')
  page.close()
 browser.close()
