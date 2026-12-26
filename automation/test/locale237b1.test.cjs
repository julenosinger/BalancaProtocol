'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const lang=require('../../vault/language236.cjs')
const pref=(q,v)=>lang.resolveLanguage(q,key=>{a.equal(key,'prommx-language');return v})
test('B.1 new visits use English regardless of invalid storage or query values',()=>{
 for(const q of ['','?lang=es','?v5=99801&lang=','?lang=pt-BR','?lang=constructor'])a.equal(pref(q,'xx'),'en')
 a.equal(lang.resolveLanguage('',()=>{throw Error('storage disabled')}),'en')
})
test('B.1 explicit stored preference applies when a temporary link is absent',()=>{
 a.equal(pref('','pt'),'pt')
 a.equal(pref('?lang=invalid','pt'),'pt')
 a.equal(pref('?v5=99901','en'),'en')
})
test('B.1 URL language is read only and overrides both stored languages',()=>{
 for(const code of ['en','pt'])for(const other of ['en','pt']){
  a.equal(lang.resolveLanguage('?lang='+code,()=>{throw Error('do not consult storage')}),code)
  a.equal(pref('?v5=99801&lang='+code,other),code)
  a.equal(pref('',other),other)
 }
})
test('B.1 transaction, hedge and activity status use the same glossary',()=>{
 for(const [key,value] of Object.entries({'Review transaction':'Revisar transação','Hedge Margin Management':'Gestão de margem de hedge','Finalized':'Finalizada','Review · 180s · evidence rechecked before wallet':'Revisão · 180s · evidências conferidas antes da carteira','User rejected · 4001':'Recusada pelo usuário · 4001','  Balance: ':'  Saldo: '}))a.equal(lang.localize(key),value)
})
test('B.1 technical identifiers, numbers, control strings and external messages stay verbatim',()=>{
 for(const x of ['0xC80648b76312C2F0D8867811e0a4488F6CA001F6','0x095ea7b3','0x1863d','0.000000001 WHYPE','12,39 USDC','{"Swap":"Approval"}','eth_sendTransaction','constructor','__proto__','Unsupported method returned by wallet','<b>Pending</b>'])a.equal(lang.localize(x),x)
 a.equal(lang.localize('Submitted · 0xabc · awaiting receipt'),'Enviada · 0xabc · aguardando recibo')
})
test('B.1 a second translation pass does not modify the output',()=>{
 const {labels}=require('../../vault/pt237b1.cjs')
 for(const en of Object.keys(labels)){
  const pt=lang.localize(en)
  a.equal(lang.localize(pt),pt,en)
 }
})
