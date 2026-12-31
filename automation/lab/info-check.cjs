'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {sample,envelope,admission}=require('./info-envelope.cjs')
const plan={chains:2,review:130,extraSamples:0,secondWindows:0}
const wave=(ordinary,secondWindows=0,extraSamples=0)=>envelope({...plan,ordinary,secondWindows,extraSamples})
test('two observed 260-unit waves exceed the guaranteed 472 under historical pressure',()=>{
 a.equal(sample,65)
 a.deepEqual(wave(598),{protectedCost:520,ordinaryRoom:550,total:1248,shortfall:48,fits:false,certified:0,deploymentAllowed:false})
 a.equal(wave(520,2).shortfall,12)
 a.equal(wave(520,1).fits,true)
 a.equal(wave(520,8).fits,false)
})
test('bound each re-read including the reconciler without assuming all histories always fit',()=>{
 for(let extra=0;extra<=2;extra++)for(let j=0;j<=8+extra;j++){
   const good=wave(0,j,extra).ordinaryRoom
   a.equal(wave(good,j,extra).total,1200)
   a.equal(wave(good+1,j,extra).shortfall,1)
 }
 a.equal(wave(0,10,2).protectedCost,860)
 a.equal(wave(0,10,2).ordinaryRoom,210)
})
test('no double allowance on network change, rolling expiry, early deferral, readmission',()=>{
 const before=[{at:59000,units:520}]
 a.equal(admission(plan,before,60000,60).defer,true)
 a.equal(admission(plan,before,118999,60).defer,true)
 a.equal(admission(plan,before,119000,60).defer,false)
 a.equal(admission({...plan,secondWindows:2},[],60000,520).defer,true)
 a.equal(admission({...plan,chains:1,extraSamples:1,secondWindows:5},[],60000,520).defer,false)
 a.throws(()=>admission(plan,before,100,520))
 a.throws(()=>wave(0,9))
 a.throws(()=>wave(-1))
})
