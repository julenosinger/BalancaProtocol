# Isolated browser regression. Only local assets, a rejecting EIP-1193 stub and the pinned unsigned review.
# Run from the repository root with the ContractForge checkout as the sole argument.
import json,os,sys,subprocess
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
checkout=Path(sys.argv[1]).resolve()
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=checkout,text=True).strip()=='d0ef98bef5347b504af653e61d92208ef246d7d0'
assert not subprocess.check_output(['git','status','--porcelain'],cwd=checkout)
root=checkout/'contractforge-deploy'
review=json.load(open('automation/evidence/rotation16.json'))
card={'arguments':review['decoded'],'intent':review['transaction']}
abi=json.load(open('automation/evidence/rotation16.abi.json'))
assert abi==[a for a in json.load(open('vault/HedgeMandate.abi.json')) if a.get('name')=='rotateObserver']
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.environ.get('CHROME'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1500,'height':950});p.set_default_timeout(4000)
 def route(r):
  u=urlsplit(r.request.url);f=root/u.path.lstrip('/')
  if not f.resolve().is_relative_to(root) or u.hostname!='0692fb46.contractv4.pages.dev' or r.request.method!='GET':return r.abort()
  r.fulfill(path=f if f.is_file() else root/'index.html',content_type='text/html' if not f.is_file() else None)
 p.route('**/*',route)
 p.add_init_script("""window.log=[];window.ethereum={on(){},request:async({method,params})=>{window.log.push([method,params]);if(method==='eth_accounts'||method==='eth_requestAccounts')return ['"""+card['intent']['from']+"""'];if(method==='eth_chainId')return '0x185d9';if(method==='eth_call')return '0x';if(method==='eth_estimateGas')return '0x1ae00';if(method==='eth_getBalance')return '0x1000000000000000';if(method==='eth_blockNumber')return '0x1234';throw Object.assign(Error('test reject'),{code:4001})}}""")
 p.on('pageerror',lambda e:print(str(e)[:100]))
 p.goto('https://0692fb46.contractv4.pages.dev/abi-playground')
 p.get_by_text('Change network',exact=True).first.click()
 p.locator('button:visible').filter(has_text='Testnets').first.click()
 p.locator('.netbtn').filter(has_text='Elysium Testnet').click()
 p.locator('#connectBtn').click()
 p.fill('#pg_address',card['intent']['to'])
 p.select_option('#pg_abisrc','custom')
 p.fill('#pg_customAbi',json.dumps(abi))
 p.get_by_text('Load contract',exact=True).first.click()
 for i,v in enumerate(card['arguments']):p.fill('#pg_arg_0_'+str(i),v)
 p.get_by_text('Send tx',exact=True).first.click()
 p.wait_for_function("window.log.some(x=>x[0]==='eth_sendTransaction') && document.getElementById('pg_result_0').textContent.includes('test reject')")
 methods=p.evaluate('window.log.map(x=>x[0])')
 assert methods.index('eth_call')<methods.index('eth_estimateGas')<methods.index('eth_sendTransaction')
 print(methods)
 print(p.locator('#pg_result_0').inner_text())
 sends=p.evaluate("window.log.filter(x=>x[0]==='eth_sendTransaction')")
 assert len(sends)==1
 tx=sends[0][1][0]
 for k in ['to','from','data']:assert tx[k].lower()==card['intent'][k].lower()
 assert int(tx.get('value','0x0'),16)==0
 print('PASS simulated provider',tx['data'])
