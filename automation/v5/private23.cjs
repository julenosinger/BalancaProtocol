'use strict'
// Future opt-in private adapter, excluded from all read-only releases. One instance per role.
// The grant and finalized deployment checkpoint are installed only after all eight receipts
// have passed verifyHistory. The preview has no grant management or signing interface.
const {signer}=require('./quorum23.cjs'),{state,collect}=require('./state23.cjs')
const {pricesForIndex}=require('../controlled/bridge.cjs')
const C=require('../chain.cjs'),{check,hash}=require('./finality.cjs')
const {SigningKey,computeAddress,TypedDataEncoder,ZeroAddress}=require('./typed-ethers23.mjs')
function store(db,p,role){
 const where='plan=? AND chain=? AND role=?'
 const values=[p.planHash,p.chain,role]
 async function get(){
  const row=await db.prepare('SELECT * FROM v5_grant WHERE '+where).bind(...values).first()
  check(row&&hash(row.grant_id)&&hash(row.finalized_hash)&&Number.isSafeInteger(row.generation),'MISSING_GRANT')
  return row
 }
 const journal=require('./lease232.cjs').leases(db,p,role)
 async function reserve(key,id,digest,time){
  if(time)return journal.reserve(key,id,digest,time)
  const now=Date.now()
  const x=await db.prepare('INSERT OR IGNORE INTO v5_used(scope,grant_id,digest,reserved_at) '+
   'SELECT ?,grant_id,?,? FROM v5_grant WHERE '+where+
   ' AND grant_id=? AND stopped=0 AND emergency_stop=0 AND begin_ms<=? AND end_ms>?')
   .bind(key,digest,now,...values,id,now,now).run()
  return x.meta.changes===1
 }
 return {...journal,get,reserve}
}
async function anchors(io,p,block,samples,g){
 const tag=g.finalized_number
 check(/^0x[0-9a-f]+$/.test(tag)&&BigInt(block.number)>=BigInt(tag),'PRE_GENESIS')
 const [f,b,chain,hyper]=await Promise.all([io.direct('eth_getBlockByNumber',['finalized',false]),
  io.direct('eth_getBlockByNumber',[tag,false]),io.direct('eth_chainId',[]),io.l1('eth_chainId',[])])
 check(+chain===p.chain&&+hyper===p.source.chain&&b.hash===g.finalized_hash&&b.number===tag&&BigInt(f.number)>=BigInt(tag),'GENESIS_REORG')
 const arbsys='0x0000000000000000000000000000000000000064'
 const abi=new (require('../readonly-ethers.mjs').Interface)(['function arbChainID() returns(uint256)',
  'function arbBlockNumber() returns(uint256)','function arbBlockHash(uint256) returns(bytes32)'])
 const native=async(name,args=[])=>{
  const value=await io.direct('eth_call',[{to:arbsys,data:abi.encodeFunctionData(name,args)},block.number])
  return abi.decodeFunctionResult(name,value)[0]
 }
 const [id,height,parent]=await Promise.all([native('arbChainID'),native('arbBlockNumber'),native('arbBlockHash',[BigInt(block.number)-1n])])
 check(id===BigInt(p.chain)&&height===BigInt(block.number)&&hash(parent)&&parent===block.parentHash,'ARBSYS_FORK')
 const first=samples.witness.t.external,last=samples.reconciler.t.external
 if(io.live235){
  const H=require('./hyper235.cjs')
  const refs=Object.values(samples).map(({t})=>t.external)
  const [current]=await Promise.all([H.snapshot(io.l1,p),C.canonical(io.direct,block),
   ...refs.map(x=>C.canonical(io.l1,{number:x.height,hash:x.hash,timestamp:'0x'+Math.floor(x.time/1000).toString(16)}))])
  return H.recheck(last,current,!!(samples.reporter||samples.verifier))
 }
 const [, ,q]=await Promise.all([C.canonical(io.direct,block),
  C.canonical(io.l1,{number:first.height,hash:first.hash,timestamp:'0x'+Math.floor(first.time/1000).toString(16)}),
  pricesForIndex(io,last,p.source.asset)])
 check((!q.divergent||!samples.reporter&&!samples.verifier)&&q.mark*10n**14n===BigInt(last.mark)&&q.oracle*10n**14n===BigInt(last.oracle),'L1_PRICE_CHANGED')
 return true
}
function privateRole(env,p,role){
 const name=role.toUpperCase()+'_PRIVATE_KEY'
 check(Object.keys(env).every(k=>!/(?:PRIVATE_KEY|PASSWORD|SEED|MNEMONIC)/.test(k)||k===name),'ROLE_ISOLATION')
 check(env.CHAIN_ID===String(p.chain)&&env.PILOT_PLAN===p.planHash&&env.PILOT_ROLE===role&&env.PILOT_MODE==='ONE_PAUSED_PROOF'&&
  env.AUTOMATION_ENABLED==='true'&&env.DRY_RUN==='false'&&env.AUTO_HEDGE_ENABLED==='false'&&env.MAX_DAILY_WRITES==='0','RELEASE_LOCKED')
 const {get,reserve,lookup,record,seen}=store(env.DB,p,role)
 let wallet
 try{
  const key=new SigningKey(env[name])
  wallet={address:computeAddress(key.publicKey),signTypedData:(domain,types,value)=>
   key.sign(TypedDataEncoder.hash(domain,types,value)).serialized}
 }catch{throw Error('KEY_UNAVAILABLE')}
 const control=async()=>{
  const g=await get()
  return {purpose:'PAUSED_PILOT_V1',planHash:p.planHash,chain:p.chain,amm:p.amm,operator:ZeroAddress,signer:p.roles[role],
   role,count:1,authorized:true,dryRun:false,financial:false,stop:g.stopped!==0,breaker:g.emergency_stop!==0,
   grant:g.grant_id,begin:g.begin_ms,end:g.end_ms,generation:g.generation,finalizedGenesis:true,at:g.finalized_hash,height:g.finalized_number}
 }
 return signer({plan:p,role,wallet,control,reserve,lookup,record,seen,ownRead:()=>collect(p),readState:()=>state(p),
  canonical:async (block,samples)=>anchors(C.clients(AbortSignal.timeout(7000),undefined,p.network),p,block,samples,await get())})
}
module.exports={privateRole,store,anchors}
