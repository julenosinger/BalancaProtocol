const MarketSession=(()=>{
'use strict'
const registry=typeof module==='object'?require('../multi/registry'):ChainRegistry
const {TTL, fresh, scope, check, el1Read, parseBook, parseContext, anchor} = typeof module==='object'?require('./sources'):MarketSources
const {analyze} = typeof module==='object'?require('./analysis'):MarketAnalysis
const providers = {book:'Hyperliquid.l2Book', context:'Hyperliquid.metaAndAssetCtxs', rpc:'Elysium.ArbSys'}

async function request(url, body, signal) {
  const response = await fetch(url,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(body), signal, redirect:'error', credentials:'omit', cache:'no-store'})
  if (response.status===429) {
    const retry = response.headers.get('retry-after')
    const delay = !retry ? 0 : /^\d+$/.test(retry) ? Number(retry)*1000 : Date.parse(retry)-Date.now()
    throw Object.assign(Error('HTTP 429'), {cooldown:Math.max(30000, delay || 0)})
  }
  check(response.ok, 'HTTP '+response.status)
  return response.json()
}

const pool=(typeof module==='object'?require('./transport'):MarketTransport).create(request)
function session({post=pool, now=Date.now, timeout=12000}={}) {
  const breakers = new Map()
  let current = null
  function cancel() {
    const previous = current
    current = null
    previous?.abort()
  }
  async function read(env, asset, selected=null) {
    cancel()
    const network = scope(env,asset)
    if(selected) check(registry.get(selected.key)===selected&&selected.env===env, "Market environment mismatch")
    const run = current = new AbortController()
    const start = now()
    async function load(key) {
      const chain=selected?.chain??network.chain
      const provider=key==='rpc'&&selected&&selected.family!=='Elysium'?selected.family+'.RPC':providers[key]
      const endpoint=key==='rpc'?(selected??network).rpcURL:network.infoURL
      const group=[env,endpoint,key].join('/')
      const id=group+'/'+asset
      const meta = {env,asset,chain,source:provider,start,endpoint}
      const {failures=0,until=0} = breakers.get(id) || {}
      const retryAt=Math.max(until,breakers.get(group)?.until??0)
      if (start < retryAt) return {...meta, error:'circuit open', retryAt, value:null}
      const controller = new AbortController()
      const abort = () => controller.abort()
      run.signal.addEventListener('abort', abort)
      const timer = setTimeout(abort, timeout)
      const send = (url,body) => {
        controller.signal.throwIfAborted()
        return post(url,body,controller.signal)
      }
      try {
        const stop = new Promise((_,reject) => controller.signal.addEventListener('abort',()=>reject(Error('cancelled or timed out')),{once:true}))
        const pending = key==='rpc' ? (selected&&selected.family!=='Elysium'
          ?registry.block(selected,registry.rpc(selected,controller.signal,send))
          :anchor(send,network,now)) :
          send(network.infoURL,key==='book'?{type:'l2Book',coin:asset}:{type:'metaAndAssetCtxs'})
        const raw = await Promise.race([pending,stop])
        const received = now()
        const value = key==='book'?parseBook(raw,asset,received):key==='context'?parseContext(raw,asset):raw
        check(current===run && fresh(start,received) && fresh(value.time??start,received), 'expired read')
        if((breakers.get(group)?.until??0)<=received)breakers.delete(group)
        if (value.issues?.length) {
          breakers.set(id,{failures:failures+1,until:failures>=2?received+30000:0})
        } else breakers.delete(id)
        return {...meta,received,latency:received-start, expires:Math.min(start,value.time??start)+TTL,value}
      } catch (error) {
        if (current===run) {
          const delay = error.cooldown || (failures>=2 ? 30000 : 0)
          if(error.cooldown) breakers.set(group,{until:now()+delay})
          else if(error instanceof TypeError && error.message==='Failed to fetch' || /^HTTP 5/.test(error.message)){
            const n=(breakers.get(group)?.failures??0)+1
            breakers.set(group,{failures:n,until:n>=3?now()+30000:0})
          }
          else breakers.set(id,{failures:failures+1,until:now()+delay})
        }
        return {...meta,value:null,error:error.message}
      } finally {
        clearTimeout(timer)
        run.signal.removeEventListener('abort',abort)
      }
    }
    const keys = Object.keys(providers)
    const records = await Promise.all(keys.map(load))
    check(current===run,'superseded')
    // A reader, rather than a cached decision, rechecks time and session on every use.
    let lastCheck=now()
    return (order, policy, history) => {
      check(current===run,'superseded')
      const at = now()
      if (!Number.isSafeInteger(at) || at<lastCheck) {
        cancel()
        throw Error("clock rollback")
      }
      lastCheck=at
      const observed = {el1:el1Read(env,asset)}
      for (const [index,key] of keys.entries()) {
        const record = structuredClone(records[index])
        if (record.value && (at<record.received || at>=record.expires)) {
          record.error='expired'
          record.value=null
        }
        observed[key]=record
      }
      return analyze(observed,order,policy,history)
    }
  }
  return {read,cancel}
}
return {session,request,pool}
})()
if(typeof module==="object")module.exports=MarketSession
