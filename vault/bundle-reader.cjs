const {buildSync}=require('esbuild')
buildSync({entryPoints:[__dirname+'/forge-ui.cjs'],bundle:true,platform:'browser',format:'iife',
  target:'es2022',minify:true,legalComments:'inline',outfile:__dirname+'/forge-reader.js'})
