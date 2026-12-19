"""Render isolated visual fixtures. Run per checkout, then compare with --compare.
python visual_regression.py path/to/checkout path/to/screenshots [testnet|mainnet]
python visual_regression.py --compare path/to/ref path/to/before path/to/after path/to/mainnet
Requires Chromium (CHROME), Playwright, Pillow and NumPy. No remote RPC or wallet.
"""
from pathlib import Path
import json,os,sys
from playwright.sync_api import sync_playwright
tabs=['home','balance','read','trade','risk','events']
sizes={'desktop':(1440,1000),'mobile':(390,844)}
selectors=['header','#deskNav','#deskNav button','#netSelect','#theme','#globalWallet','#monitor','.pairBar','h1','#summaryStrip','#workspace','#performance','#strategyPlot','#decision','#flow','#swapPreview','#unifiedBalance','#liveMonitor','#trading','#orderList','#orderTickets','#modelActivity','#protocolData','#protocolMetrics','#liveHedge','#positionPanel','#livePricing','#protocolHistory']
selectors += ['#deskStrategy .pairBar','#deskStrategy .pairBar h1','#deskSummaryStrip','#deskWorkspace','#deskPerformance','#deskStrategyPlot','#deskDecision','#deskFlow','#deskSwapPreview','#activityFeed','#marketSummary','#protocolSettings','#deskDonut','#donut','.ubHeading','.ubCards','#intel','#readGrid','#deskDecision h2','#decision h2','#modelActivity h2','#activityHeading','#deskPerformance h2','#performance h2','#settingsDialog']
def shoot(browser,project,outdir,env):
 target=Path(outdir);target.mkdir(exist_ok=True,parents=True)
 result={}
 for size,(w,h) in sizes.items():
  page=browser.new_page(viewport={'width':w,'height':h},reduced_motion='reduce',color_scheme='dark',locale='en-US')
  page.set_default_timeout(15000)
  errors=[]
  page.on('pageerror',lambda exc:errors.append(str(exc)))
  page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('file:') else r.abort())
  page.goto(Path(project,'index.html').resolve().as_uri())
  page.add_style_tag(content='html {scroll-behavior:auto !important} * {transition:none !important;animation:none !important}')
  for theme in ['Dark','Light','System','SystemLight']:
   page.emulate_media(color_scheme='light' if theme=='SystemLight' else 'dark')
   page.get_by_role('radio',name=theme.replace('SystemLight','System'),exact=True).check()
   page.wait_for_function("light=>document.body.classList.contains('light')===light",arg=theme in ('Light','SystemLight'))
   if page.is_visible('#monitorBtn'):page.click('button[data-env="'+env+'"]')
   for tab in tabs:
    page.click('#'+tab+'Tab')
    page.mouse.move(0,0)
    page.wait_for_function("t=>document.getElementById(t+'Tab').getAttribute('aria-pressed')==='true'",arg=tab)
    page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    key='-'.join([size,theme,tab])
    data=page.evaluate("""sels=>{
     let r={scrollY:window.scrollY,width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight}
     for(let s of sels){
      let e=[...document.querySelectorAll(s)].find(n=>n.getClientRects().length)
      if(!e)continue
      let a=e.getBoundingClientRect(),b=getComputedStyle(e)
      r[s]=[...[a.x,a.y,a.width,a.height].map(x=>Math.round(x)),b.color,b.backgroundColor,b.fontSize,b.fontFamily,b.borderRadius,b.padding,b.gap]
     }
     return r
    }""",arg=selectors)
    data['errors']=errors.copy()
    result[key]=data
    page.screenshot(path=str(target/(key+'.png')),animations='disabled',full_page=False)
    if errors:raise AssertionError((key,errors))
    if tab=='home' and size=='mobile':
     swap=page.locator('#deskSwapPreview' if '#deskSummaryStrip' in data else '#swapPreview')
     if swap.is_visible():
      swap.scroll_into_view_if_needed()
      page.screenshot(path=str(target/(key+'-swap.png')),animations='disabled')
      page.evaluate('window.scrollTo(0,0)')
    if tab=='events' and '#protocolSettings' in data:
     page.click('#protocolSettings')
     assert page.is_visible('#forgeManifest')
     assert page.evaluate('settingsDialog.scrollWidth<=settingsDialog.clientWidth')
     page.screenshot(path=str(target/(key+'-settings.png')),animations='disabled')
     page.keyboard.press('Escape')
     page.wait_for_selector('#settingsDialog',state='hidden')
   print(outdir,size,theme,'ready',flush=True)
  page.close()
 (target/'geometry.json').write_text(json.dumps(result,indent=1))
