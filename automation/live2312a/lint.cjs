'use strict'
const path=require('node:path'),fs=require('node:fs')
const tool=n=>require(path.resolve(process.argv[2],'node_modules',n))
const ts=tool('typescript'),{ESLint}=tool('eslint')
const files=['vault/modal2312a.cjs','worker/parallel2312a.mjs','vault/preflight2312a.cjs','vault/review2312a.cjs',...fs.readdirSync('automation/live2312a').filter(x=>x.endsWith('.cjs')).map(x=>'automation/live2312a/'+x),'worker/parallel2312.mjs','vault/draft2312.cjs','vault/finalized2312.cjs','vault/refusal2312.cjs','vault/priority2312.cjs',...fs.readdirSync('automation/live2312').filter(v=>v.endsWith('.cjs')).map(v=>'automation/live2312/'+v),'automation/operational19.cjs','worker/parallel2311b.mjs','monitor.js','vault/atomic232.cjs','vault/renew2311a.cjs','vault/direct-model2311a.cjs','vault/direct2311a.cjs','vault/direct-abi2311a.cjs','worker/parallel2311a.mjs','worker/pool-proofs2311a.cjs','vault/market234.cjs','vault/forge-ui.cjs','automation/test/executor2311a.test.cjs','vault/sale2311.cjs','automation/test/sale2311.test.cjs','vault/intent239-ui.cjs','vault/gas2311.cjs','automation/test/gas2311.test.cjs','automation/test/pipeline2311.test.cjs','vault/public-lp2311.cjs','vault/lp2311-model.cjs','worker/parallel2311.mjs','vault/quote-start2311.js','automation/test/public-lp2311.test.cjs','automation/v5/operations232.cjs',...fs.readdirSync('automation/live2311').filter(n=>n.endsWith('.cjs')).map(n=>'automation/live2311/'+n),'vault/paired2310.cjs','vault/paired-ui2310.cjs','vault/fees2310.cjs','vault/liquidity-ui.cjs','vault/operations.cjs','vault/operation-log.cjs','vault/intent239-ui.cjs','vault/intent-route239.cjs','vault/dashboard.cjs','vault/bundle-settlement239.cjs','worker/parallel2310.mjs','automation/live2310/check.cjs','automation/live2310/delta.cjs','automation/live2310/inspect.cjs','automation/test/fees2310.test.cjs','automation/test/paired2310.test.cjs','automation/test/margin-state2310.test.cjs','automation/test/margin237.browser.cjs']
;(async()=>{
 const cli=new ESLint({overrideConfigFile:true,overrideConfig:[{files:['**/*.cjs','**/*.mjs','**/*.js'],rules:{
 'no-dupe-keys':'error','no-dupe-args':'error','no-unreachable':'error','no-unsafe-finally':'error',
 'no-fallthrough':'error','no-constant-binary-expression':'error','no-self-assign':'error','no-async-promise-executor':'error'
 }}]})
 const results=await cli.lintFiles(files)
 for(const r of results)for(const x of r.messages)console.log('LINT2310',path.basename(r.filePath),x.line,x.message)
 if(results.some(r=>r.errorCount))process.exitCode=1
 const roots=['vault/preflight2312a.cjs','vault/review2312a.cjs','automation/live2312a/reliability.cjs','automation/live2312a/policy.cjs','vault/draft2312.cjs','vault/finalized2312.cjs','vault/refusal2312.cjs','vault/priority2312.cjs','automation/live2312/policy.cjs','vault/gas2311.cjs','vault/lp2311-model.cjs','automation/live2311/cost-policy.cjs','vault/paired2310.cjs','vault/fees2310.cjs'].map(n=>path.resolve(n))
 const program=ts.createProgram(roots,{allowJs:true,checkJs:true,resolveJsonModule:true,noEmit:true,skipLibCheck:true,
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.Node16,moduleResolution:ts.ModuleResolutionKind.Node16,
  typeRoots:[path.join(process.argv[2],'node_modules/@types')]})
 for(const src of roots){
  const unit=program.getSourceFile(src)
  if(!unit)throw Error('Missing module '+src)
  const issues=[...program.getSyntacticDiagnostics(unit),...program.getSemanticDiagnostics(unit)]
  for(const d of issues)console.log('TYPE2310',path.basename(src),unit.getLineAndCharacterOfPosition(d.start).line+1,ts.flattenDiagnosticMessageText(d.messageText,' '))
  if(issues.length)process.exitCode=1
 }
 console.log('STATIC2310',files.length,roots.length)
})().catch(e=>{console.error(e.message);process.exitCode=1})
