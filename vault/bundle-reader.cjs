const {buildSync}=require('esbuild')
buildSync({entryPoints:[__dirname+'/forge-ui.cjs'],bundle:true,platform:'browser',format:'iife',
  define:{PROMMX239:process.argv.includes('--settlement239')?'true':'false'},target:'es2022',minify:true,legalComments:'inline',outfile:__dirname+'/forge-reader.js'})
