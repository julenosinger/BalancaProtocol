// Deterministic local evidence. No RPC, wallet, or operation journal writes.
const ProofReplay=(()=>{
 const node=typeof module==='object'
 const C=node?require('../multi/registry'):ChainRegistry
 const G=node?require('../multi/gateway'):CapitalGateway
 const S=node?require('./reconciliation'):Settlement
 function run(key,scenario){
  const network=key==='simulation'?C.get('arc-testnet'):C.get(key)
  const c=network.domain?network:C.get('arc-'+network.env),d=G.pair(c)
  const owner='0x'+'11'.repeat(20),recipient='0x'+'22'.repeat(20)
  const r={key:c.key,env:c.env,owner,recipient,amount:'1000000',transferId:'demo-local-only',
   intent:{spec:G.specFor(c,owner,recipient,1000000n),maxFee:'100000',maxBlockHeight:'100'}}
  const h=r.specHash=S.specHash(c,r),w=S.word,e=S.events
  const data={destinationDomain:d.domain,burnIntents:[{transferSpecHash:h,maxFee:'100000',maxBlockHeight:'100'}],
   fees:{token:'USDC',total:'0.05',perIntent:[{baseFee:"0.05",domain:c.domain,transferSpecHash:h}]}}
  const log=(address,topics,words)=>({address,topics,data:'0x'+words.map(v=>w(v).slice(2)).join('')})
  const route=c.family+' → '+d.family+' · '+c.name+' model'
  const states=['Quote','Approval','Deposit','Confirmation','Signature','Burn intent']
  try{
   if(scenario==='Timeout')throw Error('Unknown submission · recover ID')
   if(scenario==='Expired')return {route,states:[...states,'Expired · verify refund']}
   if(scenario==='Rejected')return {route,states:['Quote','Approval rejected','Failed definitively']}
   if(scenario==='Wrong domain')data.destinationDomain=c.domain
   const fee=S.circle(c,r,data,r.transferId)
   S.burn(c,r,[log(c.wallet,[e.burn,w(c.usdc),w(owner),h],[d.domain,recipient,owner,r.amount,fee,1050000n,0])],fee)
   states.push('Burn verified')
   S.mint(c,r,[log(d.minter,[e.mint,w(d.usdc),w(recipient),h],[c.domain,owner,owner,r.amount]),
    log(d.usdc,[e.token,w(0),w(scenario==='Wrong recipient'?owner:recipient)],[scenario==='Short mint'?999999:r.amount])])
   states.push('Attestation used','Mint','Reconciled')
   if(scenario==='Reorg')throw Error('Canonical block changed')
   states.push('Simulated finalization')
  }catch(e){states.push('Recovery required · '+e.message)}
  return {route,states}
 }
 return {run}
})()
if(typeof module==='object')module.exports=ProofReplay
