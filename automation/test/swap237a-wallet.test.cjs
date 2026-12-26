'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const W=require('../../vault/swap-wallet.cjs'),T=require('../../vault/ticket237a.cjs')
const {input}=require('../../vault/payment236.cjs')
const {fmt}=require('../../vault/operations.cjs')
const {record}=require('../v5/releases234.cjs')
const {get}=require('../../multi/registry.js')
const at=1800000000000,who=record(99901).input.treasury
const base=10n**18n,size=base/1000n,gas=9876543210n
const view={atomic:true,chain:99901,mark:70n*base,oracle:70n*base,stamp:at,started:at,freshInfo:true,
 market:{fee:10n,cap:5n*size,base:{available:10n*size},paused:false}}
const word=n=>'0x'+n.toString(16).padStart(64,'0')
const header={hash:word(98n),number:'0xab'}
const now=()=>at
const signal=()=>new AbortController().signal
function registry(c,change={}){
 const seen=[]
 const raw=async(k,args)=>{
  seen.push([k,args])
  if(k==='eth_getBlockByNumber')return change.header||header
  if(k==='eth_getBalance')return change.invalidGas?null:'0x'+gas.toString(16)
  a.equal(k,'eth_call')
  const [{to,data},tag]=args
  a.equal(tag,header.number)
  a([c.wrapped,c.usdc].includes(to))
  if(change.down===to)throw Error('RPC down')
  if(data==='0x313ce567')return word(to===c.wrapped?change.dp??18n:6n)
  a.equal(data.slice(10,74),'0'.repeat(24)+who.slice(2).toLowerCase())
  if(data.startsWith('0x70a08231'))return word(to===c.wrapped?90n*size:0n)
  a(data.startsWith('0xdd62ed3e'))
  a.equal(data.slice(-40),record(c.chain).history[0].to.slice(2).toLowerCase())
  return word(2n*size)
 }
 return {get,seen,rpc:()=>raw,block:async()=>({time:at,height:171,hash:header.hash,tag:header.number})}
}
for(const key of ['mainnet','testnet'])test('237a wallet · '+key+' pins owner, tokens, spender and block',async()=>{
 const c=get(key),r=registry(c),v=await W.snapshot(r,c,who,signal(),now)
 a.equal(v.chain,c.chain);a.equal(v.native,gas)
 a.equal(v.base.balance,90n*size);a.equal(v.base.allowance,2n*size);a.equal(v.quote.balance,0n)
 a.equal(r.seen.length,8)
 a(!r.seen.some(([m])=>/send|sign/i.test(m)))
})
test('237a wallet · failed read and unexpected decimals never become zero',async()=>{
 const c=get('mainnet')
 for(const failure of [{dp:6n},{down:c.wrapped}]){
  const v=await W.snapshot(registry(c,{...failure,invalidGas:true}),c,who,signal(),now)
  a.equal(v.base,null);a.equal(v.native,null);a.equal(v.quote.balance,0n)
 }
})
test('237a wallet · reject stale, cancelled, forked or mixed-chain samples',async()=>{
 const c=get('mainnet'),r=registry(c)
 await a.rejects(W.snapshot(r,c,who,signal(),()=>at+15000))
 await a.rejects(W.snapshot(r,c,who,AbortSignal.abort(),now))
 await a.rejects(W.snapshot(registry(c,{header:{...header,hash:word(2n)}}),c,who,signal(),now))
 await a.rejects(W.snapshot(r,{...c,wrapped:get('testnet').wrapped},who,signal(),now))
})
test('237a wallet · MAX never substitutes pool liquidity for the wallet',()=>{
 a.equal(W.maximum(false,90n*size,view,at),5n*size)
 a.equal(W.maximum(false,size,view,at),size)
 for(const v of [null,undefined,0n])a.equal(W.maximum(false,v,view,at),0n)
 a.equal(W.maximum(true,2000n,view,at),2000n)
 for(const available of [size,7n*size]){
  const x={...view,market:{...view.market,base:{available}}}
  const n=W.maximum(true,3000000n,x,at),cap=available<size*5n?available:5n*size
  a(input(fmt(n,6),true,x,at).size<=cap)
  a(input(fmt(n+1n,6),true,x,at).size>cap)
 }
 a.throws(()=>W.maximum(true,70000n,view,at+15000))
})
test('237a wallet · signed spend expires independently of the USDC budget and gas balance',()=>{
 const wallet={block:{time:at,height:2},quote:{balance:1300000n,allowance:0n},native:gas}
 const q={height:2,time:at,buy:true,text:'0,075',required:71000n,until:at+4000,fee:900n,...wallet.quote}
 const x=W.amounts(wallet,true,q.text,q,at)
 a.equal(x.remaining,1229000n);a.equal(x.fee,900n);a.equal(x.native,gas)
 a.equal(W.amounts(wallet,true,q.text,q,at+4000).remaining,1225000n)
 a.equal(W.amounts(wallet,true,'0.04',q,at).fee,null)
 a.equal(W.amounts(wallet,false,'0.001',q,at).balance,null)
 a.equal(W.amounts(wallet,true,q.text,q,at+15000).remaining,null)
})
test('237a wallet · an active allowance covers the smaller sale and its exact cap',()=>{
 const w={balance:90n*size,allowance:2n*size}
 for(const required of [size,2n*size])a.equal(T.route({required,w}),'sendSwap')
 a.equal(T.route({required:3n*size,w}),'approveSwap')
})
