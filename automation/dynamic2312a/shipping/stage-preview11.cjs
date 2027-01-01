'use strict'
// Pure transformation of two previously published static assets. No RPC,
// HTML injection, provider selection or automatic financial activation.
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex')
const pins=Object.freeze({
 html:'87e81a5b1b0b8e8c77e6733c44662215bce58c131e9cda6d72822c83ab8ca955',
 reader:'8193cdb9c8764856a79bc64112e1118aa24f4642789e3fa91d316a5e56500c8a'
})
function stage(html,reader){
 if(sha(html)!==pins.html||sha(reader)!==pins.reader)throw Error('PREVIEW_11_DRIFT')
 const event=" field.addEventListener('input',warm.stop)"
 if(reader.split(event).length!==2)throw Error('INTEREST_DRIFT')
 // An empty or incomplete decimal must not destroy outstanding page or
 // first-connect interest. Re-enter the same bounded lease, never allocate
 // attempts on each keystroke. An active order remains the sole reader.
 const body=reader.replace(event,` field.addEventListener('input',()=>{
  warm.stop()
  if(/^(?:0+(?:\\.0*)?|\\d+\\.)?$/.test(input()))wake()
 })`)
 new (require('node:vm').Script)(body)
 return {chain:99901,reader:body,readerSha256:sha(body),original:pins,enabled:false}
}
module.exports={stage,pins}
