"""Only for the owner's open Testnet V4 deployment. No wallet capable of signing."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json,os,sys
root='https://balanca-automation-preview.julenosinger.workers.dev/'
out=Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=True)
result=dict(errors=[],captures=[],readOnly=True)
with sync_playwright() as pw:
 opts={'executable_path':os.environ['CHROME']}
 if os.getenv('HTTPS_PROXY'):opts['proxy']={'server':os.environ['HTTPS_PROXY']}
 br=pw.chromium.launch(**opts)
 p=br.new_page(ignore_https_errors=os.getenv('PROXY_TEST_TLS')=='1',viewport={'width':1440,'height':900})
 p.set_default_timeout(50000)
 p.on('pageerror',lambda e:result['errors'].append(str(e)))
 def capture(name):
  p.evaluate("scrollTo({top:0,behavior:'instant'})")
  p.wait_for_timeout(280)
  p.screenshot(path=out/(name+'.png'))
  diff=p.evaluate('document.documentElement.scrollWidth-innerWidth')
  result['captures'].append((name,diff));assert diff<=0
 def poll(expr,timeout=55000):
  for n in range(int(timeout/250)):
   if p.evaluate(expr):return
   p.wait_for_timeout(250)
  raise RuntimeError(expr)
 def log():
  print(p.evaluate('[lpStatus.innerText,lpNetwork.innerText,lpBlock.innerText,lpRole.innerText,lpNotice.innerText,lpHint.innerText,lpValue.innerText,lpFee.innerText]'),flush=True)
 try:
  p.add_init_script("""window.checks=[];window.ethereum={on(){},removeListener(){},request:async({method})=>{
   window.checks.push(method)
   if(method==='eth_chainId')return '0x185d9'
   if(method==='eth_accounts'||method==='eth_requestAccounts')return ['0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d']
   throw Error('No signing or provider RPC in the read-only test')
  }}""")
  p.goto(root+'#testnet/liquidity',wait_until='domcontentloaded')
  poll("lpStatus.innerText.startsWith('Open')")
  p.click('#lpConnect')
  p.click('#lpAdd')
  poll("!lpMax.disabled",85000)
  result['open']=p.evaluate('[lpRole.innerText,lpWHYPE.innerText,lpUSDC.innerText,lpBalance.innerText]')
  for w in [390,768,1440,1920]:
   p.set_viewport_size({'width':w,'height':900})
   for t in ['Dark','Light']:
    p.locator('[name=theme][value='+t+']').evaluate('e=>e.click()')
    assert p.evaluate("(()=>{let r=document.createRange();r.selectNodeContents(lpMax);return r.getClientRects().length===1})()")
    capture('max-'+t+'-'+str(w))
  p.click('#lpClose')
  p.click('#homeTab')
  p.fill('#deskAmount','0.0005')
  p.click('#deskReview')
  poll("document.getElementById('v4Message')?.textContent.includes('V4 · block')",50000)
  result['overview']=p.inner_text('#v4Message')
  print(result['overview'],flush=True)
  assert p.is_visible('#deskAmount') and p.is_visible('#v4Message')
  assert p.evaluate("forgeTrader.value.toLowerCase()===address.textContent.trim().toLowerCase()")
  p.locator('#v4Message').scroll_into_view_if_needed()
  p.screenshot(path=out/'overview.png')
  p.wait_for_timeout(11000)
  p.click('#tradeTab')
  assert p.is_hidden('#forgeTrader')
  p.select_option('#forgeDirection','buy')
  p.fill('#forgeSize','0.0005')
  p.click('#forgeQuote')
  poll("document.getElementById('v4Message')?.textContent.includes('V4 · block')",50000)
  result['trading']=p.inner_text('#v4Message')
  assert p.is_visible('#swapPreview') and p.is_visible('#v4Message')
  p.select_option('#netSelect','mainnet')
  p.click('#readTab')
  poll("document.getElementById('v4Result').hidden && lpNetwork.innerText.includes('Mainnet')")
  assert p.inner_text('#lpWHYPE')=='—'
  assert p.is_hidden('#v4Message')
  result['methods']=sorted(set(p.evaluate('window.checks')))
  assert not result['errors'] and not any('sign' in x.lower() or 'send' in x.lower() for x in result['methods'])
  print(result,flush=True)
 except Exception:
  print(p.evaluate("[document.querySelector('#v4Message')?.textContent,lpStatus.innerText,lpNotice.innerText,lpRole.innerText,location.hash]"),result['errors'])
  p.screenshot(path=out/'error.png')
  raise
 finally:
  (out/'preview.json').write_text(json.dumps(result,indent=2))
  br.close()
