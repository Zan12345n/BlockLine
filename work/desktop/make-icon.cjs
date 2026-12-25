// Optional artwork rebuild. The game uses the included icons directly.
// Requires Inkscape 1.x and ImageMagick 6.x on the build machine.
const {execFileSync}=require('node:child_process')
const {readFileSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const source=readFileSync(join(__dirname,'icon.svg'),'utf8')
function render(input){
 return execFileSync('inkscape',['--pipe','--export-type=png','--export-width=1024','--export-filename=-'],{input,maxBuffer:8*1024*1024})
}
const full=render(source)
// At taskbar sizes give each stripe more space. At 16 px, snap the slant
// to two one-pixel steps so the orange bars remain distinct.
function compact(transform,paths,letter){
 return render(source
  .replace(/<path transform="[^"]+" fill="url\(#ember\)" d="[^"]+"\/>/,
   '<path transform="'+transform+'" fill="url(#ember)" d="'+paths+'"/>')
  .replace(/<path transform="[^"]+" fill="url\(#ink\)"/,
   '<path transform="'+letter+'" fill="url(#ink)"'))
}
const small=compact('translate(93 96) skewX(-11) scale(1.44 6.4)',
 'M0 0H23V50H0ZM38.5 0H61.5V50H38.5ZM77 0H100V50H77Z',
 'translate(257 96) skewX(-11) scale(.91 .964)')
const tiny=compact('scale(32)',
 [3,5,7].map(x=>'M'+x+' 3h1v2l-1 1v4l-1 1v2h-1v-2l1-1v-4l1-1Z').join(''),
 'translate(288 96) skewX(-11) scale(.84 .964)')
function raster(size){
 const artwork=size<=20?tiny:size<=32?small:full
 return execFileSync('convert',['png:-','-filter','Lanczos','-resize',size+'x'+size,'-strip','-define','png:exclude-chunk=date,time','png32:-'],{input:artwork,maxBuffer:4*1024*1024})
}
writeFileSync(join(__dirname,'icon.png'),raster(512))

// Windows accepts RGBA PNG entries in ICO files since Vista.
const sizes=[16,20,24,32,40,48,64,96,128,256]
const header=Buffer.alloc(6+16*sizes.length)
header.writeUInt16LE(1,2)
header.writeUInt16LE(sizes.length,4)
let offset=header.length
const images=sizes.map((size,i)=>{
 const data=raster(size)
 const entry=6+16*i
 header[entry]=header[entry+1]=size===256?0:size
 header.writeUInt16LE(1,entry+4)
 header.writeUInt16LE(32,entry+6)
 header.writeUInt32LE(data.length,entry+8)
 header.writeUInt32LE(offset,entry+12)
 offset+=data.length
 return data
})
writeFileSync(join(__dirname,'icon.ico'),Buffer.concat([header,...images]))
