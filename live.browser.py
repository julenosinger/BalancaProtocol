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
 assert page.is_visible('#strategy') and not page.locator('#protocolData').count() and page.is_hidden('#deskStrategy') and page.is_hidden('#protocolSettings')
 page.click('#monitorBtn')
 for key in ('testnet','mainnet','hyperevm-testnet','hyperevm-mainnet','arc-testnet','arc-mainnet'):
  from_activity = page.get_attribute('#eventsTab','aria-pressed')=='true'
  page.select_option('#netSelect',key)
  if from_activity:
   assert page.is_visible('#activityFeed') and page.is_hidden('#deskSwapPreview')
   page.click('#homeTab')
  assert page.is_hidden('#strategy') and page.is_hidden('#modelEvents')
  assert page.is_visible('#deskStrategy') and not page.inner_text('#protocolMetrics')
  assert page.locator('#protocolData').count()==0
  assert page.locator('#deskSummaryStrip b').all_text_contents()==['—']*4
  assert page.is_visible('#deskDonut') and page.is_visible('#deskSwapPreview')
  assert page.is_visible('#deskStrategyPlot') and not page.locator('#deskStrategy [data-series]').count()
  page.click('#plotHedge')
  page.click('#deskPeriods button:first-child')
  assert '1h' in page.get_attribute('#deskStrategyPlot','aria-label')
  page.click('#deskDownArrow')
  assert page.inner_text('#baseSide')=='You receive'
  page.click('#deskReview')
  assert page.is_visible('#settingsDialog')
  page.keyboard.press('Escape')
  page.click('#protocolSettings')
  assert page.is_visible('#settingsDialog') and page.is_visible('#forgeManifest')
  if not page.evaluate('document.querySelector("#forgePanel").open'):
   page.click('#forgePanel summary')
  if url.startswith('https'):
   page.click('#listMarkets')
   page.wait_for_function("()=>document.querySelector('#protocolAction').textContent.includes('registered market')")
   print(key,page.inner_text('#protocolAction'),flush=True)
  page.set_input_files('#forgeManifest',{'name':'invalid.json','mimeType':'application/json','buffer':b'{"contracts":[{"projectId":"false"}]}'})
  page.click('#forgeVerify')
  page.wait_for_function("()=>document.querySelector('#forgeStatus').textContent.includes('Not verified')")
  page.click('#closeSettings')
  for tab,title in [('home','overview'),('balance','Unified Balance'),('read','Liquidity'),('risk','Risk'),('trade','Trading'),('events','Activity')]:
   page.click('#'+tab+'Tab')
   assert title in page.text_content('#protocolTitle')
   assert page.is_hidden('#settingsDialog') and page.is_visible('#protocolSettings')
   assert page.is_visible('#marketSummary')==(tab not in ('balance','events'))
   if tab=='events':
    assert page.is_hidden('#deskStrategy') and page.is_hidden('#deskSwapPreview')
    assert page.is_hidden('#deskOperations') and page.is_visible('#activityFeed')
   assert page.is_visible('#livePricing')==(tab=='read')
   assert page.is_visible('#positionPanel')==(tab=='risk')
   assert page.is_visible('#liveHedge')==(tab=='trade')
   assert page.is_visible('#fillHistory')==(tab=='events')
   if tab=='balance':
    assert page.is_visible('#unifiedBalance') and page.is_hidden('#deskStrategy')
    assert page.inner_text('#unifiedBalance').strip().startswith('Unified Balance')
   if tab=='events':
    assert 'No verified fill history' in page.inner_text('#fillHistory')
   assert page.is_visible('#swapPreview')==(tab=='trade')
   assert not page.inner_text('#protocolMetrics')
   assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
  assert not errors,errors
 page.set_viewport_size({'width':375,'height':840})
 page.click('#tradeTab')
 page.click('#liveHedge summary')
 for control in ('recoverHedge','writerHash','readFills','newProposal','reportFill'):
  assert page.is_visible('#'+control),control
 assert not page.evaluate('window.ethereum?.selectedAddress')
 page.click('#riskTab')
 page.click('#positionPanel summary')
 for control in ('witnessMargin','confirmMargin'):
  assert page.is_visible('#'+control),control
 for control in ('readPosition','witnessPosition','confirmPosition','invalidatePosition'):
  assert page.is_visible('#'+control),control
  page.click('#'+control)
  if control!='readPosition':
   page.click('#txCancel')
   assert page.is_hidden('#txReview')
  page.wait_for_function("()=>document.querySelector('#forgeStatus').textContent.includes('Not verified')")
  assert not page.inner_text('#protocolMetrics')
 page.click('#readTab')
 page.click('#livePricing summary')
 assert page.is_visible('#sendObservation') and page.is_visible('#sendReference')
 page.click('#protocolSettings')
 assert page.is_visible('#forgeManifest') and page.is_visible('#listMarkets')
 assert page.evaluate('settingsDialog.scrollWidth<=settingsDialog.clientWidth')
 page.keyboard.press('Escape')
 assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
 page.select_option('#netSelect','simulation')
 assert not page.locator('#protocolData').count() and page.is_hidden('#deskStrategy') and page.is_hidden('#protocolSettings') and page.is_visible('#strategy') and not errors,errors
 print('PASS six networks × six tabs, no simulated balances, malformed manifests, mobile, simulation restore')
 browser.close()
