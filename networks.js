// Each adapter closes over a fixed RPC, wallet chain and matching Hyperliquid endpoint.
const Networks=(()=>{
 function adapter({name,chain,rpcURL,infoURL,explorer,family="Elysium",symbol="HYPE",key}){
  const arbSys='0x0000000000000000000000000000000000000064'
  const ttl=15000
  function check(condition,message){ if(!condition)throw Error(message) }
  function hex(value,word=false){
    check(typeof value==='string' && (word?/^0x[\da-f]{64}$/i:/^0x[\da-f]+$/i).test(value)
      &&Number.isSafeInteger(Number(value)),'Invalid RPC response')
    return Number(value)
  }
  async function post(url,body,signal){
    const c=new AbortController(),timeout=setTimeout(()=>c.abort(),9000)
    const abort=()=>c.abort()
    if(signal?.aborted)abort()
    signal?.addEventListener('abort',abort,{once:true})
    try{
      if(url===infoURL&&typeof MarketSession!=='undefined')return await MarketSession.pool(url,body,c.signal)
      const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
        credentials:'omit',redirect:'error',cache:'no-store',body:JSON.stringify(body),signal:c.signal})
      check(r.ok,'Request failed · HTTP '+r.status)
      return await r.json()
    }finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort)}
  }
  let id=0
  async function rpc(method,params=[],signal){
    if(typeof window!=='undefined')return registry.rpc(registry.get(key),signal)(method,params)
    const request=++id
    const data=await post(rpcURL,{jsonrpc:'2.0',method,params,id:request},signal)
    if(data?.error?.code===-32017)throw Error('RPC busy · retry shortly')
    check(data?.id===request&&data.jsonrpc==='2.0'&&!data.error,'RPC rejected '+method)
    return data.result
  }
  function fresh(time,now=Date.now()){
    return Number.isSafeInteger(time)&&time>0&&now-time<=ttl&&time<=now+2000
  }
  async function network(call,address=null,signal){
    if(family!=='Elysium')return ChainRegistry.network(ChainRegistry.get(key),address,signal)
    if(call===undefined)call=(method,params)=>rpc(method,params,signal)
    check(hex(await call('eth_chainId',[]))===chain,'Unexpected RPC network')
    const block=await call('eth_getBlockByNumber',['latest',false])
    const height=hex(block?.number),time=hex(block?.timestamp)*1000
    check(fresh(time),'Stale Elysium block')
    const read=async data=>hex(await call('eth_call',[{to:arbSys,data},block.number]),true)
    const [arbHeight,arbChain,version]=await Promise.all([
      read('0xa3b1b31d'),read('0xd127f54a'),read('0x051038f2')])
    check(arbHeight===height&&arbChain===chain&&version>0,'ArbSys mismatch')
    let balance=null
    if(address){
      check(/^0x[\da-f]{40}$/i.test(address),'Invalid wallet')
      const raw=await call('eth_getBalance',[address,block.number])
      check(typeof raw==='string'&&/^0x[\da-f]{1,64}$/i.test(raw),'Invalid balance')
      const digits=BigInt(raw).toString().padStart(19,'0')
      balance=digits.slice(0,-18)+'.'+digits.slice(-18,-12)
    }
    check(fresh(time),'Block expired')
    return {chain,height,time,version,balance}
  }
  function normalize(data,now=Date.now(),base='ETH'){
    const pricing=typeof require==='function'?require('./pricing.js'):Pricing
    pricing.asset(base)
    check(data?.coin===base&&fresh(data.time,now),'Stale or unexpected '+base+' feed')
    check(Array.isArray(data.levels)&&data.levels.length===2,'Missing book')
    const [bids,asks]=data.levels.map((side,i)=>{
      check(Array.isArray(side)&&side.length>0&&side.length<=100,'Invalid depth')
      let last=i?0:Infinity
      return side.map(row=>{
        const valid=v=>typeof v==='string'&&/^\d{1,15}(\.\d{1,18})?$/.test(v)&&Number(v)>0
        check(valid(row?.px)&&valid(row?.sz),'Invalid level')
        const price=Number(row.px),size=Number(row.sz)
        check(i?price>last:price<last,'Unordered levels')
        last=price
        return {price,size}
      })
    })
    check(bids[0].price<asks[0].price,'Crossed book')
    return {chain,coin:base,bids,asks,time:data.time,mid:(bids[0].price+asks[0].price)/2}
  }
  async function book(base='ETH',signal){
    return normalize(await post(infoURL,{type:'l2Book',coin:base},signal),Date.now(),base)
  }
  // The user explicitly requests account access. No signatures, chain changes or writes.
  function wallet(publish){
    let provider=null,seq=0
    const changed=()=>sync(false)
    function detach(){
      seq++
      provider?.removeListener?.('accountsChanged',changed)
      provider?.removeListener?.('chainChanged',changed)
      provider?.removeListener?.('disconnect',disconnect)
      provider=null
    }
    function disconnect(){detach();publish({status:'Disconnected'})}
    async function sync(prompt){
      const active=provider,n=++seq
      if(!active)return
      publish({status:'Checking wallet…'})
      try{
        const accounts=await active.request({method:prompt?'eth_requestAccounts':'eth_accounts'})
        if(n!==seq)return
        if(!accounts?.length)return disconnect()
        const address=accounts[0]
        check(typeof address==='string'&&/^0x[\da-f]{40}$/i.test(address),'Invalid account')
        const current=hex(await active.request({method:'eth_chainId'}))
        if(n!==seq)return
        if(current!==chain)return publish({status:'Wrong network · select '+family+' '+name+' ('+chain+') in your wallet'})
        publish({address,status:'Connected'})
      }catch(e){
        if(n===seq){detach();publish({status:e.code===4001?'Request declined':'Wallet unavailable'})}
      }
    }
    return {disconnect,connect(p,prompt=true){
      detach()
      if(!p?.request||!p.on||!p.removeListener)return publish({status:'No injected wallet. Open on localhost or HTTPS with a browser wallet.'})
      provider=p
      p.on('accountsChanged',changed)
      p.on('chainChanged',changed)
      p.on('disconnect',disconnect)
      return sync(prompt)
    }}
  }
  return Object.freeze({name,family,symbol,key,chain,rpcURL,infoURL,explorer,network,book,wallet,normalize,fresh,rpc})
 }
 const registry=typeof module==='object'?require('./multi/registry'):ChainRegistry
 return Object.freeze(Object.fromEntries(Object.entries(registry.chains).map(([key,c])=>[key,adapter(c)])))
})()
if(typeof module!=='undefined')module.exports=Networks
