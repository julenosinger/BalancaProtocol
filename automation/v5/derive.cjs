'use strict'
// Compile a separate V5 source tree. Never patch a V4 file, ABI, build or manifest.
// Pin all three audited inputs and fail on any drift. No runtime delegation or upgrade.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict')
const pins={
 ReserveVault:'ff081c12f669a4781c58b3b85b0e25105483fe68c0a040625ce905df556836c4',
 BalancaAMM:'bd1887a3d7a00d804ab1c78faeccba8aa62a9dde5d707a00a9d26e9e679ebf60',
 HedgeMandate:'cefcfb42ad6bc9a3f669469bc29c6b4c1150ab1653a039947f40194cf4b8753a'
}
function derive(){
 const inputs={}
 for(const [name,hash] of Object.entries(pins)){
  const source=fs.readFileSync(path.join(__dirname,'../../vault',name+'.sol'),'utf8')
  assert.equal(crypto.createHash('sha256').update(source).digest('hex'),hash,name)
  inputs[name]=source
 }
 function patch(source,entries){
  for(const [a,b] of entries){
   assert.equal(source.split(a).length,2,a)
   source=source.replace(a,b)
  }
  return source
 }
 const core=patch(inputs.BalancaAMM,[
  ['./ReserveVault.sol','v4/ReserveVault.sol'],
  ['contract BalancaAMM','abstract contract AtomicCore'],
  ['function attest(uint128 price,uint64 time) external nonReentrant','function _attest(uint128 price,uint64 time) internal'],
  ['msg.sender==verifier&&price','price'],
  ['function observe(Market calldata m) external nonReentrant','function _observe(Market calldata m) internal'],
  ['msg.sender==reporter&&m.time','m.time'],
  ['function swap(bool','function _settle(bool'],
  ['external whenNotPaused nonReentrant returns(bytes32 id)','internal whenNotPaused returns(bytes32 id)']
 ])
 // Internal pair is reachable only through the bound vault after EIP-712 verification.
 // Order reports, emergency invalidation and collateral administration retain V4 checks.
 const mandate=patch(inputs.HedgeMandate,[
  ['function _validate(Observation calldata x) private view','function _validate(Observation calldata x) internal view'],
  ['epoch=vault.roleEpoch();operator=agent;expiry=until;maxOrder=cap;',
   'require(agent!=address(0)||(until==0&&cap==0),"revocation");epoch=vault.roleEpoch();operator=agent;expiry=until;maxOrder=cap;if(vault.hedgeMandate()==address(this))vault.riskUpdated();'],
  ['contract HedgeMandate','abstract contract PositionCore'],
  ['function attestPosition(Observation calldata x) external {\n        require(msg.sender==witness,"position witness");',
   'function _witness(Observation calldata x) internal {'],
  ['function reconcilePosition(bytes32 expectedFirst,Observation calldata x) external {\n        require(msg.sender==reconciler,"position reconciler");',
   'function _reconcile(bytes32 expectedFirst,Observation calldata x) internal {']
 ])
 return {AtomicCore:core,PositionCore:mandate}
}
if(require.main===module){
 const dir=path.join(__dirname,'src/generated')
 fs.mkdirSync(dir,{recursive:true})
 for(const [name,body] of Object.entries(derive()))fs.writeFileSync(path.join(dir,name+'.sol'),body)
}
module.exports={derive,pins}
