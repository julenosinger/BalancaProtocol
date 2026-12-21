'use strict'
// Produce isolated artifacts only, never upload, activate D1, sign or submit.
// A read-only build cannot load a grant from its environment or from an HTTP request.
const fs=require('node:fs'),path=require('node:path'),esbuild=require('../../vault/node_modules/esbuild')
const {check,postRotation}=require('../config.cjs')
const gate=require('./activation.cjs')
const {digest}=require('../../vault/positions.cjs')
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex')
async function build(out,profile,grant,approvedDigest){
 check(out&&!path.resolve(out).startsWith(path.resolve(__dirname,'../..')+path.sep),'OUTPUT_DIRECTORY')
 const id=gate.scope(grant,profile)
 check(id===approvedDigest&&digest(profile)===grant.profileHash,'PUBLIC_RELEASE_LOCKED')
 const source=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8')
 const style=source.split('<style>')[1].split('html{scroll-behavior')[0]
 const define={APPROVED_PAIR_DIGEST:JSON.stringify(id),PAIR:JSON.stringify(grant),BASE_CSS:JSON.stringify(style),
  LOGO:JSON.stringify(source.split('<header>')[1].match(/<svg.*?<\/svg>/)[0]),
  LIGHT_TOKENS:JSON.stringify(style.match(/body\.light\{([^}]+)\}/)[1])}
 if(profile.chain!==99801)define.VERIFIED_MAINNET=JSON.stringify(profile,(_,x)=>typeof x==='bigint'?String(x):x)
 fs.mkdirSync(out,{recursive:true})
 const manifest={grant:id,chain:profile.chain,expires:grant.expires,artifacts:{}}
 for(const role of ['witness','reconciler','coordinator']){
  const admin=role==='coordinator'
  const result=await esbuild.build({entryPoints:[path.join(__dirname,admin?'pair-coordinator.mjs':'pair-private.mjs')],
   format:'esm',platform:'browser',target:'es2022',bundle:true,write:false,minify:true,
   define:{...define,ROLE:JSON.stringify(role)},external:['cloudflare:workers','node:fs'],
   alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')}})
  const code=result.outputFiles[0].text
  check(code.includes(id),'INVALID_RELEASE')
  if(admin)check(!/eth_sendRawTransaction|\.signTransaction\(|WITNESS_PRIVATE_KEY|RECONCILER_PRIVATE_KEY/.test(code),'SIGNER_IN_COORDINATOR')
  else check(code.includes('eth_sendRawTransaction')&&!code.includes('ALCHEMY_API_KEY:')&&!/eth_sendTransaction|personal_sign/.test(code),'BAD_TRANSPORT')
  fs.writeFileSync(path.join(out,role+'.mjs'),code)
  manifest.artifacts[role]=hash(code)
 }
 return manifest
}
if(require.main===module)(async()=>{
 const [out,file,digest]=process.argv.slice(2)
 const {grant,profile,issuedAt,deadline,blocked,screen}=JSON.parse(fs.readFileSync(file))
 const now=Math.floor(Date.now()/1000)
 check(blocked===null&&screen===true&&Number.isSafeInteger(deadline)&&Number.isSafeInteger(issuedAt)&&
  issuedAt<=now&&grant.expires===Math.min(issuedAt+300,deadline)&&grant.expires>now+90,'PUBLIC_RELEASE_LOCKED')
 const p=grant.chain===99801?postRotation:require('../readiness.cjs').hydrate(profile)
 console.log(JSON.stringify(await build(out,p,grant,digest)))
})().catch(()=>{console.error('BUILD_DENIED');process.exitCode=1})
module.exports={build}
