import {read} from './receipt-read.mjs'
const button=document.getElementById('verify'),status=document.getElementById('status')
let timer
async function verify(){
 if(button.disabled)return
 clearTimeout(timer);button.disabled=true
 try{
  const r=await read()
  status.textContent=(r.finalized?'Criação finalizada e códigos conferidos nas duas fontes.':'Incluída. Ainda aguardando a finalidade.')+
   ' Blocos finalizados na Kinetiq e no PublicNode · '+r.heights.map(x=>x.toLocaleString('pt-BR')).join(' e ')+'.'
  status.className=r.finalized?'ok':''
  if(!r.finalized)timer=setTimeout(verify,60000)
 }catch{
  status.textContent='Não foi possível confirmar a finalidade nas duas fontes agora. Não reenvie a transação.'
  status.className='error';timer=setTimeout(verify,90000)
 }finally{button.disabled=false}
}
button.onclick=verify
verify()
