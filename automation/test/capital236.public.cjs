'use strict'
// Read-only 24h non-funding ledger counts. No addresses from CLI, no order path.
const {ledger}=require('../activation21/capital236.cjs')
const p=require('../v5/runtime234.cjs').plans()[process.argv[2]]
const now=Date.now()
ledger(p,now-86400000,now).then(rows=>console.log(JSON.stringify({
 now,network:p.network,user:p.roles.account,count:rows.length,
 transfers:rows.filter(x=>x?.delta?.type==='accountClassTransfer').length
}))).catch(e=>{console.error(e.name,'LEDGER_UNAVAILABLE');process.exitCode=1})
