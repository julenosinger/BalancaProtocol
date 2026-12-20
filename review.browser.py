"""Isolated browser tests. No network, wallet extension or financial signatures."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as engine:
    browser=engine.chromium.launch(executable_path=os.getenv('CHROME'))
    page=browser.new_page()
    faults=[]
    page.on('dialog',lambda d:(faults.append(d.message),d.dismiss()))
    page.on('pageerror',lambda e:faults.append(str(e)))
    page.route('https://**/*',lambda r:r.abort())
    page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
    page.evaluate("""()=>{
      window.calls=0
      window.ethereum={request:async req=>{
        calls++
        if(choice==='missing')return null
        if(choice==='late')return new Promise(resolve=>window.release=()=>resolve('0x'+'ab'.repeat(32)))
        throw Object.assign(Error(String(choice)),{code:choice})
      }}
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>window.copied=s}})
      window.openReview=async mode=>{
        window.choice=mode
        const provider=window.ethereum
        const payload={method:'eth_sendTransaction',params:[{data:'0x1234'}]}
        if(!await TxReview.ask({title:'Review transaction',rows:{Action:'Test',Signer:'0x'+'12'.repeat(20)},data:payload,
          expires:Date.now()+15000,valid:()=>window.ethereum===provider}))return
        try{TxReview.finish('Submitted · '+await TxReview.handoff(provider,payload))}
        catch(e){TxReview.failure(e)}
      }
    }""")
    def show(mode):
        page.evaluate("mode=>{openReview(mode)}",mode)
    for size in (375,768,1440):
        page.set_viewport_size({'width':size,'height':700})
        for light in (True,False):
            page.evaluate("b=>document.body.classList.toggle('light',b)",light)
            show('cancel')
            assert page.evaluate('txReview.scrollWidth<=txReview.clientWidth')
            page.click('#txReview summary')
            page.click('#txCopy')
            assert page.evaluate("JSON.parse(copied).params[0].data")== '0x1234'
            page.keyboard.press('Escape')
            assert not page.is_visible('#txReview')
    show('replace')
    page.evaluate('window.ethereum={...window.ethereum}')
    page.wait_for_function("txCancel.textContent==='Close'")
    page.click('#txCancel')
    assert page.evaluate('calls')==0
    for index,(mode,expected) in enumerate([(4001,'User rejected'),(-32002,'already pending'),('insufficient funds','Insufficient balance'),('missing','Submission uncertain'),('late','timeout')]):
        show(mode)
        page.evaluate("""()=>{
         const native=setTimeout
         window.setTimeout=(fn,ms,...args)=>native(fn,ms===45000?10:ms,...args)
         txConfirm.click();txConfirm.click()
        }""")
        page.wait_for_function("s=>txReview.innerText.includes(s)",arg=expected)
        if mode=='late':
            assert 'Submitted' not in page.inner_text('#txReview')
            page.evaluate("release()")
            page.wait_for_function("txReview.innerText.includes('Submitted')")
        assert page.evaluate('calls')==index+1
        page.click('#txCancel')
    assert not faults,faults
    print('PASS modal, copy, mobile/tablet/desktop, themes, Escape, provider change, 4001, -32002, gas, missing hash, timeout, delayed hash, double click')
    browser.close()
