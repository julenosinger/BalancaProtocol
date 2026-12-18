"""Offline UI fixtures. Optional --live uses only a public burn address via a stub wallet."""
import os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

wallet = """
window.identity='0x000000000000000000000000000000000000dead'
window.calls=[]
window.handlers={}
window.ethereum={
 on(k,f){handlers[k]=f}, removeListener(k,f){if(handlers[k]===f)delete handlers[k]},
 async request({method}){
  calls.push(method)
  if(method==='eth_chainId')return document.body.dataset.env==='mainnet'?'0x1863d':'0x185d9'
  if(method==='eth_requestAccounts'||method==='eth_accounts')return [identity]
  throw Error('Unexpected wallet call')
 }
}
"""
fixture = """
window.kind='normal'
window.balanceCalls=[]
window.fetch=async (url,opts)=>{
 const input=JSON.parse(opts.body)
 const reply=data=>({ok:true,json:async()=>data})
 if(!Array.isArray(input)&&!input.sources&&input.type!=='clearinghouseState')return {ok:false,status:503}
 balanceCalls.push(url)
 const test=url.includes('testnet')
 if(test!==(document.body.dataset.env==='testnet'))throw Error('Wrong chain')
 const zero=kind==='zero', now=Date.now()
 if(input.sources){
   const balances=input.sources.map(s=>({...s,balance:zero?'0':({19:'12000',26:'6800',6:'6000'}[s.domain]||'0'),pendingBatch:'0'}))
   if(kind==='partial')balances.pop()
   if(kind==='late')await new Promise(r=>window.release=r)
   return reply({token:'USDC',balances})
 }
 if(input.type){
   if(kind==='offline')throw TypeError('CORS')
   return reply({time:now,marginSummary:{accountValue:zero?'0':'12750',totalMarginUsed:zero?'0':'4500'},withdrawable:zero?'0':'8250',
     assetPositions:zero?[]:[{type:'oneWay',position:{coin:'HYPE',szi:'-8',positionValue:'400'}}]})
 }
 const e=url.includes('elysium'),word=n=>BigInt(n).toString(16).padStart(64,'0')
 return reply(input.map(req=>{
   let result
   const [arg]=req.params
   switch(req.method){
    case 'eth_chainId':result='0x'+(e?(test?99801:99901):(test?998:999)).toString(16);break
    case 'eth_getBlockByNumber':result={number:'0x1a3',timestamp:'0x'+(Math.floor(now/1000)-(kind==='stale'?40:0)).toString(16)};break
    case 'eth_getCode':result='0x6001';break
    case 'eth_getBalance':result='0x'+(zero?0n:e?12400000000000000000n:8200000000000000000n).toString(16);break
    case 'eth_call':{
     const wrap=/^0x(cd57|ba87)/i.test(arg.to)
     if(arg.data==='0x313ce567')result='0x'+word(wrap?18:6)
     else if(arg.data==='0x95d89b41')result='0x'+word(32)+word(wrap?5:4)+(wrap?'5748595045':'55534443').padEnd(64,'0')
     else result='0x'+word(zero?0n:wrap?180000000000000000000n:e?8450000000n:3200000000n)
     break
    }
    default:throw Error(req.method)
   }
   return {id:req.id,result,jsonrpc:'2.0'}
 }).reverse())
}
"""
def check(browser,width,theme,env,live):
    page=browser.new_page(viewport={'width':width,'height':1000},ignore_https_errors=live)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(45000 if live else 5000)
    page.add_init_script(wallet if live else wallet+fixture)
    page.goto(os.getenv('PREVIEW',Path(__file__).with_name('index.html').resolve().as_uri()),timeout=60000)
    page.get_by_role('radio',name=theme).check()
    page.click('button[data-env='+env+']')
    page.click('#balanceTab')
    assert page.is_disabled('#ubRefresh')
    assert page.inner_text('#ubGateway')=='—'
    page.click('#connect')
    assert page.is_hidden('#connect')
    if not live:assert page.evaluate('balanceCalls.length')==0
    def read(mode):
        if not live:page.evaluate('k=>window.kind=k',mode)
        page.click('#ubRefresh')
        page.locator('#ubRefresh:enabled').wait_for()
    read('normal')
    print(width,theme,env,page.inner_text('#ubStatus'),flush=True)
    if live:
        for k in ['Gateway','Elysium','Hyper','Core']:print(k,page.inner_text('#ub'+k+'State'),flush=True)
        assert '4 of 4' in page.inner_text('#ubStatus')
    else:
        assert page.inner_text('#ubGateway')=='24,800.00 USDC'
        assert page.inner_text('#ubElysium')=='8,450.00 USDC'
        assert page.inner_text('#ubHyper')=='3,200.00 USDC'
        assert page.inner_text('#ubExposure')=='400.00 USD'
        assert page.locator('#ubSegments span').all_text_contents()==['48.4%','27.4%','24.2%']
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        if os.getenv('CAPTURE'):page.screenshot(path='/tmp/balance'+str(width)+theme+'.png',full_page=True)
        page.click('#ubExpand')
        assert page.locator('#ubDomains tr:visible').count()==12
        page.click('#ubPositionCount')
        assert 'Short' in page.inner_text('#ubPositions')
        read('partial')
        assert page.inner_text('#ubGateway')=='Incomplete'
        assert page.locator('#ubSegments span').count()==0
        read('zero')
        assert page.inner_text('#ubGateway')=='0.00 USDC'
        assert page.is_visible('#ubEmpty')
        read('offline')
        assert 'Unavailable' in page.inner_text('#ubCoreState')
        assert page.inner_text('#ubCoreEquity')=='—'
        read('stale')
        assert page.inner_text('#ubElysium')=='—'
        assert page.inner_text('#ubHyper')=='—'
        page.evaluate("window.kind='late'")
        page.click('#ubRefresh')
        page.wait_for_function("()=>!!window.release")
        page.evaluate("identity='0x'+'b'.repeat(40);handlers.accountsChanged();release()")
        page.locator('#ubRefresh:enabled').wait_for()
        assert page.inner_text('#ubGateway')=='—'
        assert page.locator('#ubDomains tr').count()==0
        assert len(set(page.evaluate('balanceCalls')))==4
    page.click('#homeTab')
    assert page.is_hidden('#unifiedBalance')
    assert page.inner_text('#ubGateway')=='—'
    page.click('#balanceTab')
    if not live:
        page.evaluate('window.release=null')
        page.click('#ubRefresh')
        page.wait_for_function('()=>!!window.release')
    page.select_option('#netSelect','testnet' if env=='mainnet' else 'mainnet')
    if not live:
        page.evaluate('release()')
        assert page.locator('#ubDomains tr').count()==0
        assert page.inner_text('#ubGateway')=='—'
    assert page.is_hidden('#unifiedBalance') and page.is_visible('#connect')
    assert page.evaluate("calls.every(x=>['eth_accounts','eth_requestAccounts','eth_chainId'].includes(x))")
    assert not errors,errors
    page.close()

if __name__=="__main__":
  with sync_playwright() as p:
    live='--live' in sys.argv
    opts={'executable_path':os.getenv('CHROME')}
    if live and os.getenv('HTTPS_PROXY'):opts['proxy']={'server':os.environ['HTTPS_PROXY']}
    b=p.chromium.launch(**opts)
    if live:
        for env in ['mainnet','testnet']:check(b,1366,'Dark',env,True)
    else:
        for width in (1586,820,360):
            for theme in ('Dark','Light','System'):
                check(b,width,theme,'mainnet' if theme=='Light' else 'testnet',False)
    b.close()
