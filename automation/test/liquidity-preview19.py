"""Phase 1.9 paused-market checks. The wallet adapter has no signing API.
This script deliberately fails if the owner has already opened the public market.
"""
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
  p.goto(root+'#testnet/liquidity',wait_until='domcontentloaded')
  poll("lpStatus.innerText.startsWith('Paused')")
  log()
  result['ledger']=p.evaluate('[lpStatus.innerText,lpBlock.innerText,lpWHYPE.innerText,lpUSDC.innerText,lpHedge.innerText,lpFee.innerText,lpValue.innerText]')
  assert p.is_disabled('#lpResume') and p.is_disabled('#lpPause')
  for w,h in [(1440,900),(390,844),(768,1024),(1920,1080)]:
   p.set_viewport_size({'width':w,'height':h})
   for t in ['Dark','Light']:
    p.locator('[name=theme][value='+t+']').evaluate('e=>e.click()')
    capture('liquidity-'+t+'-'+str(w))
  p.set_viewport_size({'width':1440,'height':900})
  for mode in ['Add','Remove']:
   p.click('#lp'+mode)
   assert p.is_visible('#lpForm')
   p.select_option('#lpToken','quote')
   p.fill('#lpAmount','1')
   assert p.is_disabled('#lpSubmit')
   capture(mode+'-disabled')
   p.click('#lpClose')
  p.select_option('#netSelect','mainnet')
  p.click('#readTab')
  poll("lpNetwork.innerText.includes('Mainnet')")
  assert p.inner_text('#lpWHYPE')=='—' and p.inner_text('#lpValue')=='—'
  capture('mainnet-configuration')
  result['mainnet']=p.inner_text('#lpBlock')
  # Address-only test adapter. Cannot request a signature, switch chain or broadcast.
  p.add_init_script("""window.checks=[];window.ethereum={on(){},removeListener(){},request:async({method})=>{
   window.checks.push(method)
   if(method==='eth_chainId')return '0x185d9'
   if(method==='eth_accounts'||method==='eth_requestAccounts')return ['0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d']
   throw Error('No signing or provider RPC in the read-only test')
  }}""")
  p.reload(wait_until='domcontentloaded')
  p.click('#lpConnect')
  p.click('#lpAdd')
  poll("!lpResume.disabled && !lpWrapPanel.hidden && !lpWrap.disabled",timeout=85000)
  log()
  result['owner']=p.evaluate('[lpBalance.innerText,lpAllowance.innerText,lpBlock.innerText,lpRole.innerText,lpHint.innerText]')
  capture('read-only-account')
  p.click('#lpWrapPanel summary')
  p.fill('#lpWrapAmount','0.001')
  p.click('#lpWrap')
  poll("!txConfirm.hidden||!txCancel.hidden&&txCancel.textContent==='Close'",timeout=70000)
  result['wrapReview']=p.inner_text('#txReview')
  print(result['wrapReview'][:680],flush=True)
  assert 'Wrap HYPE' in result['wrapReview'] and 'eth_call' in result['wrapReview']
  assert not p.is_disabled('#txConfirm')
  capture('preview-wrap')
  p.click('#txCancel')
  p.click('#lpResume')
  poll("!txConfirm.hidden||!txCancel.hidden&&txCancel.textContent==='Close'",timeout=72000)
  result['review']=p.inner_text('#txReview')
  print(result['review'][:660],flush=True)
  assert 'Resume Market' in result['review'] and 'eth_call' in result['review']
  assert not p.is_disabled('#txConfirm')
  capture('preview-resume')
  p.click('#txCancel')
  result['walletMethods']=p.evaluate('window.checks')
  assert set(result['walletMethods'])<=set(('eth_chainId','eth_accounts','eth_requestAccounts'))
  assert not result['errors']
  print('PASS public UI through simulation only',flush=True)
 finally:
  log()
  (out/'live-liquidity.json').write_text(json.dumps(result))
  br.close()
