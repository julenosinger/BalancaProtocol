// Owner-controlled sync. The server stores claims, never authority to settle.
const JournalCloud=(()=>{
 const {check}=BalanceData
 const $=id=>document.getElementById(id)
 let session=null
 function clear(){
  session=null
  $('syncState').textContent='Optional read access · Authenticate before a real Gateway operation'
 }
 const active=(key,address)=>session&&session.key===key&&session.owner===address.toLowerCase()
 async function call(s,action,params={}){
  const response=await fetch('/api/journal',{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
   signal:AbortSignal.timeout(12000),headers:{'content-type':'application/json',authorization:s.token||''},
   body:JSON.stringify({owner:s.owner,key:s.key,action,...params})})
  const result=await response.json()
  check(response.ok,result.error||'Sync unavailable')
  return result
 }
 function mount(getScope,entries,history,getSelected){
  const status=x=>$('syncState').textContent=x
  async function sync(s){
   let cursor,count=0
   do{
    const {rows}=await call(s,'list',{cursor})
    check(s===session,'Account changed')
    for(const {row,version} of rows){
     check(row.key===s.key&&row.owner===s.owner,'Journal mismatch')
     const k=OperationJournal.prefix+row.id
     const prior=JSON.parse(localStorage.getItem(k))
     if(!prior||version>(prior.cloudVersion||0)&&!prior.unsynced){
      const state=row.state==='Rejected'?'Rejected':'Recovery required'
      localStorage.setItem(k,JSON.stringify({...row,cloudVersion:version,updated:Date.now(),state,
       history:[{state:'Remote claim · recheck receipts',updated:Date.now()}]}))
     }
     count++
    }
    cursor=rows.length===100?rows.at(-1).row.id:null
   }while(cursor)
   history()
   status('Authenticated · '+count+' owner records · Verify locally before reuse')
  }
  function button(id,fn){
   $(id).onclick=async()=>{
    const {scope,c}=getScope()
    try{
     check(c?.domain&&scope?.mode==='wallet'&&scope.address,'Connect a wallet on Arc or HyperEVM')
     $(id).disabled=true
     if(id!=='journalAuth')check(active(c.key,scope.address),'Authenticate this wallet first')
     await fn(scope,c,session)
    }catch(e){if(getScope().scope===scope)status(e.message)}
    finally{$(id).disabled=false}
   }
  }
  button('journalAuth',async(scope,c)=>{
   const owner=scope.address.toLowerCase(),s={owner,key:c.key}
   const {nonce,message}=await call(s,'challenge')
   const expected=location.host+' wants you to sign in with your Ethereum account:\n'+owner+'\n\nAccess only your Balanca operation journal. No funds or trading permission.\n\nURI: https://'+location.host+'\nVersion: 1\nChain ID: '+c.chain+'\nNonce: '+nonce+'\nIssued At: '+new Date(Number(nonce.slice(0,13))).toISOString()
   check(/^\d{13}[0-9a-f]{32}$/.test(nonce)&&message.toLowerCase()===expected.toLowerCase()&&getScope().scope===scope,'Incorrect challenge')
   const wallet=window.ethereum
   check(BigInt(await wallet.request({method:'eth_chainId'}))===BigInt(c.chain)&&getScope().scope===scope,'Wrong network')
   const data='0x'+Array.from(new TextEncoder().encode(message),b=>b.toString(16).padStart(2,'0')).join('')
   const valid=()=>getScope().scope===scope&&wallet===window.ethereum
   if(!await TxReview.ask({title:'Review sign-in',rows:{Action:'Owner journal',Chain:c.chain,Signer:owner,Message:message},data:{message},valid}))return
   let signature
   try{
    const [accounts,id]=await Promise.all(['eth_accounts','eth_chainId'].map(method=>wallet.request({method})))
    check(valid()&&accounts[0]?.toLowerCase()===owner&&BigInt(id)===BigInt(c.chain),'Account or network changed')
    signature=await TxReview.handoff(wallet,{method:'personal_sign',params:[data,owner]})
    TxReview.finish('Wallet responded · check journal status for login result')
   }catch(e){TxReview.failure(e);throw e}
   s.token=(await call(s,'login',{nonce,signature})).token
   check(getScope().scope===scope&&wallet===window.ethereum,'Account changed')
   session=s
   await sync(s)
  })
  button('journalSync',(_,c,s)=>sync(s))
  button('journalImport',async(scope,c,s)=>{
   for(const r of entries(c.key,scope.address)){
    if(r.state==='Quoted'||r.state==='Expired quote'||r.cloudVersion&&!r.unsynced)continue
    check(session===s,'Account changed')
    await push(r)
   }
   await sync(s)
  })
  button('journalAudit',async(_,c,s)=>{
   const id=getSelected()?.id
   check(id,'Select an operation')
   const {rows}=await call(s,'audit',{id})
   if(session===s)status(rows.map(x=>'v'+x.version+' · '+x.row.state+' · '+(x.row.hash||x.row.transferId||'Awaiting ID')).join(' / ')+' · Intent '+(rows[0]?.intentHash||'local only'))
  })
 }
 async function push(r){
  check(active(r.key,r.owner),'Authenticate the operation journal first')
  const k=OperationJournal.prefix+r.id
  r.unsynced=true
  localStorage.setItem(k,JSON.stringify(r))
  const response=await call(session,'write',{row:r,version:r.cloudVersion||0})
  r.cloudVersion=response.version;r.unsynced=false
  localStorage.setItem(k,JSON.stringify(r))
 }
 return {mount,clear,push,active}
})()
