'use strict'
// Reuse compiler/source pins and unsigned assembly. No signer or network calls.
const {ceremony2311a:ceremony,fixture:legacy}=require('./ceremony.cjs')
function fixture(chain=99901){
 const {bootstrapPrice,...rest}=legacy(chain)
 return {...rest,priceCeiling:'100000000'}
}
if(require.main===module){
 const file=process.argv[2]
 if(!file)throw Error('Use a public 2311A JSON file or --local-fixture')
 const demo=file==='--local-fixture'
 const p=ceremony(demo?fixture():JSON.parse(require('node:fs').readFileSync(file,'utf8')))
 if(demo){
  p.state='SYNTHETIC_ADDRESSES_TEST_ONLY_DO_NOT_SUBMIT'
  for(const a of p.actions)delete a.data
 }
 process.stdout.write(JSON.stringify(p,null,2)+'\n')
}
module.exports={ceremony,fixture}
