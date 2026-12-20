const test=require('node:test'),assert=require('node:assert/strict')
const {Wallet}=require('../../vault/node_modules/ethers')
const {pins}=require('../config.cjs'),{checkIdentity}=require('../key-preflight.cjs')
test('offline preflight uses only ephemeral keys and redacts failure reasons',()=>{
 const wallet=Wallet.createRandom(),second=Wallet.createRandom()
 const config={...pins,witness:wallet.address,reconciler:second.address}
 for(const [role,local] of [['witness',wallet],['reconciler',second]]){
  assert.equal(checkIdentity(role,local.privateKey,config,config),local.address)
  for(const value of [undefined,'',Wallet.createRandom().privateKey,'0x'+'0'.repeat(64)]){
   assert.throws(()=>checkIdentity(role,value,config,config),e=>/KEY/.test(e.message)&&!e.message.includes('0x'))
  }
  assert.throws(()=>checkIdentity(role,local.privateKey,{...config,operator:local.address},config),/ROLE_COLLISION/)
  assert.throws(()=>checkIdentity(role,local.privateKey,{...config,[role]:pins.operator},config),/KEY_MISMATCH/)
 }
 assert.throws(()=>checkIdentity('witness',wallet.privateKey,pins),/GUARDIAN/)
 assert.throws(()=>checkIdentity('treasury',wallet.privateKey,pins),/UNSUPPORTED/)
})
