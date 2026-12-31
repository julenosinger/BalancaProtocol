'use strict'
// Compile only GET pool dependencies. The verified public projection is
// the same body as the release, with the browser and signing code excluded.
// No caller supplies a target, ABI, block height or any provider identity.
const a=require('node:assert/strict')
const pins={
 'automation/v5/runtime234.cjs':'f71b39333369ccfbc81473b04477cd24831b2687',
 'automation/v5/treasury23.cjs':'bd9e024895afc3257f075e94c606b61b057cb40d',
 'automation/v5/fees233a.cjs':'a34db04d368bc50198d2a539778fd62fb7ae1cf3',
 'worker/portfolio234.mjs':'7feee7ba62df701448992e1a0195e15378496403',
 'automation/group.cjs':'508a32fed0809539a80f17d8fa7646f4e5e3c973',
 'multi/registry.js':'e054b58a94868686c70cabf78d4335bceae83f14',
 'balances/common.js':'4bbd77b7f95a983460ab3919d95d9122c7643b0d',
 'vault/verified-v5.cjs':'05e72ee744024c8dcc9e8a10deedb52baf7ea6f6'
}
function compile(pinned,part){
 for(const k of Object.keys(pins))pinned(k)
 const v=pinned('worker/market234.mjs'),u=pinned('balances/common.js')
 const t=pinned('automation/v5/treasury23.cjs')
 const pack=require('../../v5/runtime234.cjs').reader()
 const chains={}
 for(const key of ['testnet','mainnet']){
  const {chain,wrapped,usdc}=require('../../../multi/registry.js').get(key)
  const p=pack.plans[key]
  require('../../v5/releases234.cjs').pinned(chain,p)
  a.ok(p.network===key&&p.tokens[0]===wrapped&&p.tokens[1]===usdc&&p.actions.every(v=>!v.data))
  chains[key]={key,chain,wrapped,usdc}
 }
 const replace=(code,from,to)=>{
  a.equal(code.split(from).length,2,from)
  return code.replace(from,()=>to)
 }
 let verified=part(pinned('vault/verified-v5.cjs'),'const ensure=check','module.exports=')
 for(const [src,name] of [['tokens23','Tokens'],['anchor233','Anchor'],['treasury23','Receipt']])
  verified=replace(verified,"require('../automation/v5/"+src+".cjs')",name)
 const ledger=part(v,' const p=pack.plans[c.key],r=Releases.pinned','// Optional telemetry')
 const line=(body,prefix)=>{
  const rows=body.split('\n').filter(x=>x.trim().startsWith(prefix))
  a.equal(rows.length,1,prefix)
  return rows[0]
 }
 return [
  "import {poolRpc} from './pool-rpc.mjs'",
  "import {portfolio} from '../../../worker/portfolio234.mjs'",
  "import Releases from '../../v5/releases234.cjs'",
  "import {Interface,keccak256,id,getAddress} from '../../v5/hash23.mjs'",
  "import {hash as releaseHash} from '../../v5/finality.cjs'",
  "import {grouped} from '../../group.cjs'",
  "import {pins} from '../../config.cjs'",
  "import Tokens from '../../v5/tokens23.cjs'",
  "import Anchor from '../../v5/anchor233.cjs'",
  "import Fees from '../../v5/fees233a.cjs'",
  'const readPool=(()=>{const hash=releaseHash;',
  'const pack='+JSON.stringify(pack)+',chains='+JSON.stringify(chains),
  'const Receipt=(()=>{',line(t,'const match='),part(t,'function execution(','function inspectReceipt('),
  'return {assessReceipt}})()',
  'const C=(()=>{',verified,'return {open,readProjection,fresh}})()',
  part(u,'const uint=','function decimal('),line(u,'const fresh='),
  part(pinned('multi/registry.js'),'async function block(','async function asset('),
  'async function ledger(c,pack,signal,client){',ledger,
  `return async function readPool(scope,pipe,signal){
    const key=scope.network,c=chains[key],p=pack.plans[key]
    check(c.chain===scope.chain&&p.planHash===scope.planHash,'POOL_SCOPE')
    const {hashes}=Releases.pinned(c.chain,p)
    const ctrl=new AbortController()
    const guarded=AbortSignal.any([ctrl.signal,signal])
    const raw=poolRpc({...p,hashes},pipe,guarded)
    const call=portfolio(raw,p)
    let row
    try{
     row=await ledger(c,pack,guarded,{rpc:()=>call,block,provider:key==='mainnet'?'PUBLICNODE + KINETIQ + DRPC':'KINETIQ_TEST'})
    }finally{ctrl.abort()}
    const now=Date.now()
    check(!signal.aborted&&row.chain===c.chain&&row.address===p.amm&&
      row.stamp<=now+1500&&row.stamp+13500>now,'STALE_READING')
    return {data:{network:key,chain:c.chain,planHash:p.planHash,maySign:false,writes:0,row},
      until:Math.min(now+4000,row.stamp+10000),headers:{'X-Pool-Source':'verified'}}
  }})()`
 ].join('\n')
}
module.exports={pins,compile}
