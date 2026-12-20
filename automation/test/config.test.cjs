const test=require('node:test'),assert=require('node:assert/strict')
const {vars,pins,validate,reason,check}=require('../config.cjs')
const {DatabaseSync}=require('node:sqlite')
const fs=require('node:fs')
test('strictly disabled build accepts only pinned testnet simulations',()=>{
 validate(vars)
 for(const k of Object.keys(vars)){
  for(const v of [undefined,'',true,'mainnet','99901'])assert.throws(()=>validate({...vars,[k]:v}))
 }
 for(const k of ['AUTOMATION_ENABLED','AUTO_HEDGE_ENABLED','DRY_RUN'])assert.throws(()=>validate({...vars,[k]:String(vars[k]!=='true')}))
})
test('a secret in this environment fails closed without echoing it',()=>{
 for(const key of ['REPORTER','VERIFIER','WITNESS','OPERATOR','RECONCILER','GUARDIAN','OWNER']){
  assert.throws(()=>validate({...vars,[key+'_PRIVATE_KEY']:'never-output'}),e=>reason(e)==='UNEXPECTED_SECRET')
 }
 assert.equal(reason(new Error('never-output')),'SOURCE_OR_VALIDATION_FAILED')
 assert.throws(()=>check(false,'never-output'),e=>!reason(e).includes('never-output'))
})
test('D1 schema reapplication cannot undo a stop or duplicate an audit slot',()=>{
 const db=new DatabaseSync(':memory:')
 const schema=fs.readFileSync(__dirname+'/../schema.sql','utf8')
 db.exec(schema)
 assert.throws(()=>db.exec('UPDATE controls SET stopped=0'))
 db.exec('UPDATE controls SET emergency_stop=1,generation=generation+1')
 db.exec(schema)
 assert.equal(db.prepare('SELECT emergency_stop FROM controls WHERE market=?').get(pins.market).emergency_stop,1)
 const insert=db.prepare('INSERT INTO cycles VALUES(?,?,?,?,?)')
 insert.run(pins.market,1,1,'ERROR','{}')
 assert.throws(()=>insert.run(pins.market,1,1,'OK','{}'))
 assert.throws(()=>insert.run(pins.market,2,2,'OK','not-json'))
 db.close()
})
