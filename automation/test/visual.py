"""Run from repo root. Only frozen replay data, wallet stub and local assets."""
from pathlib import Path
import sys, json, os, datetime, hashlib
from playwright.sync_api import sync_playwright
def capture(browser,w,h,out):
 raw=json.loads(Path(os.environ['RPC_CAPTURE']).read_text())
 def rows(v):return v if isinstance(v,list) else [v]
 mapping={json.dumps([x['method'],x.get('params',[])],separators=(',',':')):y['result'] for q,r in raw for x in rows(q) for y in rows(r) if x['id']==y['id'] and 'result' in y}
 t=int(mapping['["eth_getBlockByNumber",["latest",false]]']['timestamp'],16)
 page=browser.new_page(viewport={'width':w,'height':h},reduced_motion='reduce',color_scheme='dark',locale='en-US',timezone_id='UTC')
 page.set_default_timeout(10000)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('file:') else r.abort())
 page.clock.install(time=datetime.datetime.fromtimestamp(t-2,datetime.timezone.utc))
 page.clock.pause_at(datetime.datetime.fromtimestamp(t,datetime.timezone.utc))
 page.add_init_script("""window.modeTest='wait'; window.ethereum={on(){},removeListener(){},request:async({method})=>{
 if(['eth_accounts','eth_requestAccounts'].includes(method))return ['0x1212121212121212121212121212121212121212']
 if(method==='eth_chainId')return '0x185d9';throw Error('no wallet method')}}
 window.fetch=async(url,opt)=>{
 if(modeTest==='wait')return new Promise((res,rej)=>opt?.signal?.addEventListener('abort',()=>rej(new Error('aborted'))))
 if(modeTest==='error'||!opt?.body||!String(url).includes('testnet-rpc.elysium'))return Response.json({error:'Offline fixture'},{status:403})
 const q=JSON.parse(opt.body)
 const one=x=>{let result=window.replay[JSON.stringify([x.method,x.params||[]])]
 if(x.method==='eth_getBalance')result='0x0'
 return result===undefined?{jsonrpc:'2.0',id:x.id,error:{code:-32601,message:'fixture unavailable'}}:{jsonrpc:'2.0',id:x.id,result}}
 return Response.json(Array.isArray(q)?q.map(one):one(q))
 }""")
 page.goto(Path('index.html').resolve().as_uri())
 page.evaluate('x=>window.replay=x',mapping)
 page.evaluate('document.fonts.ready')
 def click(id):page.evaluate('s=>document.getElementById(s).click()',id)
 def shoot(label,themes=('Dark','Light')):
  page.mouse.move(0,0)
  for theme in themes:
   page.emulate_media(color_scheme='light' if theme=='SystemLight' else 'dark')
   page.wait_for_timeout(80)
   if theme=='SystemLight':page.evaluate('document.querySelector("input[name=theme][value=Dark]").click()')
   page.evaluate('t=>document.querySelector("input[name=theme][value="+t+"]").click()',theme.replace('SystemLight','System'))
   page.clock.run_for(200)
   assert page.evaluate("document.body.classList.contains('light')") == (theme in ('Light','SystemLight')),theme
   page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
   key=f'{w}x{h}-{theme}-{label}'
   modal=page.evaluate('!!document.querySelector("dialog[open]")')
   if modal:
    # Force a complete raster of the new top layer before comparing the dialog.
    page.screenshot(animations='disabled',caret='hide')
    page.wait_for_timeout(120)
    previous=page.screenshot(animations='disabled',caret='hide')
   shot=page.screenshot(path=str(out/(key+'.png')),animations='disabled',full_page=not modal,caret='hide')
   if modal:assert shot==previous,('unstable dialog',key)
   geo[key]=page.evaluate("""()=>({width:document.documentElement.scrollWidth, height:document.documentElement.scrollHeight,
   components:Array.from(document.querySelectorAll('header,nav,main,section,article,dialog,button,input,select,h1,h2,canvas,svg,table,[role=status],.card')).filter(e=>e.getClientRects().length).map(e=>{
    const s=getComputedStyle(e),r=e.getBoundingClientRect()
    return [e.id,e.nodeName,...[r.x,r.y,r.width,r.height].map(n=>Math.round(n*100)/100),s.fontFamily,s.fontSize,s.backgroundColor,s.color,s.padding,s.borderRadius,s.gap,s.boxShadow]})})""")
   assert not errors,errors
 click('modelReview')
 assert page.is_visible('#swapDialog')
 shoot('swap-dialog');page.keyboard.press('Escape')
 click('monitorBtn');page.select_option('#netSelect','testnet',force=True)
 click('readTab');shoot('loading')
 page.evaluate("modeTest='error'")
 click('balanceTab');click('ubWatch')
 assert page.is_visible('#ubDialog')
 shoot('lookup-dialog');click('ubCancel');click('readTab');page.clock.run_for(500)
 assert page.text_content('#netError')
 shoot('provider-error')
 click('homeTab');shoot('unverified',('Dark','Light','System','SystemLight'))
 click('connect');page.clock.run_for(150)
 assert page.is_visible('#accountMenu')
 shoot('wallet-connected')
 page.evaluate("modeTest='replay'")
 click('protocolSettings')
 assert page.is_visible('#settingsDialog')
 shoot('settings-dialog')
 page.set_input_files('#forgeManifest',os.environ['BALANCA_MANIFEST'])
 click('forgeVerify')
 for _ in range(68):
  page.clock.run_for(250)
  if page.text_content('#forgeStatus').startswith(('Verified at','Not verified')):break
 assert page.text_content('#forgeStatus').startswith('Verified at'),page.text_content('#forgeStatus')
 click('closeSettings')
 page.evaluate("modeTest='error'")
 for tab in ['home','balance','read','trade','risk','events']:
  click(tab+'Tab');page.clock.run_for(220)
  assert page.get_attribute('#'+tab+'Tab','aria-pressed')=='true'
  shoot(tab,('Dark','Light','System','SystemLight') if tab=='home' else ('Dark','Light'))
 page.evaluate("""()=>{TxReview.ask({title:'Review transaction',rows:{Action:'attestPosition',Network:'Elysium Testnet',Signer:'0x1212121212121212121212121212121212121212'},data:{method:'eth_sendTransaction',params:[{data:'0x1234'}]},expires:Date.now()+15000,valid:()=>true})}""")
 assert page.is_visible('#txReview')
 shoot('review-dialog')
 page.keyboard.press('Escape');page.close()
 print(w,h,'captured',len(geo),flush=True)
out=Path(sys.argv[1]);out.mkdir(exist_ok=True,parents=True)
geo={}
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv('CHROME'),args=['--disable-gpu','--disable-partial-raster','--disable-threaded-animation','--disable-threaded-scrolling','--run-all-compositor-stages-before-draw','--num-raster-threads=1'])
 for w,h in [(1920,1080),(1440,900),(768,1024),(390,844)]:capture(browser,w,h,out)
 browser.close()
(out/'geometry.json').write_text(json.dumps(geo,sort_keys=True))
if len(sys.argv)>2:
 from PIL import Image,ImageChops
 ref=Path(sys.argv[2]);before=json.loads((ref/'geometry.json').read_text())
 assert set(geo)==set(before)
 failures=[]
 for k in geo:
  a,b=[Image.open(path/(k+'.png')).convert('RGB') for path in [ref,out]]
  if a.size!=b.size or ImageChops.difference(a,b).getbbox() or geo[k]!=before[k]:failures.append(k)
 print('Images',len(geo),'differences',len(failures),failures)
 assert not failures
