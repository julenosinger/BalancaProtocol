import {WorkerEntrypoint} from 'cloudflare:workers'
// Only a private service binding may ask for this single pre-approved pair.
// A lost response always re-enters recovery. Inclusion is not finality.
export default class extends WorkerEntrypoint{
 fetch(){return new Response(null,{status:404})}
 async advance(...args){
  if(args.length||this.env.AUTOMATION_ENABLED!=='true'||this.env.DRY_RUN!=='false'||this.env.MAX_DAILY_WRITES!=='2')
   return {state:'BLOCKED'}
  const reference=await this.env.VERIFIER.update()
  if(!['INCLUDED','FINALIZED'].includes(reference.state))return {reference}
  return {reference,market:await this.env.REPORTER.update()}
 }
}
