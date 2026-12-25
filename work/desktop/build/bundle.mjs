import {createPackage,extractFile} from '@electron/asar'
import {flipFuses,FuseVersion,FuseV1Options as opts} from '@electron/fuses'
import {NtExecutable,NtExecutableResource,Resource,Data} from 'resedit'
import {resolve,join} from 'node:path'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {strict as assert} from 'node:assert'

const root=resolve(import.meta.dirname,'..')
const target=process.argv[2]
assert.ok(['win32','linux'].includes(target))
const folder=resolve(root,'../desktop-cache',target)
const exe=join(folder,target==='win32'?'Blockline.exe':'Blockline')
const resources=join(folder,'resources')
const asar=join(resources,'app.asar')
const stage=fs.mkdtempSync(join(tmpdir(),'blockline-app-'))
try{
 for(const name of ['main.cjs','preload.cjs','icon.ico','icon.png','package.json'])
  fs.copyFileSync(join(root,name),join(stage,name))
 fs.copyFileSync(join(root,'../host/index.html'),join(stage,'game.html'))
 await createPackage(stage,asar)
 for(const name of fs.readdirSync(stage))assert.deepEqual(extractFile(asar,name),fs.readFileSync(join(stage,name)))
}finally{fs.rmSync(stage,{recursive:true,force:true})}
if(process.argv[3]==='--app-only')process.exit(0)
if(fs.existsSync(join(resources,'default_app.asar')))fs.unlinkSync(join(resources,'default_app.asar'))
if(target==='win32'){
 const program=NtExecutable.from(fs.readFileSync(exe),{ignoreCert:true})
 const res=NtExecutableResource.from(program)
 const ico=Data.IconFile.from(fs.readFileSync(join(root,'icon.ico')))
 const groups=Resource.IconGroupEntry.fromEntries(res.entries)
 assert.ok(groups.length)
 for(const group of groups)
  Resource.IconGroupEntry.replaceIconsForResource(res.entries,group.id,group.lang,ico.icons.map(item=>item.data))
 const vi=Resource.VersionInfo.fromEntries(res.entries)[0]
 const ver=JSON.parse(fs.readFileSync(join(root,'package.json'),'utf8')).version
 vi.setFileVersion(ver+'.0',1033)
 vi.setProductVersion(ver+'.0',1033)
 vi.setStringValues({lang:1033,codepage:1200},{
  FileDescription:'BLOCKLINE', ProductName:'BLOCKLINE', CompanyName:'Blockline',
  InternalName:'Blockline', OriginalFilename:'Blockline.exe', LegalCopyright:'BLOCKLINE',
  ProductVersion:ver, FileVersion:ver
 })
 vi.outputToResourceEntries(res.entries)
 res.outputResource(program)
 const bin=program.generate()
 fs.writeFileSync(exe+'.new',Buffer.from(bin))
 fs.renameSync(exe+'.new',exe)
}
const count=await flipFuses(exe,{
 version:FuseVersion.V1,
 [opts.RunAsNode]:false,
 [opts.EnableNodeOptionsEnvironmentVariable]:false,
 [opts.EnableNodeCliInspectArguments]:false,
 [opts.OnlyLoadAppFromAsar]:true,
 [opts.GrantFileProtocolExtraPrivileges]:false
})
assert.equal(count,1)
console.log('Packaged desktop application for',target)
