const fs=require('fs'),esbuild=require('esbuild')
const file=(path)=>fs.readFileSync(path,'utf8'), uri=(path,type)=>'data:'+type+';base64,'+fs.readFileSync(path).toString('base64')
const script=esbuild.buildSync({entryPoints:['main.js'],write:false,bundle:true,target:'es2020',minify:true,legalComments:'none',define:{DEV:String(process.argv.includes('test'))}}).outputFiles[0].text
const font=(name,w,face)=>'@font-face{font-family:'+face+';font-weight:'+w+';src:url('+uri('node_modules/@fontsource/'+name+'/files/'+name+'-latin-'+w+'-normal.woff2','font/woff2')+') format("woff2");font-display:swap;}'
const css=font('anton',400,'Anton')+font('barlow-condensed',700,'BC')+font('barlow-condensed',800,'BC')+font('barlow',600,'Barlow')+font('barlow',700,'Barlow')+file('style.css').replaceAll('url(art)',()=> 'url('+uri('art.png','image/png')+')').replace(/url\((pier|alpine|neon|canyon|ridge|works|array)\)/g,(_,name)=>'url('+uri(name+'.jpg','image/jpeg')+')')
const extra=file('controls.css')
const credits=['three','peerjs','peerjs-js-binarypack','@msgpack/msgpack','eventemitter3','sdp','@fontsource/anton','@fontsource/barlow','@fontsource/barlow-condensed'].map(m=>file('node_modules/'+m+'/LICENSE')).concat(file('node_modules/webrtc-adapter/LICENSE.md')).join('\n')
let html=file('shell.html').replace('/*STYLE*/',()=>css+extra).replace('/*SCRIPT*/',()=>script.replace(/<\/script/gi,'<\\/script')).replace('/*CREDITS*/',()=>credits)
fs.mkdirSync('../output',{recursive:true})
fs.writeFileSync('../output/index.tmp',html);fs.renameSync('../output/index.tmp','../output/index.html')
// Go embeds the release page at compile time. Keep test builds out of the host.
if(!process.argv.includes('test')){
 fs.copyFileSync('../output/index.html','host/index.tmp')
 fs.renameSync('host/index.tmp','host/index.html')
}
console.log('Built Blockline',html.length)
