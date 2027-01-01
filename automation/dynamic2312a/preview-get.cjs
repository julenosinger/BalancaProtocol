'use strict'
// Public GET /intent/fees only. Reproduce from a verified local copy of the
// previous index.js. No Worker, credentials, deploy command or private inputs.
const {createHash}=require('node:crypto')
const change={
 "worker": "prommx-2312a-preview",
 "chain": 99901,
 "method": "GET",
 "path": "/intent/fees",
 "file": "index.js",
 "before": {
  "version": "ad87de81-94df-4284-ad2b-c7397e846635",
  "sha256": "69e764459df8cf8ba6202e379ad639eabf6365addd8626f0598ce72faba79335"
 },
 "after": {
  "version": "5fbb45f0-8d0e-42e5-a499-7fd8a87ca1f5",
  "deployment": "f0da3aa1-1453-4471-88bf-fed90926a6b6",
  "sha256": "a8d8e859fafd014b36e4073e14993852bc40101da322b334b6e1ed551a898ebc"
 },
 "unchanged": {
  "candidate.mjs": "832456091d366b1e815875d5d4ed8b374646e1b65da433e9ff7e050d18ec269d"
 },
 "edits": [
  [
   "'SOURCE_TIMEOUT','CANDLE_UNAVAILABLE','CANDLES_UNAVAILABLE'",
   "'SOURCE_TIMEOUT'"
  ],
  [
   " cooled={until,error,category}",
   " cooled={until,error,category,status}"
  ],
  [
   "return denied(cooled.error,429,cooled.until",
   "return denied(cooled.error,cooled.status??429,cooled.until"
  ],
  [
   "const reason=String(body?.error||''),hint=retryHint(r)",
   "const reason=typeof body?.error==='string'?body.error:'',hint=retryHint(r)"
  ],
  [
   "    const reply=rejectQuote([409,429,503].includes(r.status)?r.status:503,error,hint,attempts,faultKind(reason))",
   "    const opaque=reason==='CANDLES_UNAVAILABLE'||reason==='CANDLE_UNAVAILABLE'\n    const waitMs=opaque?Math.max(hint,2500):hint\n    const reply=rejectQuote([409,429,503].includes(r.status)?r.status:503,error,waitMs,attempts,faultKind(reason))\n    if(['CANDLES_THROTTLED','CANDLES_UNAVAILABLE','CANDLES_TIMEOUT','CANDLE_ROLLOVER',\n     'INCOMPLETE_CANDLES','STALE_CANDLES','REDUCTION_ONLY','V5_BOOK_LIMIT','ECONOMIC_AUTHORIZATION_REQUIRED','GAS_REVIEW'].includes(reason))\n     reply.headers.set('X-Quote-Reason',reason)"
  ],
  [
   "    if(attempts===1&&retry&&!hint&&deadline-now()>delay+900){",
   "    if(attempts===1&&retry&&!r.headers.has('Retry-After')&&deadline-now()>delay+900){"
  ],
  [
   "   if(!r.ok){",
   "   if(r.ok&&r.headers.has('Retry-After'))return rejectQuote(503,'UNAVAILABLE',retryHint(r),attempts,'transport')\n   if(!r.ok){"
  ]
 ]
}
function hash(text){return createHash('sha256').update(text,'utf8').digest('hex')}
function reproduce(text){
 if(typeof text!=='string'||hash(text)!==change.before.sha256)throw Error('PREVIEW_BASE')
 for(const [anchor,replacement] of change.edits){
  if(text.split(anchor).length!==2)throw Error('PREVIEW_ANCHOR')
  text=text.replace(anchor,()=>replacement)
 }
 if(hash(text)!==change.after.sha256)throw Error('PREVIEW_RESULT')
 return text
}
module.exports={change,reproduce}
