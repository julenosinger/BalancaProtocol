"""Local provider doubles. --live only reads public data. No real signer is used."""
import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright

live='--live' in sys.argv
url=os.getenv('PREVIEW',Path(__file__).with_name('index.html').resolve().as_uri())
chains={'testnet':99801,'hyperevm-testnet':998,'arc-testnet':5042002,'mainnet':99901,'hyperevm-mainnet':999,'arc-mainnet':5042}
owner='0x000000000000000000000000000000000000dead'
fixture="""
window.chain=1
const owner='0x000000000000000000000000000000000000dead', handlers={}
window.calls=[]
window.ethereum={on:(n,f)=>handlers[n]=f,removeListener:n=>delete handlers[n],async request({method,params}){
 calls.push(method)
 if(method==='eth_chainId')return '0x'+chain.toString(16)
 if(method==='wallet_switchEthereumChain'){window.chain=Number(params[0].chainId);handlers.chainChanged();return}
 if(method==='eth_accounts'||method==='eth_requestAccounts')return [owner]
 throw Error('No signing allowed')
}}
window.fetch=async (url,opts)=>{
 const x=JSON.parse(opts.body),test=url.includes('testnet'),reply=data=>({ok:true,json:async()=>data})
 const word=n=>'0x'+BigInt(n).toString(16).padStart(64,'0')
 if(url.includes('/estimate'))return reply({body:[{burnIntent:{maxFee:'10000',maxBlockHeight:'8888',spec:x[0].spec}}],fees:{token:'USDC'}})
 if(x.type==='meta')return reply({universe:[{name:'ETH',szDecimals:4}]})
 if(x.type==='metaAndAssetCtxs')return reply([{universe:[{name:'ETH',szDecimals:4}]},[{oraclePx:'100',markPx:'100',funding:'-0.00001'}]])
 if(x.type==='l2Book')return reply({coin:x.coin,time:Date.now(),levels:[[{px:'99',sz:'9'}],[{px:'101',sz:'10'}]]})
 if(x.type==='candleSnapshot')return reply([])
 const id=url.includes('arc.io')?(test?5042002:5042):url.includes('elysium')?(test?99801:99901):(test?998:999)
 const data=x.params?.[0]?.data
 let result={eth_chainId:'0x'+id.toString(16),eth_getBlockByNumber:{number:'0x2',timestamp:'0x'+Math.floor(Date.now()/1000).toString(16),hash:word(2)},eth_getCode:'0x6001',eth_getBalance:'0x'+(2n*10n**18n).toString(16),eth_estimateGas:'0x5208',eth_gasPrice:'0x1'}[x.method]
 if(x.method==='eth_call')result=({'0xa3b1b31d':word(2),'0xd127f54a':word(id),'0x051038f2':word(116),'0x313ce567':word(6),'0x95d89b41':word(32)+word(4).slice(2)+'55534443'.padEnd(64,'0')})[data]||word(2000000)
 return reply({id:x.id,jsonrpc:'2.0',result})
}
"""
def run(browser,key,width,theme):
 page=browser.new_page(viewport={'width':width,'height':960},ignore_https_errors=live)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_default_timeout(50000 if live else 7000)
 if not live:page.add_init_script(fixture)
 try:
  page.goto(url,timeout=65000)
  page.get_by_role('radio',name=theme).check()
  page.click('#labRun')
  assert 'Sell' in page.inner_text('#hedgeFigures')
  page.select_option("#simMarket","Crash")
  assert "Slippage limit" in page.inner_text("#labResult")
  page.select_option("#simMarket","Unavailable")
  assert "Hold" in page.inner_text("#labResult")
  page.select_option("#simMarket","Normal")
  env=key.split('-')[-1]
  page.click('[data-env='+env+']')
  page.select_option('#netSelect',key)
  assert str(chains[key]) in page.inner_text('#networkId')
  page.click('#readTab')
  page.select_option('#feedPair','ETH')
  page.click('#readIntel')
  page.locator('#readIntel:enabled').wait_for()
  print(key,'intel',page.inner_text('#intelState')[:190],flush=True)
  assert 'Oracle' in page.inner_text('#intelData')
  if not live:
   assert '99.00' in page.inner_text('#intelData')
   page.click('#connect')
   page.click('#switchChain')
   page.click('#txConfirm')
   page.locator('#connect').wait_for(state='hidden')
   assert page.evaluate('chain')==chains[key]
  page.click('#balanceTab')
  if live:
   page.click('#ubWatch')
   page.fill('#ubAddress',owner)
   page.click('#ubLookup button[type=submit]')
  page.click('#arcRefresh')
  page.locator('#arcRefresh:enabled').wait_for()
  print(key,page.inner_text('#arcAmount'),page.inner_text('#arcInfo'),flush=True)
  if not live:assert page.inner_text('#arcAmount')=='2.00 USDC'
  if '-' in key:
   page.select_option('#operation','quote')
   page.click('#opPreview')
   page.locator('#opPreview:enabled').wait_for()
   print(key,page.inner_text('#opResult'),flush=True)
   if not live:assert 'Maximum fee' in page.inner_text('#opResult')
  if not live:
   page.select_option('#operation','gas')
   page.click('#opPreview')
   page.locator('#opPreview:enabled').wait_for()
   assert '21000' in page.inner_text('#opResult')
  assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
  page.click('#openRouter')
  for _ in range(6):page.click('#advance')
  assert 'Reconciled' in page.inner_text('#progress')
  page.click('#hedgeInputs summary')
  page.fill('#labposition','20')
  page.click('#labRun')
  assert 'Close first' in page.inner_text('#labResult')
  assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
  page.select_option('#netSelect','simulation')
  assert not page.is_visible('#globalWallet')
  if not live:assert not page.evaluate("calls.some(x=>/sign|send/i.test(x))")
  assert not errors,errors
  print('PASS',key,width,theme,flush=True)
 finally:page.close()

with sync_playwright() as p:
 opts={'executable_path':os.getenv('CHROME')}
 if live and os.getenv('HTTPS_PROXY'):opts['proxy']={'server':os.environ['HTTPS_PROXY']}
 b=p.chromium.launch(**opts)
 for i,key in enumerate(chains):
  if live and not key.startswith(("arc-","hyperevm-")):continue
  run(b,key,[360,820,1366][i%3],['Dark','System','Light'][(i+i//3)%3])
 b.close()
