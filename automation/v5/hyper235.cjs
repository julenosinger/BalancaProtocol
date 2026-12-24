'use strict'
// HyperEVM eth_call can run in the next block context even for a numbered
// selector. Bind the actual L1Read batch to its own last sealed block instead.
const {Interface,AbiCoder,keccak256}=require('../readonly-ethers.mjs')
const {address,codeHash}=require('../group.cjs')
const {check,hash}=require('./finality.cjs')
const coder=AbiCoder.defaultAbiCoder()
const abi=new Interface(['function aggregate((address target,bytes callData)[]) returns(uint256,bytes[])',
 'function getCurrentBlockTimestamp() returns(uint256)','function getChainId() returns(uint256)','function getLastBlockHash() returns(bytes32)'])
const hex=x=>'0x'+x.toString(16)
const native=(addr,t,v)=>['0x'+addr.padStart(40,'0'),coder.encode(t,v)]
function decode(raw,types){
 const x=coder.decode(types,raw)
 check(coder.encode(types,x)===raw.toLowerCase(),'BAD_L1_DATA')
 return x
}
async function snapshot(call,p,clock=Date.now){
 const {chain,asset:index}=p.source,account=p.roles.account
 const calls=['getCurrentBlockTimestamp','getChainId','getLastBlockHash'].map(f=>[address,abi.encodeFunctionData(f)])
 calls.push(native('80a',['uint32'],[index]),native('800',['address','uint16'],[account,index]),
  native('80f',['uint32','address'],[0,account]),...['806','807'].map(k=>native(k,['uint32'],[index])))
 const data=abi.encodeFunctionData('aggregate',[calls])
 const [raw,id]=await Promise.all([call('eth_call',[{to:address,data},'latest']),call('eth_chainId',[])])
 const [n,r]=abi.decodeFunctionResult('aggregate',raw)
 check(n>1n&&r.length===calls.length&&hash(r[2])&&abi.encodeFunctionResult('aggregate',[n,r])===raw.toLowerCase(),'BAD_L1_DATA')
 check(+id===chain&&BigInt(r[1])===BigInt(chain),'WRONG_CHAIN')
 const height=hex(n-1n)
 const [b,code]=await Promise.all([call('eth_getBlockByNumber',[height,false]),call('eth_getCode',[address,height])])
 check(keccak256(code)===codeHash,'BYTECODE_MISMATCH')
 check(b?.number===height&&b.hash===r[2]&&BigInt(b.timestamp)<=BigInt(r[0]),'REORG')
 const time=Number(BigInt(b.timestamp))*1000,now=clock()
 check(Number.isSafeInteger(time)&&time<=now&&now-time<15000&&BigInt(r[0])*1000n<=BigInt(now),'STALE_SOURCE')
 const [asset]=decode(r[3],['tuple(string,uint32,uint8,uint8,bool)'])
 const [lots]=decode(r[4],['int64','uint64','int64','uint32','bool'])
 const [equity,used]=decode(r[5],['int64','uint64','uint64','int64'])
 const [mark,oracle]=[6,7].map(i=>decode(r[i],['uint64'])[0])
 check(asset[0]==='HYPE'&&asset[2]===2n,'SOURCE_IDENTITY')
 check(mark>0n&&oracle>0n,'INVALID_PRICE')
 return {chain,index,height,hash:b.hash,time,account,position:lots*10n**16n,free:equity>used?equity-used:0n,
  mark:mark*10n**14n,oracle:oracle*10n**14n}
}
function recheck(last,next,swap){
 check(BigInt(next.height)>=BigInt(last.height)&&next.time>=last.time,'STALE_SOURCE')
 const same=next.height===last.height
 check(!same||next.hash===last.hash,'REORG')
 check(next.account===last.account&&next.index===last.index&&next.chain===last.chain,'SOURCE_IDENTITY')
 check(next.position===BigInt(last.position)&&next.free===BigInt(last.free),'ACCOUNT_CHANGED')
 if(!swap)return true
 // Same snapshot must be identical. A later one can veto the original,
 // never replace it or increase the 1% source divergence limit.
 const agree=(a,b)=>(a>b?a-b:b-a)*100n<=b
 check(agree(next.mark,next.oracle),'PRICE_DIVERGENCE')
 for(const key of ['mark','oracle']){
  const prior=BigInt(last[key])
  check(same?next[key]===prior:agree(next[key],prior),'L1_PRICE_CHANGED')
 }
 return true
}
module.exports={snapshot,recheck}
