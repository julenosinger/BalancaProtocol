"""Public D1 discovery and UI isolation. No injected wallet or token."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

url=os.getenv('PREVIEW',Path(__file__).with_name('index.html').resolve().as_uri())
with sync_playwright() as p:
 opts={'executable_path':os.getenv('CHROME')}
 if url.startswith('https') and os.getenv('HTTPS_PROXY'):
  opts['proxy']={'server':os.environ['HTTPS_PROXY']}
 if os.getenv('pin'):
  opts['args']=['--ignore-certificate-errors-spki-list='+os.environ['pin']]
 browser=p.chromium.launch(**opts)
 page=browser.new_page(viewport={'width':1340,'height':920})
 page.set_default_timeout(45000)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url,timeout=100000)
 assert page.is_visible('#strategy') and page.is_hidden('#protocolData')
 page.click('#monitorBtn')
 for key in ('testnet','mainnet','hyperevm-testnet','hyperevm-mainnet','arc-testnet','arc-mainnet'):
  page.select_option('#netSelect',key)
  assert page.is_hidden('#strategy') and page.is_hidden('#modelEvents')
  assert page.is_visible('#protocolData') and not page.inner_text('#protocolMetrics')
  if not page.evaluate('document.querySelector("#forgePanel").open'):
   page.click('#forgePanel summary')
  if url.startswith('https'):
   page.click('#listMarkets')
   page.wait_for_function("()=>document.querySelector('#protocolAction').textContent.includes('registered market')")
   print(key,page.inner_text('#protocolAction'),flush=True)
  page.set_input_files('#forgeManifest',{'name':'invalid.json','mimeType':'application/json','buffer':b'{"contracts":[{"projectId":"false"}]}'})
  page.click('#forgeVerify')
  page.wait_for_function("()=>document.querySelector('#forgeStatus').textContent.includes('Not verified')")
  for tab,title in [('home','overview'),('balance','Unified Balance'),('read','Liquidity'),('risk','Risk'),('trade','Trading'),('events','Activity')]:
   page.click('#'+tab+'Tab')
   assert title in page.inner_text('#protocolTitle')
   assert page.is_visible('#swapPreview')==(tab=='trade')
   assert not page.inner_text('#protocolMetrics')
   assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
  assert not errors,errors
 page.set_viewport_size({'width':375,'height':840})
 page.click('#tradeTab')
 page.click('#liveHedge summary')
 for control in ('recoverHedge','witnessMargin','confirmMargin','writerHash'):
  assert page.is_visible('#'+control),control
 assert not page.evaluate('window.ethereum?.selectedAddress')
 page.click('#positionPanel summary')
 for control in ('readPosition','witnessPosition','confirmPosition','invalidatePosition'):
  assert page.is_visible('#'+control),control
  page.click('#'+control)
  page.wait_for_function("()=>document.querySelector('#forgeStatus').textContent.includes('Not verified')")
  assert not page.inner_text('#protocolMetrics')
 page.click('#livePricing summary')
 assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
 page.select_option('#netSelect','simulation')
 assert page.is_hidden('#protocolData') and page.is_visible('#strategy') and not errors,errors
 print('PASS six networks × six tabs, no simulated balances, malformed manifests, mobile, simulation restore')
 browser.close()
