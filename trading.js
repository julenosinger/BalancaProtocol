// ArcSwapAMM on Elysium Testnet. Static ABI words only. Never use simulator prices here.
const Trading=(()=>{
 const book='0x75F07B1b21389D51cD2b357107c1C79DE7b1180f'
 const A='0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234'
 const B='0x7D29d8047B905000459c0E80c34a26CeedcB47b2'
 const collector='0x01de545e8fea5ecaab78ec2c09e6d98117f7687d'
 const runtime='5924a455f3ffceaa330ce4400d4f0f16795bd3970790116471687536523be40d'
 const max=(1n<<128n)-1n, unit=10n**18n
 function check(ok,msg){if(!ok)throw Error(msg)}
 function parse(text,decimals){
   const s=text.trim().replace(',','.')
   check(/^\d{1,39}(\.\d+)?$/.test(s),'Enter a positive decimal amount.')
   const [whole,frac='']=s.split('.')
   check(frac.length<=decimals,'Use at most '+decimals+' decimal places.')
   const n=BigInt(whole+frac.padEnd(decimals,'0'))
   check(n>0n&&n<=max,'Amount outside contract limits.')
   return n
 }
 function fmt(n,d=18){
   const digits=n.toString().padStart(d+1,'0')
   return digits.slice(0,-d)+'.'+(digits.slice(-d).replace(/0+$/,'')||'00')
 }
 function quote(amount,price){
   const gross=(amount*price+unit-1n)/unit
   const fee=(gross*30n+9999n)/10000n
   check(gross>fee,'Amount too small after rounding the fee.')
   return {gross,fee,net:gross-fee}
 }
 function encode(selector,...values){
   return '0x'+selector+values.map(v=>{
     const n=BigInt(v)
     check(n>=0n&&n<1n<<256n,'Invalid ABI value')
     return n.toString(16).padStart(64,'0')
   }).join('')
 }
 function decode(raw,size=1){
   check(typeof raw==='string'&&raw.length===2+size*64&&/^0x[0-9a-f]+$/i.test(raw),'Invalid contract response')
   return raw.slice(2).match(/.{64}/g).map(word=>BigInt('0x'+word))
 }
 async function verify(call){
   check(BigInt(await call('eth_chainId',[]))===99801n,'Wrong RPC chain')
   const code=await call('eth_getCode',[book,'latest'])
   check(/^0x[0-9a-f]{7962}$/i.test(code),'Missing or unexpected contract')
   const bytes=Uint8Array.from(code.slice(2).match(/../g),v=>parseInt(v,16))
   const digest=await crypto.subtle.digest('SHA-256',bytes)
   check(Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')===runtime,'Unexpected contract bytecode')
 }
 function mount(network){
   const $=id=>document.getElementById(id)
   const put=(id,value)=>$(id).textContent=value
   const link=network.explorer
   $('bookLink').href=link+'/address/'+book
   const fields=['sellAmount','sellPrice','buyId','buyAmount']
   let current=null, locked=false
   const pending=new Map()
   function valid(s){
     check(s&&s===current&&!s.stop.signal.aborted&&document.body.dataset.env==='testnet'&&!$('trading').hidden,'Trading session changed')
   }
   function api(s){
     return async(method,params)=>{
       valid(s)
       // Retry only public RPC reads. Wallet requests are never replayed.
       let result
       try{result=await network.rpc(method,params,s.stop.signal)}
       catch(e){
         valid(s)
         if(e.temporary||e.name!=='AbortError'&&!/HTTP 429|RPC busy/.test(e.message))throw e
         await new Promise(resolve=>setTimeout(resolve,1500))
         valid(s)
         result=await network.rpc(method,params,s.stop.signal)
       }
       valid(s)
       return result
     }
   }
   const call=(s,to,data,block='latest')=>api(s)('eth_call',[{to,data},block])
   async function order(s,id,block){
     const [maker,left,price]=decode(await call(s,book,encode('a85c38ef',id),block),3)
     check(maker>0n&&maker<1n<<160n&&left<=max&&price>0n&&price<=max,'Invalid order')
     return {id,maker:'0x'+maker.toString(16).padStart(40,'0'),left,price}
   }
   function describe(q){
     return 'Gross '+fmt(q.gross,6)+' USDC\nSeller fee '+fmt(q.fee,6)+' USDC\nSeller receives '+fmt(q.net,6)+' USDC'
   }
   function ticket(s,kind,id){
     if(kind==='sell'){
       const amount=parse($('sellAmount').value,18),price=parse($('sellPrice').value,6)
       const q=quote(amount,price)
       return {token:A,need:amount,data:encode('79109baa',amount,price),
         summary:'Sell '+fmt(amount)+' WHYPE at '+fmt(price,6)+' USDC each\n'+describe(q)+' (single fill)'}
     }
     const row=s.rows.find(r=>r.id===id)
     check(row?.left>0n,'Select an open order.')
     if(kind==='cancel'){
       check(row.maker===s.address,'Only the seller can cancel.')
       return {row,data:encode('514fcac7',id),summary:'Cancel #'+id+' · Return remaining WHYPE (currently '+fmt(row.left)+')'}
     }
     check(row.maker!==s.address,'Cannot buy your own order.')
     const amount=parse($('buyAmount').value,18)
     check(amount<=row.left,'Amount exceeds remaining WHYPE.')
     const q=quote(amount,row.price)
     if(amount<row.left){
       check((row.left-amount)*row.price>unit,'This leaves an unfillable remainder. Change the amount or fill in full.')
     }
     const debit=s.address===collector?q.net:q.gross
     return {row,amount,q,need:debit,token:B,summary:'Buy '+fmt(amount)+' WHYPE from #'+id+
       '\nMaximum payment '+fmt(q.gross,6)+' USDC\n'+describe(q)+(debit!==q.gross?'\nCollector debit '+fmt(debit,6)+' USDC':'')}
   }
   function preview(s){
     for(const kind of ['sell','buy']){
       try{put(kind+'Preview',ticket(s,kind,s.selected).summary)}
       catch(e){put(kind+'Preview',e.message)}
     }
   }
   function discard(s){
     s.review=null
     $('tradeReview').hidden=true
     put('reviewText','')
   }
   function buttons(s){
     const disabled=locked||s.loading||!s.ready||!s.address||pending.has(s.address)
     $('sellReview').disabled=disabled
     $('buyReview').disabled=disabled||s.selected==null
     $('signTrade').disabled=disabled||!s.review
     $('syncBook').disabled=locked||s.loading
     $('older').disabled=locked||s.loading||!s.ready||s.offset+5n>=s.total
     $('newer').disabled=locked||s.loading||!s.offset
     fields.forEach(id=>$(id).disabled=locked)
     $('backTrade').disabled=locked
     for(const btn of $('chainOrders').querySelectorAll('button'))btn.disabled=disabled
   }
   function render(s){
     const list=$('chainOrders')
     list.replaceChildren()
     for(const row of s.rows){
       const tr=list.insertRow(),own=row.maker===s.address
       for(const value of ['#'+row.id,own?'You':row.maker.slice(0,6)+'…'+row.maker.slice(-4),fmt(row.price,6),fmt(row.left)])
         tr.insertCell().textContent=value
       tr.cells[1].title=row.maker
       const cell=tr.insertCell()
       if(!row.left){cell.textContent='Closed';continue}
       const btn=document.createElement('button')
       btn.textContent=own?'Cancel':'Buy'
       btn.onclick=()=>{
         if(own)return review('cancel',row.id)
         discard(s)
         s.selected=row.id
         $('buyId').value='#'+row.id+' · '+fmt(row.price,6)+' USDC'
         $('buyAmount').value=fmt(row.left)
         preview(s);buttons(s);$('buyAmount').focus()
       }
       cell.append(btn)
     }
     put('orderRange',s.ready?s.total+' orders · Newest first':'—')
   }
   function error(e){
     return e.code===4001?'Wallet request declined.':e.name==='AbortError'?'Request timed out. Refresh and retry.':e.message
   }
   async function refresh(s){
     if(s!==current||s.loading)return
     s.loading=true;s.ready=false;s.rows=[]
     discard(s);buttons(s);render(s)
     put('balance','—');put('tradeA','—');put('tradeB','—');put('bookState','Checking the Elysium contract…')
     try{
       const rpc=api(s)
       await verify(rpc)
       const block=await rpc('eth_blockNumber',[])
       check(/^0x[0-9a-f]+$/i.test(block),'Invalid block')
       const [total]=decode(await call(s,book,'0xbe8acd3f',block))
       s.total=total
       if(s.offset>=total)s.offset=0n
       if(s.address){
         const gas=await rpc('eth_getBalance',[s.address,block])
         check(/^0x[0-9a-f]{1,64}$/i.test(gas),'Invalid HYPE balance')
         put('balance',fmt(BigInt(gas))+' HYPE')
         const balances=await Promise.all([A,B].map(async token=>decode(await call(s,token,encode('70a08231',s.address),block))[0]))
         valid(s)
         put('tradeA',fmt(balances[0]));put('tradeB',fmt(balances[1],6))
       }
       const ids=[]
       for(let i=total-s.offset;i>0n&&ids.length<5;i--)ids.push(i-1n)
       const rows=[]
       for(let i=0;i<ids.length;i+=2)rows.push(...await Promise.all(ids.slice(i,i+2).map(id=>order(s,id,block))))
       valid(s)
       s.rows=rows;s.ready=true
       if(!rows.some(r=>r.id===s.selected&&r.left&&r.maker!==s.address)){
         s.selected=null;$('buyId').value=$('buyAmount').value=''
       }
       render(s);preview(s)
       put('bookState','Block '+BigInt(block)+(total?' · Snapshot':' · No orders yet.')+(s.address?'':' · Connect to trade.'))
     }catch(e){if(current===s)put('bookState','Trading unavailable · '+error(e))}
     finally{if(current===s){s.loading=false;buttons(s)}}
   }
   async function prepare(s,kind,id){
     const t=ticket(s,kind,id)
     if(t.row){
       const fresh=await order(s,id,'latest')
       check(fresh.left===t.row.left&&fresh.price===t.row.price&&fresh.maker===t.row.maker,'Order changed. Refresh orders.')
     }
     if(kind==='buy'){
       const [gross,fee,net]=decode(await call(s,book,encode('f325beda',id,t.amount)),3)
       check(gross===t.q.gross&&fee===t.q.fee&&net===t.q.net,'Quote mismatch. Refresh orders.')
     }
     if(t.token){
       const [balance,allowance]=await Promise.all([encode('70a08231',s.address),encode('dd62ed3e',s.address,book)]
         .map(async data=>decode(await call(s,t.token,data))[0]))
       const symbol=t.token===A?'WHYPE':'USDC'
       check(balance>=t.need,'Insufficient '+symbol+' balance.')
       if(allowance<t.need){
         const value=allowance?0n:t.need
         return {to:t.token,data:encode('095ea7b3',book,value),approval:true,
           summary:(allowance?'Reset existing '+symbol+' approval to zero before increasing it.':'Approve '+fmt(value,t.token===A?18:6)+' '+symbol)+
           '\nSpender '+book+'\nApproval only. Review your order again after confirmation.'}
       }
     }
     return {to:book,data:t.data,summary:t.summary,amount:t.amount,gross:t.q?.gross}
   }
   async function run(work){
     const s=current
     if(!s?.address||!s.ready||locked||s.loading||pending.has(s.address))return
     locked=true;buttons(s)
     try{
       put('tradeStatus','Checking transaction…')
       await work(s)
     }catch(e){
       if(s===current){
         discard(s);put('tradeStatus',error(e));$('tradeStatus').scrollIntoView({block:'center'})
       }
     }finally{locked=false;if(current)buttons(current)}
   }
   function review(kind,id){
     return run(async s=>{
       discard(s)
       const tx=await prepare(s,kind,id)
       valid(s)
       s.review={kind,id,tx,expires:Date.now()+90000}
       put('reviewText','Elysium Testnet · 99801\nFrom '+s.address+'\n'+tx.summary+'\nContract '+tx.to)
       put('tradeStatus','Review the details before signing. Network gas is extra.')
       $('tradeReview').hidden=false
       $('tradeReview').scrollIntoView({block:'center'})
     })
   }
   function history(s,record){
     const line=document.createElement('p'),a=document.createElement('a')
     a.href=link+'/tx/'+record.hash;a.target='_blank';a.rel='noopener'
     a.textContent=record.hash.slice(0,10)+'… ↗'
     line.append(record.label+' · ',a)
     if(s===current)$('tradeHistory').prepend(line)
     return line
   }
   async function watch(s,record){
     const line=history(s,record)
     put('tradeStatus','Submitted · Waiting for confirmation.')
     for(let i=0;i<20&&s===current;i++){
       try{
         const receipt=await api(s)('eth_getTransactionReceipt',[record.hash])
         if(receipt){
           check(receipt.transactionHash.toLowerCase()===record.hash.toLowerCase()&&
             receipt.from.toLowerCase()===s.address&&receipt.to.toLowerCase()===record.to.toLowerCase()&&
             ['0x0','0x1'].includes(receipt.status),'Unexpected receipt')
           const ok=receipt.status==='0x1'
           valid(s)
           if(record.key&&localStorage.getItem(record.key)===record.hash)localStorage.removeItem(record.key)
           pending.delete(s.address)
           line.append(ok?' · Confirmed':' · Reverted')
           put('tradeStatus',ok?(record.approval?'Approval confirmed. Review the order again.':'Transaction confirmed.'):'Transaction reverted. Refresh before retrying.')
           if(ok&&record.label==='Sell')$('sellAmount').value=''
           s.offset=0n
           await refresh(s)
           return
         }
       }catch(e){if(s!==current)return}
       await new Promise(resolve=>setTimeout(resolve,3000))
     }
     if(s===current){
       put('tradeStatus','Confirmation pending. Check the explorer. Refresh orders to resume checking.')
       s.paused=true
     }
   }
   async function sign(s){
     const intent=s.review
     check(intent,'Review the transaction first.')
     const {kind,id,tx}=intent
     await verify(api(s))
     const fresh=await prepare(s,kind,id)
     check(fresh.to===tx.to&&fresh.data===tx.data&&fresh.summary===tx.summary,'Transaction changed. Review again.')
     const data=kind==='buy'&&!tx.approval?
       encode('2feba4bc',id,tx.amount,tx.gross,Math.floor(Date.now()/1000)+300):tx.data
     const request={from:s.address,to:tx.to,data,value:'0x0'}
     const simulated=await api(s)('eth_call',[request,'latest'])
     if(tx.approval)check(simulated==='0x'||decode(simulated)[0]===1n,'Token refused approval.')
     else if(kind==='sell')decode(simulated)
     else check(simulated==='0x','Unexpected simulation result')
     const wallet=s.provider
     check(wallet&&wallet===window.ethereum,'Reconnect the original wallet.')
     const accounts=await wallet.request({method:'eth_accounts'})
     check(accounts[0]?.toLowerCase()===s.address,'Account changed. Reconnect.')
     check(BigInt(await wallet.request({method:'eth_chainId'}))===99801n,'Switch to Elysium Testnet.')
     valid(s)
     check(window.ethereum===wallet&&s.review===intent&&Date.now()<intent.expires,'Review expired. Check details again.')
     const payload={...request,chainId:'0x185d9'}
     const key='balanca:trade:99801:'+s.address+':'+request.to+':'+(tx.data??[kind,id,tx.amount,tx.gross].join(':'))
     const label=tx.approval?'Approval':{sell:'Sell',buy:'Buy',cancel:'Cancel'}[kind]
     const prior=localStorage.getItem(key)
     if(prior){
      discard(s)
      check(/^0x[0-9a-f]{64}$/i.test(prior),'Previous submission uncertain · check wallet history. No retry.')
      const record={hash:prior,key,to:tx.to,approval:tx.approval,label}
      pending.set(s.address,record)
      return watch(s,record)
     }
     const context=()=>s===current&&s.review===intent&&window.ethereum===wallet
     if(!await TxReview.ask({title:'Review transaction',rows:{Action:tx.approval?'Approval':kind,Network:'Elysium Testnet · 99801',Signer:s.address,
      Destination:tx.to,Terms:tx.summary,Value:0,Simulation:'Passed'},data:payload,valid:context,expires:intent.expires})){
      discard(s);put('tradeStatus','Cancelled');return
     }
     let hash
     try{
      const [identity,network]=await Promise.all(['eth_accounts','eth_chainId'].map(method=>wallet.request({method})))
      valid(s)
      check(context()&&identity[0]?.toLowerCase()===s.address&&BigInt(network)===99801n&&Date.now()<intent.expires,'Review expired or wallet changed')
      discard(s)
      put('tradeStatus','Waiting for your wallet…')
      hash=await navigator.locks.request(key,{ifAvailable:true},async lock=>{
       check(lock,"Wallet request pending")
       check(!localStorage.getItem(key),'Previous submission uncertain · check wallet history')
       valid(s)
       check(wallet===window.ethereum&&Date.now()<intent.expires,'Review expired or wallet changed')
       localStorage.setItem(key,'uncertain')
       try{return await TxReview.handoff(wallet,{method:'eth_sendTransaction',params:[payload]})}
       catch(e){if(e.code===4001)localStorage.removeItem(key);throw e}
      })
      localStorage.setItem(key,hash)
      TxReview.finish('Submitted · '+hash+' · monitor order history')
     }catch(e){TxReview.failure(e);throw e}
     check(/^0x[0-9a-f]{64}$/i.test(hash),'No transaction hash. Check your wallet before retrying.')
     const record={hash,key,to:tx.to,approval:tx.approval,label}
     pending.set(s.address,record)
     if(current?.address===s.address){
       watch(current,record)
     }
   }
   $('sellReview').onclick=()=>review('sell')
   $('buyReview').onclick=()=>review('buy',current?.selected)
   $('signTrade').onclick=()=>run(sign)
   $('backTrade').onclick=()=>{discard(current);put('tradeStatus','')}
   for(const id of fields)$(id).oninput=()=>{
     if(current){discard(current);preview(current)}
   }
   $('syncBook').onclick=()=>{
     const s=current
     if(!s||locked)return
     if(s.paused&&pending.has(s.address)){
       s.paused=false
       $('tradeHistory').firstChild?.remove()
       watch(s,pending.get(s.address))
     }
     refresh(s)
   }
   for(const id of ['older','newer'])$(id).onclick=()=>{
     if(!current||locked||current.loading)return
     current.offset+=id==='older'?5n:-5n
     refresh(current)
   }
   function session(active,address){
     current?.stop.abort()
     current=null
     for(const id of fields)$(id).value=''
     for(const id of ['tradeStatus','tradeHistory','reviewText','sellPreview','buyPreview','bookState','orderRange','chainOrders','tradeA','tradeB'])put(id,'')
     $('tradeReview').hidden=true
     if(!active)return
     const s=current={address:address?.toLowerCase(),provider:window.ethereum,stop:new AbortController(),offset:0n,total:0n,rows:[]}
     put('balance','—')
     preview(s)
     refresh(s)
     if(pending.has(s.address))watch(s,pending.get(s.address))
   }
   return {session}
 }
 return {mount,parse,fmt,quote,encode,decode,verify}
})()
if(typeof module!=='undefined')module.exports=Trading
