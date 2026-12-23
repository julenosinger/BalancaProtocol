"""Preview-only browser regression. All wallet/RPC responses in this test are LOCAL fixtures."""
import time, os, json, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
url='https://balanca-automation-preview.julenosinger.workers.dev/mainnet/setup'
with sync_playwright() as pw, tempfile.TemporaryDirectory() as temp:
 opts=dict(executable_path=os.environ['CHROME'])
 if os.getenv('HTTPS_PROXY'):opts['proxy']={'server':os.environ['HTTPS_PROXY']}
 browser=pw.chromium.launch(**opts)
 p=browser.new_page(ignore_https_errors=os.getenv('PROXY_TEST_TLS')=='1')
 p.set_default_timeout(15000)
 errors=[];methods=[];calls=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 addresses=['0x'+str(k)*40 for k in range(1,10)]
 def rpc(route):
  def row(x):
   m=x['method'];methods.append(m)
   results={'eth_gasPrice':'0x1','eth_getBalance':'0x2','eth_getTransactionCount':'0x0','eth_getCode':'0x',
    'eth_chainId':hex(99901),'eth_getBlockByNumber':{'number':'0x8','timestamp':hex(now),'hash':'0x'+'c'*64}}
   return {'jsonrpc':'2.0','id':x['id'],'result':results[m]}
  j=route.request.post_data_json
  route.fulfill(json=[row(x) for x in j] if isinstance(j,list) else row(j))
 p.route('https://rpc.elysium.kinetiq.xyz/**',rpc)
 p.on('request',lambda r:calls.append(r.url))
 p.add_init_script("""window.calls=[];window.cb={};window.ethereum={on:(k,f)=>cb[k]=f,request:async({method})=>{
 calls.push(method);if(method==='eth_chainId')return '0x1863d'
 if(method==='eth_requestAccounts')return ['0x1111111111111111111111111111111111111111']
 throw Error('No signature allowed')}}""")
 p.goto(url)
 assert not errors,errors
 p.wait_for_selector('#treasury')
 for w,h in [(390,844),(768,1024),(1440,900),(1920,1080)]:
  p.set_viewport_size({'width':w,'height':h})
  for t in ['Dark','Light','System']:
   p.select_option('#theme',t)
   assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),(w,t)
 p.fill('#treasury','0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d')
 p.click('#check')
 assert not methods and 'distinct' in p.inner_text('#result')
 p.fill('#treasury',addresses[0]);p.fill('#guardian',addresses[0]);p.click('#draft')
 assert 'distinct' in p.inner_text('#notice')
 p.fill('#guardian',addresses[1])
 with p.expect_download() as d:p.click('#draft')
 path=Path(temp)/'draft.json';d.value.save_as(path)
 draft=json.loads(path.read_text())
 assert draft['chain']==99901 and 'nonce' not in draft
 p.click('#reset');p.set_input_files('#file',str(path));expect(p.locator('#guardian')).to_have_value(addresses[1])
 assert p.inner_text('#count')=='2 / 9'
 now=int(time.time())
 p.click('#connect')
 expect(p.locator('#check')).to_be_enabled(timeout=12000)
 assert 'Predicted' in p.inner_text('#result'),(p.inner_text('#result'),methods,errors)
 for key,addr in zip(['treasury','guardian','recoveryAdmin','reporter','verifier','account','reconciler','witness','operator'],addresses):
  p.fill('#'+key,addr)
 p.click('summary')
 p.eval_on_selector_all('#amounts input',"""els=>els.forEach(e=>{e.value='1';e.dispatchEvent(new Event('input'))})""")
 now=int(time.time())
 with p.expect_download(timeout=20000) as d:p.click('#export')
 d.value.save_as(path)
 fields=json.loads(path.read_text())
 summary=p.inner_text('#result')
 assert 'V5 estimate · 0.000000000012499367 HYPE' in summary
 assert 'V4 estimate · 0.000000000008069814 HYPE' in summary
 assert 'Predicted AtomicProofs (V5 only)' in summary and 'Balance below the V5 estimate.' in p.inner_text('#notice')
 assert fields['chain']==99901 and fields['nonce']=='0' and fields['minMargin']=='1000000' and fields['target']=='1000000000000000000'
 p.evaluate("cb.accountsChanged([])")
 assert p.input_value('#treasury')=='' and 'Predicted' not in p.inner_text('#result')
 assert set(p.evaluate('calls'))=={'eth_requestAccounts','eth_chainId'}
 assert len(methods)>=26 and not errors and all(c.startswith(('https://rpc.elysium.kinetiq.xyz/',url,url.replace('setup','identities.js'),url.replace('mainnet/setup','api/activation?network=mainnet'))) for c in calls),(methods,errors,calls)
 print(json.dumps(dict(fixture=True,reads=len(methods),wallet=p.evaluate('calls'),layoutChecks=12,identities=9,exported=True)))
 browser.close()
