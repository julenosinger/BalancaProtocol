"""Optional Playwright regression check. Uses synthetic RPC, order books and wallet only."""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

fixture = """
window.walletCalls = []
window.reads = []
window.ethereum = {
  on(){}, removeListener(){},
  async request({method}){
    walletCalls.push(method)
    if(method==='eth_chainId')return '0x1863d'
    if(method==='eth_requestAccounts')return ['0x'+'a'.repeat(40)]
    throw Error(method)
  }
}
window.fetch = async (url,options)=>{
  const req=JSON.parse(options.body)
  const test=url.includes('testnet')
  const chain=test?99801:99901
  reads.push([chain,req.method||req.type])
  const json=data=>({ok:true,json:async()=>data})
  if(req.type==='l2Book'){
    // Ignore cancellation deliberately to exercise late-response protection.
    if(test && window.delay)await new Promise(resolve=>window.release=resolve)
    const mid=test?100:200
    return json({time:Date.now(),coin:req.coin,levels:[[{px:String(mid-1),sz:'5'}],[{px:String(mid+1),sz:'5'}]]})
  }
  const hex=n=>'0x'+n.toString(16)
  let result
  switch(req.method){
    case 'eth_chainId':result=hex(chain);break
    case 'eth_getBlockByNumber':result={number:'0x123',timestamp:hex(Math.floor(Date.now()/1000))};break
    case 'eth_call':
      const n={'0xa3b1b31d':291,'0xd127f54a':chain,'0x051038f2':116}[req.params[0].data]
      result='0x'+n.toString(16).padStart(64,'0');break
    case 'eth_getBalance':result=hex(10n**18n);break
    default:throw Error(req.method)
  }
  return json({jsonrpc:'2.0',id:req.id,result})
}
"""

def check(browser, width, theme):
    page = browser.new_page(viewport={"width":width,"height":850})
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror",lambda error: errors.append(str(error)))
    page.add_init_script(fixture)
    path = Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).with_name('index.html')
    page.goto(path.resolve().as_uri())
    page.get_by_role("radio",name=theme).check()
    assert page.evaluate("document.body.classList.contains('light')") == (theme=='Light')
    assert page.evaluate('reads.length===0')
    def enter(env):
        if page.is_visible('#netSelect'):
            page.select_option('#netSelect',env)
        else:
            page.click(f'button[data-env="{env}"]')
        assert page.inner_text('#mode') == env.upper()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.select_option('#pair','BTC')
    page.click('#buy')
    assert page.inner_text('#modelRatio')=='80%'
    assert page.inner_text('#modelExposure')=='2.00 HYPE'
    assert page.locator('#poolMini text').count()==0
    page.click('#liquidityMode button:first-child')
    assert page.inner_text('#modelRatio')=='100%'
    page.click('#liquidityMode button:last-child')
    page.fill('#modelAmount','11')
    assert page.is_disabled('#modelReview')
    page.fill('#modelAmount','10')
    page.click('#modelReview')
    assert page.is_visible('#swapDialog')
    page.keyboard.press('Escape')
    page.click('#decisionMore')
    assert page.is_visible('#decisionDetail')
    assert page.is_visible('#modelActivity')
    assert page.locator('#modelEvents tr').count()==12
    page.evaluate('window.delay=true')
    enter('testnet')
    page.wait_for_function('()=>!!window.release')
    assert page.is_hidden('#strategy') and page.is_visible('#deskStrategy') and page.is_visible('#protocolSettings') and not page.locator('#protocolData').count()
    page.click('#riskTab')
    assert 'Risk' in page.inner_text('#protocolTitle')
    page.click('#eventsTab')
    assert 'Activity' in page.inner_text('#protocolTitle')
    page.click('#readTab')
    page.check('#autoRead')
    enter('mainnet')
    assert not page.is_checked('#autoRead')
    assert '99901' in page.inner_text('#networkId')
    page.evaluate('window.release()')
    page.wait_for_function("()=>document.querySelector('#midpoint').textContent==='$200.00'")
    assert page.inner_text('#badge')=='ArbSys verified'
    page.click('#tradeTab')
    assert page.is_hidden('#trading') and page.is_visible('#swapPreview')
    page.click('#connect')
    assert page.is_hidden('#connect') and page.is_visible('#accountMenu')
    assert page.inner_text('#balance')=='1.000000 HYPE'
    page.evaluate('window.delay=false')
    enter('testnet')
    assert page.inner_text('#midpoint')=='$100.00'
    assert page.inner_text('#balance')=='—' and not page.inner_text('#address')
    assert page.inner_text('#walletState')=='Disconnected'
    page.click('#connect')
    assert 'Wrong network' in page.inner_text('#walletState')
    assert page.evaluate("reads.filter(r=>r[1]==='eth_getBalance')")==[[99901,'eth_getBalance']]
    assert page.evaluate('walletCalls')==['eth_requestAccounts','eth_chainId']*2
    enter('simulation')
    assert page.evaluate("m.events.length===1 && m.spec.base==='BTC' && !playing")
    enter('mainnet')
    page.reload()
    assert page.inner_text('#mode')=='SIMULATION' and page.evaluate('reads.length===0')
    assert page.get_by_role("radio",name=theme).is_checked()
    page.get_by_role("radio",name="Light").check()
    page.get_by_role("radio",name="Light").press("ArrowRight")
    assert page.get_by_role("radio",name="System").is_checked()
    for preference in ("light","dark"):
        page.emulate_media(color_scheme=preference)
        page.wait_for_function("light=>document.body.classList.contains('light')===light",arg=preference=="light")
    page.evaluate('''void (window.ethereum.request=async ({method})=>{
      walletCalls.push(method)
      if(method==='eth_chainId')return '0x185d9'
      if(['eth_accounts','eth_requestAccounts'].includes(method))return ['0x'+'b'.repeat(40)]
      throw Error(method)
    })''')
    enter('testnet')
    page.click('#connect')
    page.click('#readTab')
    page.click('#homeTab')
    assert page.is_hidden('#connect')
    enter('simulation')
    enter('testnet')
    assert page.is_hidden('#connect') and '0xbbbb' in page.inner_text('#accountMenu')
    assert page.evaluate("walletCalls.filter(m=>m==='eth_requestAccounts').length")==1
    page.click('#accountMenu')
    page.click('#unlink')
    enter('simulation')
    enter('testnet')
    assert page.is_visible('#connect')
    assert not errors, errors
    page.close()
    print(width,theme,'passed')

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROME'))
    for size in (360,820,1366):
        for mode in ('Light','Dark'):
            check(browser,size,mode)
    browser.close()
