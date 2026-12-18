'use strict'
const {TTL, fresh, scope, check, el1Read, parseBook, parseContext, anchor} = require('./sources')
const {analyze} = require('./analysis')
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

function session({post=request, now=Date.now, timeout=12000}={}) {
  const breakers = new Map()
  let current = null
  function cancel() {
    const previous = current
    current = null
    previous?.abort()
  }
  async function read(env, asset) {
    cancel()
    const network = scope(env,asset)
    const run = current = new AbortController()
    const start = now()
    async function load(key) {
      const id = env+'/'+key
      const meta = {env,asset,chain:network.chain,source:providers[key],start}
      const {failures=0,until=0} = breakers.get(id) || {}
      if (start < until) return {...meta, error:'circuit open', retryAt:until, value:null}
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
        const pending = key==='rpc' ? anchor(send,network,now) :
          send(network.infoURL,key==='book'?{type:'l2Book',coin:asset}:{type:'metaAndAssetCtxs'})
        const raw = await Promise.race([pending,stop])
        const received = now()
        const value = key==='book'?parseBook(raw,asset,received):key==='context'?parseContext(raw,asset):raw
        check(current===run && fresh(start,received) && fresh(value.time??start,received), 'expired read')
        if (value.issues?.length) {
          breakers.set(id,{failures:failures+1,until:failures>=2?received+30000:0})
        } else breakers.delete(id)
        return {...meta,received, expires:Math.min(start,value.time??start)+TTL,value}
      } catch (error) {
        if (current===run) {
          const delay = error.cooldown || (failures>=2 ? 30000 : 0)
          breakers.set(id,{failures:failures+1,until:now()+delay})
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
module.exports = {session,request}
