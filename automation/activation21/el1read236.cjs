'use strict'
// Elysium contract-specs (Dec 24 2026). Native selectorless reads and
// selectors must use the same Elysium block. Never substitute HyperEVM here.
const {address,codeHash}=require('../group.cjs')
const {AbiCoder,Interface,keccak256}=require('../readonly-ethers.mjs')
const {check}=require('../config.cjs')
const {profiles}=require('../networks.cjs')
const coder=AbiCoder.defaultAbiCoder()
const addr=a=>'0x'+a.padStart(40,'0')
const tag='e15',hash=h=>/^0x[0-9a-f]{64}$/i.test(h)
const text=v=>JSON.parse(JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x))
function decode(types,result){
 check(/^0x[0-9a-f]+$/i.test(result)&&result.length<=8194,'NATIVE_BAD_RESPONSE')
 const decoded=coder.decode(types,result)
 check(coder.encode(types,decoded)===result.toLowerCase(),'NATIVE_BAD_RESPONSE')
 return decoded
}
// EL1Read declarations (Elysium, Sending transactions, access-list encoding).
// These bytes are used on read-only calls. No wallet or transaction transport.
function declarations(reads){
 const grouped=new Map(),unique=new Map()
 for(const [a,data] of reads){
  if(!/^8[0-9a-f]{2}$/.test(a)||a==='809')continue
  check(/^0x([0-9a-f]{2})*$/i.test(data)&&data.length<=2050,'NATIVE_INPUT')
  unique.set(a+data,[a,data])
 }
 const add=(key,value)=>grouped.set(key,[...(grouped.get(key)||[]),value])
 let id=0
 const byte=x=>x.toString(16).padStart(2,'0')
 for(const k of [...unique.keys()].sort()){
  const [a,data]=unique.get(k)
  if(data.length===66){add(a,data);continue}
  const raw=data.slice(2),prefix=byte(id++)+'00'+a.slice(1)+(raw.length/2).toString(16).padStart(4,'0')
  add('e16','0x'+(prefix+raw.slice(0,54)).padEnd(64,'0'))
  for(let i=54,j=1;i<raw.length;i+=60,j++)add('e16','0x'+(prefix.slice(0,2)+byte(j)+raw.slice(i,i+60)).padEnd(64,'0'))
 }
 return [...grouped].sort().map(([key,storageKeys])=>({address:addr(key),storageKeys}))
}
const multi=new Interface(['function tryAggregate(bool,(address,bytes)[]) returns ((bool,bytes)[])'])
function bundle(p){
 const asset=coder.encode(['uint32'],[p.source.asset])
 return [[tag,'0x200d2ed2'],['64','0xa3b1b31d'],[tag,'0xbdbd3099'+coder.encode(['uint64'],[14999]).slice(2)],
  ['80a',asset],['809','0x'],['806',asset],['807',asset],['80e',asset],
  ['813',coder.encode(['address','uint32'],[p.roles.account,p.source.asset])],
  ['80f',coder.encode(['uint32','address'],[0,p.roles.account])],['8ef','0x14818eaf'+asset.slice(2)]]
}
async function observe(p,call,clock=Date.now,diagnostic=false){
 const n=profiles[p.network]
 check(p.chain===n.network.chain&&p.source.chain===n.hyper.chain&&p.source.asset===n.index,'WRONG_CHAIN')
 const [chain,stampCheck]=await Promise.all([call('eth_chainId',[]),call('eth_call',[{to:addr(tag),data:'0x200d2ed2'},'latest'])])
 check(+chain===p.chain,'NATIVE_IDENTITY')
 const identity={chain:p.chain,observedAt:clock(),source:'Elysium EL1Read',asset:p.source.asset}
 if(stampCheck==='0x')return {...identity,state:'NO_STATUS_DATA'}
 const calls=bundle(p),data=multi.encodeFunctionData('tryAggregate',[false,calls.map(([k,d])=>[addr(k),d])])
 const raw=await call('eth_call',[{to:address,data,accessList:declarations(calls)},'latest'])
 const [values]=multi.decodeFunctionResult('tryAggregate',raw)
 check(values.length===calls.length&&multi.encodeFunctionResult('tryAggregate',[values])===raw.toLowerCase(),'NATIVE_BATCH')
 const read=(key,d)=>{
  const i=calls.findIndex(([k,s])=>k===key&&s===d)
  check(i>=0&&values[i][0],values[i]?.[1]?.startsWith('0xf879cf5f')?'EL1READ_UNAVAILABLE':'NATIVE_CALL_FAILED')
  return values[i][1]
 }
 const stamp=read(tag,'0x200d2ed2'),arbHeight=decode(['uint256'],read('64','0xa3b1b31d'))[0]
 const block='0x'+arbHeight.toString(16)
 const [b,code,checkStatus]=await Promise.all([call('eth_getBlockByNumber',[block,false]),call('eth_getCode',[address,block]),
  call('eth_call',[{to:addr(tag),data:'0x200d2ed2'},block])])
 check(hash(b.hash)&&b.number===block&&keccak256(code)===codeHash&&stamp===checkStatus,'NATIVE_IDENTITY')
 Object.assign(identity,{block,hash:b.hash})
 const [status,reason,,height,ms,blocks,age,epoch]=decode(['uint8','uint8',...Array(6).fill('uint64')],stamp)
 const timed=()=>clock()-Number(ms)<15000&&Number(ms)<=clock()+1500
 check(status===0n&&reason===0n&&height>0n&&age<15000n&&timed(),'NATIVE_STALE_PIN')
 const query=async(a,data,types)=>decode(types,await read(a,data))
 const user=p.roles.account,index=p.source.asset,asset=coder.encode(['uint32'],[index])
 const [[pin,time],[instrument],[hyper],[arb]]=await Promise.all([
  query(tag,'0xbdbd3099'+coder.encode(['uint64'],[14999]).slice(2),['uint64','uint64']),
  query('80a',asset,['tuple(string,uint32,uint8,uint8,bool)']),
  query('809','0x',['uint64']),query('64','0xa3b1b31d',['uint256'])])
 check(pin===height&&time===ms&&hyper===height&&arb===BigInt(b.number)&&instrument[0]==='HYPE'&&instrument[2]===2n,'NATIVE_ANCHOR')
 const [[mark],[oracle],[bid,ask],[size],[equity,used],funding]=await Promise.all([
  query('806',asset,['uint64']),query('807',asset,['uint64']),query('80e',asset,['uint64','uint64']),
  query('813',coder.encode(['address','uint32'],[user,index]),['int64','uint64','int64','uint32','bool']),
  query('80f',coder.encode(['uint32','address'],[0,user]),['int64','uint64','uint64','int64']),
  query('8ef','0x14818eaf'+asset.slice(2),['int64','uint64','uint64']).catch(()=>null)])
 const [after,sealed]=await Promise.all([call('eth_getBlockByNumber',[b.number,false]),read(tag,'0x200d2ed2')])
 check(after?.hash===b.hash&&sealed===stamp&&timed(),'NATIVE_REORG_OR_STALE')
 if(diagnostic&&mark>0n&&oracle>0n&&(!bid||!ask||ask<=bid))return text({...identity,state:'INCOMPLETE_BOOK',height,ms,age,epoch,arb,account:user,
  mark18:mark*10n**14n,oracle18:oracle*10n**14n,bid18:bid?bid*10n**14n:null,ask18:ask?ask*10n**14n:null,
  position:size*10n**16n,free:equity>used?equity-used:0n,used,equity})
 check(mark>0n&&oracle>0n&&bid>0n&&ask>bid,'NATIVE_BOOK')
 const abs=x=>x<0n?-x:x
 const distance=abs(mark-oracle)*10000n
 return text({...identity,state:'PINNED',height,ms,age,blocks,epoch,arb,account:user,szDecimals:2,
  mark18:mark*10n**14n,oracle18:oracle*10n**14n,bid18:bid*10n**14n,ask18:ask*10n**14n,
  position:size*10n**16n,free:equity>used?equity-used:0n,used,equity,
  paidFunding:funding&&funding[2]>0n&&funding[2]<=height&&funding[1]<=ms?{rate10:funding[0],time:funding[1],height:funding[2]}:null,
  spreadOK:distance<=oracle*100n,gapBps:(distance+oracle-1n)/oracle})
}
function compare(x,report){
 if(x?.state!=='PINNED')return 'EXTERNAL_ONLY'
 const m=report.market,p=m?.prices,d=m?.dedicated
 if(!p||!d||report.chain!==x.chain||report.ledger?.vault?.account!==x.account||p.index!==x.asset||
   Math.abs(Number(x.ms)-p.time)>15000||Math.abs(Number(x.ms)-d.at)>15000)return 'NATIVE_UNPAIRED'
 const differs=(a,b)=>{a=BigInt(a);b=BigInt(b);return (a>b?a-b:b-a)*100n>b}
 if(!x.spreadOK)return 'NATIVE_PRICE_DIVERGENCE'
 if(differs(x.mark18,p.mark)||differs(x.oracle18,p.oracle))return 'NATIVE_PRICE_CHANGED'
 if(x.position!==d.position||x.free!==d.free)return 'NATIVE_ACCOUNT_CHANGED'
 return 'NATIVE_MATCH'
}
module.exports={observe,compare,decode,declarations,bundle}
