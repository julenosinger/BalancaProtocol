'use strict'
// Build only the read-side accounting and paired RPC primitives. Extracted
// bodies come from pinned sources. No constructor for the financial executor,
// grant, queue attachment, writable state or transport for sending a transaction.
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
const {isDeepStrictEqual:same}=require('node:util')
const {sha,check}=require('../audit/seal.cjs')
const {build}=require('../../../vault/node_modules/esbuild')
const root=path.resolve(__dirname,'../..')
const pins={
 'live2311/cost-policy.cjs':'0c715202644de7b60d7c53efcf27b8657479307a',
 'live2311/ledger2311a.cjs':'5b6707712a7600ceac1403c28540bb835973658e',
 'live2312a/policy.cjs':'d2afb82595a822693d17944f2080712bcd81b683',
 'live2312a/read-entry.cjs':'e9dea509178b0dcd4418c4839fa97940a674832c',
 'live239/network.cjs':'d595444873e2b3d77db4ce7ab45bd16204e15191',
 'live239/release.json':'dbeeee7b5d4291de058f1bedfc3e008537493752',
 'v5/tokens23.cjs':'052fdbcd51b540ccef84b27be4ea2903e4af5727'
}
function sealed(file){
 const bytes=fs.readFileSync(path.join(root,file))
 check(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')===pins[file],'READER_DRIFT')
 return bytes.toString('utf8')
}
const word=v=>typeof v==='string'&&/^0x[a-f0-9]{64}$/.test(v)&&BigInt(v)>0n
function normalize(records){
 check(Array.isArray(records)&&records.length>=12&&records.length<=18,'ARCHIVE_COUNT')
 const hashes=new Set()
 return records.map((x,j)=>{
  check(x.nonce===j&&Number.isSafeInteger(x.block)&&x.block>(j?records[j-1].block:0)&&
   x.confirmed===true&&word(x.hash)&&word(x.blockHash)&&!hashes.has(x.hash)&&
   ['settle','unwrap'].includes(x.kind),'ARCHIVE_ORDER')
  hashes.add(x.hash)
  const {kind,hash,blockHash,block,nonce,confirmed,gas,cost,limit}=x
  const settle=kind==='settle'
  const row={kind,hash,blockHash,block,nonce,confirmed,gas,cost,limit}
  if(settle)check(typeof x.buy==='boolean','ARCHIVE_SIDE')
  for(const n of [gas,cost,limit,settle?x.fee:x.amount])
   check(typeof n==='string'&&/^[1-9][0-9]{0,77}$/.test(n),'ARCHIVE_AMOUNT')
  check(BigInt(gas)<=BigInt(limit)&&BigInt(cost)%BigInt(gas)===0n,'ARCHIVE_GAS')
  return settle?{...row,buy:x.buy,fee:x.fee}:{...row,amount:x.amount}
 })
}
function seed(){
 return normalize(require('../../lab/read02.cjs').reference().records)
}
function archive(rows){
 const records=normalize(rows)
 check(same(records.slice(0,12),seed()),'ARCHIVE_PREFIX')
 return JSON.stringify(records)
}
function verifyArchive(raw,digest){
 check(typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest)&&raw.length<=65536&&sha(raw)===digest,'ARCHIVE_PIN')
 const rows=JSON.parse(raw)
 check(archive(rows)===raw,'ARCHIVE_SHAPE')
 return rows
}
function source(){
 const slice=(key,left,right)=>{
  const s=sealed(key)
  check(s.split(left).length===2&&s.split(right).length===2&&s.indexOf(left)<s.indexOf(right),'READER_SOURCE')
  return s.slice(s.indexOf(left),s.indexOf(right))
 }
 const cost='live2311/cost-policy.cjs',policy='live2312a/policy.cjs'
 const constants=slice(cost,'const settleCaps=','const max=')+slice(cost,'const dec=','function fmt(')
 const ledger=slice('live2311/ledger2311a.cjs','const max=','function schedule(')
 const pricing=slice(policy,'const ceil=','const key=')+slice(policy,'function sample(','function fence(')
 const network=slice('live239/network.cjs','const paired=','async function balances(')
 const entry=slice('live2312a/read-entry.cjs','const ok=','module.exports=')
 sealed('v5/tokens23.cjs')
 const pin=require('../../v5/tokens23.cjs').resolve(99901)
 const c=JSON.parse(sealed('live239/release.json'))
 return [
 'const c='+JSON.stringify(c),
 'const pin='+JSON.stringify(pin),
 constants,
 'const {coverage,reconcile}=(()=>{',ledger,'return {coverage,reconcile}})()',
 'const table=(()=>{',pricing,'return table})()',
 'const network=(()=>{',network,'return {paired,head,pinCode}})()',
 'const binder=(net=>{',
 "const erc=new E.Interface(['function balanceOf(address) view returns(uint256)'])",
 entry,'return bind02})(network)'
 ].join('\n')
}
// The sealed entry is left intact on disk. Replace scheduling only in
// the derived reader, with exact matches to the already hash-pinned text.
// Pending, latest, gas and the terminal block recheck remain ordered.
function scheduled02(input){
 const replace=(before,after)=>{
  check(input.split(before).length===2,'READER_SCHEDULE_DRIFT')
  input=input.replace(before,()=>after)
 }
 replace(` let tail=Promise.resolve(),count=0
 function send(m,p){
  const out=tail.then(async()=>{
   ok(!signal.aborted&&++count<=36)
   const x=await read(source,m,p,signal)
   ok(!signal.aborted&&x!==undefined&&x!==null)
   return x
  })
  tail=out
  return out
 }
`,` let count=0
 async function send(m,p){
   ok(!signal.aborted&&++count<=36)
   const x=await read(source,m,p,signal)
   ok(!signal.aborted&&x!==undefined&&x!==null)
   return x
 }
`)
 replace(`const finalized=await r.getBlock('finalized'),anchor=await r.getBlock(last.block)`,`const [finalized,anchor]=await Promise.all([r.getBlock('finalized'),r.getBlock(last.block)])`)
 replace(`  const balance={native:String(BigInt(await send('eth_getBalance',[addr,h]))),whype:await token(c.tokens[0]),
   usdc:await token(c.tokens[1]),nonce:await nonce(h)}
`,`  const [native,pinnedNonce]=await Promise.all([send('eth_getBalance',[addr,h]),nonce(h)])
  const [whype,usdc,observedPending]=await Promise.all([token(c.tokens[0]),token(c.tokens[1]),nonce('pending')])
  const balance={native:String(BigInt(native)),whype,usdc,nonce:pinnedNonce}
`)
 // Tagged token balances are immutable, the pending nonce shares their
 // envelope only after the tagged nonce. Latest, gas and re-anchor still
 // require complete replies from the preceding stage.
 replace("  const pending=await nonce('pending')","  const pending=observedPending")
 return input
}
async function compile02(records){
 const raw=archive(records)
 const code=[
 "import {WorkerEntrypoint} from 'cloudflare:workers'",
 "import {pipeline} from '../../infra2312a/pipeline.mjs'",
 "import {Interface,toQuantity,isHexString,keccak256,sha256,toUtf8Bytes} from '../../../vault/node_modules/ethers/lib.esm/index.js'",
 "const E={Interface,toQuantity,isHexString,keccak256,sha256,toUtf8Bytes}",
 "import {feeQueue} from './pacing.cjs'",
 "import {pairedGas} from './paired-gas.cjs'",
 scheduled02(source()),
 'const records=JSON.parse('+JSON.stringify(raw)+'),seal="0x'+sha(raw)+'"',
 fs.readFileSync(path.join(__dirname,'readers-price.mjs'),'utf8')
 ].join('\n')
 const result=await build({stdin:{contents:code,resolveDir:__dirname},external:['cloudflare:workers'],platform:'browser',
   format:'esm',target:'es2022',bundle:true,minify:true,write:false,define:{READS_ONLY_2312A:'true'}})
 return result.outputFiles[0].text
}
module.exports={seed,archive,verifyArchive,compile02,normalize,source,pins,scheduled02}
