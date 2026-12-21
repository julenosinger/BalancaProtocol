'use strict'
const P=require('../../vault/positions.cjs'),{scope}=require('./activation.cjs')
function seal(proof,p,rotationHash,expires,generation,budgets,maxPrice){
 const base=require('./one-cycle.cjs').makePlan(proof,p,expires,generation,budgets)
 const {id,...fields}=base
 fields.maxPrice=String(maxPrice);fields.rotationHash=rotationHash;fields.profileHash=P.digest(p)
 const grant={...fields,id:P.digest(fields)}
 scope(grant,p)
 return Object.freeze(grant)
}
module.exports={seal}
