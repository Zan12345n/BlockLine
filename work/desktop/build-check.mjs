import fs from 'node:fs'
import assert from 'node:assert/strict'
import {NtExecutable,NtExecutableResource,Resource} from './build/node_modules/resedit/dist/index.js'
import {getCurrentFuseWire,FuseV1Options as opts,FuseState} from './build/node_modules/@electron/fuses/dist/index.js'
import {listPackage,extractFile} from './build/node_modules/@electron/asar/lib/asar.js'
const test=process.argv[2]
const root='desktop-cache/'+test+'/'
const file=root+'Blockline'+(test==='win32'?'.exe':'')
const wire=await getCurrentFuseWire(file)
for(const name of ['RunAsNode','EnableNodeOptionsEnvironmentVariable','EnableNodeCliInspectArguments','GrantFileProtocolExtraPrivileges'])assert.equal(wire[opts[name]],FuseState.DISABLE)
assert.equal(wire[opts.OnlyLoadAppFromAsar],FuseState.ENABLE)
const app=root+'resources/app.asar'
console.log('Verified Electron desktop flags',test,listPackage(app))
assert.equal(listPackage(app).length,6)
assert.deepEqual(extractFile(app,'game.html'),fs.readFileSync('../output/index.html'))
for(const name of ['main.cjs','preload.cjs','icon.png','icon.ico','package.json'])
 assert.deepEqual(extractFile(app,name),fs.readFileSync('desktop/'+name))
if(test==='win32'){
 const program=NtExecutable.from(fs.readFileSync(file))
 const res=NtExecutableResource.from(program)
 const vi=Resource.VersionInfo.fromEntries(res.entries)[0]
 const data=vi.getStringValues({lang:1033,codepage:1200})
 console.log(data)
 assert.equal(data.OriginalFilename,'Blockline.exe')
 assert.equal(data.ProductVersion,'1.11.1')
 const group=Resource.IconGroupEntry.fromEntries(res.entries)[0]
 console.log(group.icons.map(i=>i.width))
 assert.equal(group.icons.length,10)
}
