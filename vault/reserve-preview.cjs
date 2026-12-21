'use strict'
// Read-only extension to the V4 manifest verifier. No key, approvals, transaction transport
// or assumptions about a Treasury on a different chain.
const {getAddress,ZeroAddress}=require('ethers')
const {verify}=require('./manifest.cjs')
const build=require('./forge-build.json')
const check=(ok,reason)=>{if(!ok)throw Error(reason)}
async function quote(a,b,call,{action,token,amount,from},now=Date.now){
 const owner=getAddress(from),asset=getAddress(token)
 check(['deposit','withdraw'].includes(action)&&owner!==ZeroAddress&&owner===a.values.treasury,'Treasury required')
 check([a.values.base,a.values.usd].includes(asset)&&typeof amount==='bigint'&&amount>0n&&amount<2n**128n,'Invalid asset or amount')
 const fresh=()=>check(b.time<=now()+2000&&now()-b.time<30000,'Stale contract state')
 fresh()
 const [[paused],[treasury],[actual,tracked],[available]]=await Promise.all([
  a.read('paused'),a.read('treasury'),a.read('reconcile',[asset]),a.read('available',[asset])])
 check(!paused&&treasury===owner&&actual>=tracked,'Paused, changed role or insolvent')
 check(action==='deposit'||amount<=available,'Insufficient unlocked reserves')
 const args=action==='deposit'?[asset,amount]:[asset,amount,false]
 const tx={from:owner,to:a.address,data:a.iface.encodeFunctionData(action,args),value:'0x0'}
 // Includes transfer, allowance, rounding, inventory and post-transfer balance checks in the VM.
 check(await call('eth_call',[tx,b.tag])==='0x','Simulation failed')
 const gas=BigInt(await call('eth_estimateGas',[tx]))
 const h=await call('eth_getBlockByNumber',[b.tag,false])
 check(gas>0n&&h?.hash===b.hash&&h.number===b.tag&&Number(BigInt(h.timestamp))*1000===b.time,'Changed checkpoint')
 fresh()
 return {action,asset,amount,gas,chain:b.chain,hash:b.hash,available,request:tx,reviewRequired:true,maySign:false}
}
async function preview(manifest,c,b,call,input){
 const known=await verify(manifest,c,call,build,b)
 check(known.HedgeMandate&&known.BalancaAMM.values.hedgeMandate===known.HedgeMandate.address,'Missing mandate')
 return quote(known.BalancaAMM,b,call,input)
}
module.exports={preview,quote}