def compare(reference,before,after,mainnet):
 import numpy as np
 from PIL import Image
 directories=[reference,before,after,mainnet]
 data=[json.loads((d/'geometry.json').read_text()) for d in directories]
 keys={f'{size}-{theme}-{tab}' for size in sizes for theme in ('Light','Dark','System','SystemLight') for tab in tabs}
 assert all(set(g)==keys for g in data)
 results={}
 for key in sorted(keys):
  size,theme,tab=key.split('-')
  w,h=sizes[size]
  ref,old,now,main=[g[key] for g in data]
  for view in (ref,old,now,main):
   assert not view['errors'] and view['width']==w,(key,view['errors'],view['width'])
  assert '#protocolData' in old and '#protocolData' not in now and '#protocolData' not in main
  assert '#protocolSettings' in now and '#protocolSettings' in main
  if tab=='balance':
   assert '#marketSummary' not in now and '#deskStrategyPlot' not in now
  # Compare geometry, fonts, colors and spacing. The data sources and text differ.
  components={
   'home':['.pairBar','h1','#summaryStrip','#workspace','#performance','#strategyPlot','#flow','#decision','#swapPreview','#donut'],
   'balance':['#unifiedBalance','.ubHeading','.ubCards'],
   'read':['#intel','#readGrid'],
   'trade':['#trading','#orderList','#orderTickets'],
   'risk':['#decision','#decision h2','#flow','#strategyPlot'],
   'events':['#modelActivity','#modelActivity h2']
  }[tab]
  checks=[]
  for src in ['header','#deskNav','#theme','#globalWallet',*components]:
   dest={'#modelActivity':'#activityFeed','#modelActivity h2':'#activityHeading'}.get(src,src if src in now else '#desk'+src[1:2].upper()+src[2:])
   left,right=ref[src],now[dest]
   assert left[4:]==right[4:],(key,src,'CSS',left[4:],right[4:])
   # Compare document coordinates for content that scrolls under the sticky header.
   offset=0 if src in ['header','#deskNav','#theme','#globalWallet'] else now['scrollY']-ref['scrollY']
   if tab in ('read','events') and src in components:offset=0
   delta=[right[i]-left[i]+(offset if i==1 else 0) for i in range(4)]
   if src not in components:delta[1]=0  # mobile header leaves viewport on scroll
   assert max(map(abs,delta))<=1,(key,src,delta)
   checks.append([src,dest,delta])
  if tab!='trade':
   for src,dest,_ in checks:
    if src in components:
     assert now[dest][0:1]+now[dest][2:4]==main[dest][0:1]+main[dest][2:4],(key,dest,'parity')
  else:
   # Only Elysium Testnet has the original deployed limit order book.
   assert '#trading' not in main and '#swapPreview' in main and '#liveHedge' in main
  def read_image(d):
   arr=np.array(Image.open(d/(key+'.png')).convert('RGB'),dtype=np.int16)
   assert arr.shape==(h,w,3)
   return arr
  def changed(a,b):
   return round(100*np.count_nonzero(np.abs(a-b).max(axis=2)>8)/a.shape[0]/a.shape[1],4)
  original,current=read_image(reference),read_image(after)
  prior=read_image(before)
  # Use landmark-relative pixel windows. Include the whole visible account grid,
  # market monitor and order book intersection. Do not treat monetary values as goldens.
  src,dest,width,height={
   'home':('.pairBar','.pairBar',270 if size=='desktop' else 280,38 if size=='mobile' else 43),
   'balance':('#unifiedBalance','#unifiedBalance',w,620),
   'read':('#liveMonitor','#liveMonitor',w,730),
   'trade':('#trading','#trading',w,610),
   'risk':('#decision','#deskDecision',w,64),
   'events':('#modelActivity h2','#activityHeading',190,30)
  }[tab]
  def sample(arr,g,sel):
   x,y,sw,sh=g[sel][:4]
   if tab=='trade' and size=='desktop':y+=270
   return arr[y:y+height,x:x+min(width,sw)]
  a,b=sample(original,ref,src),sample(current,now,dest)
  assert a.size>0 and a.shape==b.shape,(key,a.shape,b.shape)
  region=changed(a,b)
  results[key]=dict(component_checks=checks,reference_region=src,compared_pixels=a.shape[0]*a.shape[1],
    region_changed_percent=region,full_reference_changed_percent=changed(original,current),
    before_changed_percent=changed(prior,current),regression_changed_percent=changed(original,prior))
 (after/'comparison.json').write_text(json.dumps(results,indent=1))
 for tab in tabs:
  subset=[v['region_changed_percent'] for k,v in results.items() if k.endswith('-'+tab)]
  print(tab,'max landmark pixel delta (%)',max(subset))
 assert all(v['region_changed_percent']<=1 for v in results.values()),'Unexpected visual difference'
 print('PASS',len(results),'screens and',sum(len(v['component_checks']) for v in results.values()),'geometry/style checks')
if __name__=='__main__':
 if sys.argv[1]=='--compare':
  compare(*[Path(d) for d in sys.argv[2:]])
 else:
  with sync_playwright() as pw:
   b=pw.chromium.launch(executable_path=os.getenv('CHROME'))
   try:shoot(b,sys.argv[1],sys.argv[2],sys.argv[3] if len(sys.argv)>3 else 'testnet')
   finally:b.close()
