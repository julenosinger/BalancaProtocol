"""Offline browser replay. No EVM traffic leaves this test or reaches an actual wallet."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright

if not os.getenv('RPC_CAPTURE') or not os.getenv('BALANCA_MANIFEST'):
    print('SKIP provide RPC_CAPTURE and BALANCA_MANIFEST')
    raise SystemExit
file=Path(os.environ['BALANCA_MANIFEST']).resolve()
rows={}
def key(x):
    return json.dumps([x['method'],x.get('params',[])])
for qs,rs in json.loads(Path(os.environ['RPC_CAPTURE']).read_text()):
    for x in qs if isinstance(qs,list) else [qs]:
        row=next((r for r in (rs if isinstance(rs,list) else [rs]) if r.get('id')==x['id']),{})
        if 'result' in row:
            rows[key(x)]=row['result']
owner='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
# Replay either side of the finalized rotation. The wrong signer must still be refused.
height=int(rows[json.dumps(['eth_getBlockByNumber',['latest',False]])]['number'],16)
guardian='0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12'
witness='0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4' if height>=37511787 else guardian
reconciler='0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383'
hash_='0x'+'cd'*32
faults=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROME'))
    page=browser.new_page()
    page.on('dialog',lambda d:(faults.append(d.message),d.dismiss()))
    page.on('pageerror',lambda e:faults.append(str(e)))
    page.route('https://**/*',lambda r:r.abort())
    page.add_init_script("""window.account='%s';window.sent=0;window.events={};window.choice='reject'
    window.ethereum={on:(k,f)=>events[k]=f,removeListener:k=>delete events[k],request:async({method})=>{
      if(method==='eth_accounts'||method==='eth_requestAccounts')return [window.account]
      if(method==='eth_chainId')return '0x185d9'
      if(method==='eth_getTransactionCount')return '0x2'
      if(method==='eth_sendTransaction'){
        window.sent++
        if(choice==='pending')return '%s'
        throw Object.assign(Error(choice),{code:choice==='reject'?4001:-1})
      }
      throw Error(method)
    }}

    window.offset=0;const clock=Date.now;Date.now=()=>clock()+window.offset
    window.fetch=async(url,config)=>{
      if(!config?.body)return Response.json({error:'No index'},{status:404})
      const x=JSON.parse(config.body)
      if(x.type==='openOrders')return Response.json([])
      if(x.type==='clearinghouseState')return Response.json({time:Date.now()-1000,assetPositions:[],marginSummary:{accountValue:'0',totalMarginUsed:'0'}})
      if(x.type)return Response.json({})
      if(!window.replay||!url.includes('testnet-rpc.elysium'))throw Error('offline')
      if(window.offline)return new Response('',{status:503})
      function one(t){
        const k=JSON.stringify([t.method,t.params])
        let v=window.replay[k]
        if(t.method==='eth_call'&&t.params[1]==='latest')v=window.replay[JSON.stringify([t.method,[t.params[0],window.replay[JSON.stringify(['eth_getBlockByNumber',['latest',false]])].number]])]
        if(t.method==='eth_getBlockByNumber'&&t.params[0]==='latest')v={...v,timestamp:'0x'+Math.floor(Date.now()/1000).toString(16)}
        if(t.method==='eth_getTransactionCount')v='0x2'
        if(t.method==='eth_getBalance')v='0x0'
        if(t.method==='eth_estimateGas')v='0x12345'
        if(t.method==='eth_getTransactionReceipt'&&t.params[0]==='%s')v=null
        if(t.method==='eth_call'&&t.params[0].from)v='0x'
        if(v===undefined)throw Error('Missing fixture '+k.slice(0,100))
        return {jsonrpc:'2.0',id:t.id,result:v}
      }
      return Response.json(Array.isArray(x)?x.map(one):one(x))
    }"""%(owner,hash_,hash_))
    def act(id):
        if id not in ('witnessPosition','confirmPosition'):
            page.evaluate('id=>document.getElementById(id).onclick()',id)
        else:
            page.evaluate('id=>{window.done=false;document.getElementById(id).onclick().finally(()=>window.done=true)}',id)
            page.wait_for_function('window.done||!txConfirm.hidden',timeout=60000)
            if not page.evaluate('window.done'):
                if page.is_visible('#txReview input'):
                    page.click('#txCancel')
                else:
                    assert 'attestPosition' in page.inner_text('#txReview')
                    if page.evaluate("choice==='expire'"):
                        page.evaluate('offset+=17000')
                        page.wait_for_function('txConfirm.disabled')
                        assert 'expired' in page.inner_text('#txClock')
                        assert page.evaluate('sent')==0
                        page.click('#txRenew')
                        page.wait_for_function('!txConfirm.hidden&&!txConfirm.disabled',timeout=60000)
                        assert page.evaluate('sent')==0
                        page.keyboard.press('Escape')
                    else:
                        page.click('#txConfirm')
            page.wait_for_function('window.done',timeout=60000)
            if page.is_visible('#txReview'):
                print(page.inner_text('#txReview [role=status]')[:140])
                page.click('#txCancel')
        return page.text_content('#protocolAction')
    def switch(address):
        page.evaluate('async a=>{window.account=a;await events.accountsChanged([a])}',address)
        assert 'Historical snapshot' in page.text_content('#protocolSource')
        assert page.text_content('#protocolMetrics')
    page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
    page.evaluate('a=>window.replay=a',{json.dumps(json.loads(k),separators=(',',':')):v for k,v in rows.items()})
    page.click('#monitorBtn')
    page.select_option('#netSelect','testnet')
    act('connect')
    page.set_input_files('#forgeManifest',file)
    act('forgeVerify')
    assert 'Verified at' in page.text_content('#forgeStatus'),page.text_content('#forgeStatus')
    page.click('#riskTab')
    switch(reconciler)
    assert 'Required signer' in act('witnessPosition'),page.text_content('#protocolAction')
    if witness!=guardian:
        switch(guardian)
        assert 'Required signer '+witness in act('witnessPosition')
        assert page.evaluate('sent')==0
    switch(witness)
    page.evaluate("choice='expire'")
    assert 'Cancelled' in act('witnessPosition'),page.text_content('#protocolAction')
    assert page.evaluate('sent')==0
    page.evaluate("choice='reject'")
    assert 'reject' in act('witnessPosition'),page.text_content('#protocolAction')
    page.evaluate("choice='unknown'")
    assert 'unknown' in act('witnessPosition'),page.text_content('#protocolAction')
    assert 'uncertain' in act('witnessPosition')
    assert page.evaluate('sent')==2
    # Independent pending and delayed-receipt scenario in a disposable store.
    page.evaluate("""()=>{for(const key of Object.keys(localStorage))if(localStorage[key]==='uncertain')localStorage.setItem(key,'%s')}"""%hash_)
    assert 'pending' in act('witnessPosition')
    assert page.evaluate('sent')==2
    switch(reconciler)
    assert 'Missing or expired Witness' in act('confirmPosition')
    page.evaluate('window.offline=true')
    act('forgeVerify')
    assert 'Historical snapshot' in page.text_content('#protocolSource')
    assert page.text_content('#protocolMetrics')
    assert not faults,faults
    print('PASS simulated switch, expiry, rejection, interrupted submission, delayed receipt, no automatic resend and preserved history')
    browser.close()
