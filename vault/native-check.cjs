// Isolated 998/999 lab nodes only. Feed exact ABI responses to the native guard.
// The RPC probes and actual public account validation are separate.
const e=require('ethers'),assert=require('node:assert/strict')
const c=require('./compile.cjs')
const coder=e.AbiCoder.defaultAbiCoder()
async function run(chain,port){
 const p=new e.JsonRpcProvider('http://127.0.0.1:'+port,undefined,{cacheTimeout:-1,batchMaxCount:1})
 p.pollingInterval=25
 try{
  assert.match(await p.send('web3_clientVersion',[]),/anvil/i)
  assert.equal((await p.getNetwork()).chainId,BigInt(chain))
  const [t,g,a,b,d,r]=await p.listAccounts(),base='0x'+'55'.repeat(20)
  const deploy=async(name,...args)=>{
   const x=await new e.ContractFactory(c[name].abi,c[name].bytecode,t).deploy(...args)
   await x.waitForDeployment();return x
  }
  const send=async tx=>(await tx).wait()
  const code=(address,value)=>p.send('anvil_setCode',[address,value])
  await code(base,await p.getCode((await deploy('Mock',18)).target))
  const vault=await deploy('BalancaAMM',base,(await deploy('Mock',6)).target,t.address,g.address,a.address,b.address,50n*10n**18n,10n**18n)
  const h=await deploy('HedgeMandate',vault.target,d.address,r.address)
  await send(h.setRisk(10n**20n,10n**20n,100,10n**20n))
  await send(vault.bindMandate(h.target))
  const market=await h.marketId(),at=(await p.getBlock('latest')).timestamp
  const args=[d.address,market,1,-4n*10n**17n,500,at-3,e.id('a')]
  await send(h.connect(g).attestPosition(args))
  const other=args.with(5,at-1).with(6,e.id('b'))
  const commit=h.connect(r).reconcilePosition
  await assert.rejects(commit.staticCall(args[6],other),/L1Read/)
  // Bind each stub to the expected calldata. A wrong address, selector or index reverts.
  async function stub(address,inputs,types,values){
   const input=coder.encode(...inputs)
   const output=coder.encode(types,values)
   const length=e.toBeHex(e.dataLength(output),2).slice(2)
   const gate='366000600037366000207f'+e.keccak256(input).slice(2)+'1460345760006000fd5b'
   const offset=e.toBeHex(gate.length/2+15,2).slice(2)
   const body='61'+length+'61'+offset+'60003961'+length+'6000f3'
   assert.equal(body.length,30)
   await code(e.toBeHex(address,20),'0x'+gate+body+output.slice(2))
  }
  const index=chain===998?135:159
  const symbol=coin=>stub(0x80a,[['uint32'],[index]],['tuple(string,uint32,uint8,uint8,bool)'],[[coin,1,2,10,false]])
  const size=n=>stub(0x800,[['address','uint16'],[d.address,index]],['int64','uint64','int64','uint32','bool'],[n,0,0,1,false])
  await symbol('OTHER')
  await assert.rejects(commit.staticCall(args[6],other),/wrong market/)
  await symbol('HYPE');await size(-10)
  await stub(0x80f,[['uint32','address'],[0,d.address]],['int64','uint64','uint64','int64'],[400,60,0,0])
  await assert.rejects(commit.staticCall(args[6],other),/L1Read mismatch/)
  await size(-40);await send(commit(args[6],other))
  assert.equal(await h.margin(),340n);assert.equal(await h.riskBreach(),false)
  await size(0)
  assert.equal(await h.riskBreach(),true)
  console.log('PASS isolated HyperEVM ABI guard',chain,'unavailable read, wrong symbol, scale, conflicting position, margin clamp, drift')
 }finally{p.destroy()}
}
run(998,18674).then(()=>run(999,18675)).catch(err=>{console.error(err);process.exitCode=1})
