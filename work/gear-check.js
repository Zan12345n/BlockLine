// Standalone solo checks on Pier 7. Run with node gear-check.js.
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {buildPort} from './port.js'

// The simulation captures Math.random when loaded. Use a repeatable stream.
let seed=0x751dec
const random=Math.random
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
const {Session,prep,kits,KNIFE,RESPAWN,GRENADE_FUSE}=await import('./sim.js')
Math.random=random
const map=prep(buildPort(new Scene()))
function solo(slot=3,secondary=6){
 const g=new Session(map,{mode:0,level:1,slot,secondary})
 // Keep test targets stationary, with normal damage, collision and life timers.
 g.bot=()=>{}
 for(const a of g.actors.slice(1))Object.assign(a,{hp:0,respawn:200})
 Object.assign(g.me,{x:0,z:27,yaw:0,protect:0})
 return g
}
function target(g,id=5,x=0,z=25.3,yaw=0,protect=0){
 return Object.assign(g.actors[id],{x,z,yaw,protect,y:0,hp:100,respawn:0})
}
function tick(g,seconds,buttons={}){
 const input={forward:0,right:0,...buttons}
 for(let i=0;i<Math.round(120*seconds);i++)g.step(1/120,input)
}
function eliminate(g){
 g.damage(g.me,g.actors[5],100)
 assert.equal(g.me.hp,0)
 assert.equal(g.me.respawn,RESPAWN)
}

assert.equal(RESPAWN,4)
assert.equal(KNIFE,7)
assert.equal(GRENADE_FUSE,5)
for(const p of [0,1,2,3])for(const s of [4,5,6]){
 const g=solo(p,s)
 assert.deepEqual([g.primary,g.secondary,g.slot],[p,s,p])
 g.setLoadout((p+1)%4,s===4?5:4)
 assert.deepEqual([g.primary,g.secondary],[p,s],'Loadout changed during a life')
 for(const allowed of [s,KNIFE,p]){
  g.select(allowed)
  assert.equal(g.slot,allowed)
  for(const other of [-1,0,1,2,3,4,5,6,8,2.5,NaN]){
   if([p,s].includes(other))continue
   g.select(other)
   assert.equal(g.slot,allowed,'Selected gear outside the equipped pair')
  }
 }
}
{
 const g=solo()
 eliminate(g)
 g.toss()
 assert.equal(g.projectiles.length,0,'Thrown while dead')
 tick(g,RESPAWN-.15)
 assert.equal(g.me.hp,0)
 tick(g,.3)
 assert.deepEqual([g.me.hp,g.slot,g.grenades],[100,3,1])
}
{
 const g=solo()
 g.toss()
 g.toss()
 assert.deepEqual([g.projectiles.length,g.grenades],[1,0])
 const id=g.projectiles[0].id
 const z=g.projectiles[0].z
 tick(g,.15)
 assert.notEqual(g.projectiles[0].z,z)
 tick(g,6)
 assert.equal(g.projectiles.length,0)
 g.select(g.secondary)
 g.reload()
 tick(g,4)
 g.toss()
 assert.deepEqual([g.projectiles.length,g.grenades],[0,0],'Grenade recharged before respawn')
 eliminate(g)
 g.editing=true
 tick(g,RESPAWN+2)
 assert.equal(g.me.hp,0,'Spawned during loadout editing')
 assert.equal(g.me.respawn,0)
 assert.equal(g.grenades,0)
 for(const [p,s] of [[4,6],[1,3],[2,KNIFE],[-1,4],[1.5,4],[0,NaN]]){
  g.setLoadout(p,s)
  assert.deepEqual([g.primary,g.secondary],[3,6],'Accepted invalid pair')
 }
 g.setLoadout(1,5)
 g.editing=false
 tick(g,.1)
 assert.deepEqual([g.me.hp,g.primary,g.secondary,g.slot,g.grenades],[100,1,5,1,1])
 assert.equal(g.ammo[1],kits[1].size)
 assert.equal(g.ammo[5],kits[5].size)
 g.select(3);g.select(6)
 assert.equal(g.slot,1,'Old pair survived loadout change')
 g.toss()
 assert.equal(g.projectiles.length,1)
 assert.notEqual(g.projectiles[0].id,id)
}
{
 // A tap and a cooked throw share the same clock, starting at pin pull.
 const g=solo(),events=[]
 g.emit=e=>events.push(e)
 g.me.protect=1
 g.ammo[g.slot]--
 g.reload()
 assert(g.load>0)
 assert(g.prime())
 assert(!g.prime())
 assert.deepEqual([g.fuse,g.grenades,g.me.protect,g.load],[5,0,0,0])
 assert(!g.select(g.secondary)&&!g.shoot())
 g.reload()
 tick(g,3.25,{fire:true,aim:true})
 assert.deepEqual([g.ammo[g.slot],g.aim,g.load,g.projectiles.length],[kits[g.slot].size-1,0,0,0])
 assert.equal(events.filter(e=>e==='fuseTick').length,3)
 g.me.yaw=-Math.PI/2
 assert(g.toss()&&!g.toss())
 const p=g.projectiles[0]
 assert.equal(g.fuse,0)
 assert(Math.abs(p.t-1.75)<1e-6&&p.vx>0,'Release should use current aim and remaining fuse')
 tick(g,1.74)
 assert.equal(g.blasts.length,0)
 tick(g,.01)
 assert.equal(g.blasts.length,1)
 for(const name of ['prime','toss','blast'])assert.equal(events.filter(e=>e===name).length,1)
}
{
 const g=solo(),ally=target(g,1),events=[]
 g.emit=e=>events.push(e)
 assert(g.prime())
 tick(g,GRENADE_FUSE-.01)
 assert.equal(g.me.hp,100)
 tick(g,.01)
 assert.deepEqual([g.me.hp,g.me.deaths,g.me.kills,g.xp,...g.score],[0,1,0,0,0,0])
 assert.deepEqual([g.fuse,g.projectiles.length,g.blasts.length,ally.hp],[0,0,1,100])
 assert.equal(g.killer,'Your grenade')
 assert(!events.some(e=>['toss','hit','kill'].includes(e)))
 assert(!g.toss()&&!g.prime())
 tick(g,RESPAWN+.05)
 assert.deepEqual([g.grenades,g.fuse,g.me.hp],[1,0,100])
}
{
 // A live grenade falls at the carrier's position, keeping its owner and
 // its remaining time even if a respawn occurs before the blast.
 const g=solo(),enemy=target(g)
 assert(g.prime())
 tick(g,.25)
 eliminate(g)
 const [p]=g.projectiles
 assert.equal(g.fuse,0)
 assert.deepEqual([p.x,p.z,p.owner,p.vx,p.vz],[g.me.x,g.me.z,g.me.id,0,0])
 assert(Math.abs(p.t-4.75)<1e-6)
 tick(g,RESPAWN+.05)
 assert(g.toss())
 assert.equal(g.projectiles.length,2)
 assert.notEqual(p.id,g.projectiles[1].id)
 tick(g,.75)
 assert.deepEqual([g.projectiles.length,g.blasts.length,enemy.hp,g.me.kills],[1,1,0,1])
}
{
 // Movement adds momentum. A bank shot can return and hurt its owner.
 const g=solo(),still=solo()
 Object.assign(g.me,{vx:5,vz:-6,vy:2})
 assert(g.toss()&&still.toss())
 const [p]=g.projectiles,[q]=still.projectiles
 assert.equal(q.t,GRENADE_FUSE)
 assert(p.vx>q.vx&&p.vz<q.vz&&p.vy>q.vy)
 Object.assign(q,{x:5.1,z:24.3,y:.7,vz:-10,vy:0,t:.15})
 Object.assign(still.me,{x:5.1,z:25.5})
 tick(still,.1)
 assert(q.vz>0,'Grenade passed through a crate')
 tick(still,.06)
 assert.equal(still.me.hp,0)
 assert.equal(still.me.kills,0)
}
{
 const g=solo()
 // The tall crate at (5.1,22.95) blocks one of two equally distant targets.
 const near=target(g,5,5.1,25.1),shielded=target(g,6,5.1,21.4)
 const exposed=target(g,7,5.1,27.2),protectedBot=target(g,8,4,25,0,2)
 const ally=target(g,1,6.2,25)
 g.toss()
 Object.assign(g.projectiles[0],{x:5.1,y:.3,z:24.3,vx:0,vy:0,vz:0,t:.04})
 tick(g,.1)
 assert.equal(g.projectiles.length,0)
 assert(near.hp<100&&exposed.hp<100,'Missing splash damage')
 assert.equal(shielded.hp,100,'Splash damage passed through solid cover')
 assert.equal(protectedBot.hp,100)
 assert.equal(ally.hp,100)
}
{
 const g=solo(),enemy=target(g)
 g.toss()
 Object.assign(g.projectiles[0],{x:enemy.x,y:.25,z:enemy.z,vx:0,vy:0,vz:0,t:.05})
 eliminate(g)
 tick(g,.15)
 assert.deepEqual([g.me.hp,g.me.kills,g.grenades,enemy.hp],[0,1,0,0],'Lost grenade or credit on death')
}

for(const slot of [3,4,5,6]){
 const g=solo(3,slot===3?4:slot),enemy=target(g)
 g.select(slot);tick(g,.5)
 const other=slot===3?g.secondary:g.primary
 tick(g,.025,{fire:true})
 assert.equal(g.ammo[slot],kits[slot].size-1)
 assert.equal(g.ammo[other],kits[other].size)
 assert(enemy.hp<100,'No damage with '+kits[slot].name)
 if(slot===3)assert.equal(enemy.hp,0,'Close shotgun hit failed')
 g.reload();tick(g,kits[slot].load+.2)
 assert.equal(g.ammo[slot],kits[slot].size)
}
for(const s of [4,5,6]){
 const g=solo(3,s)
 g.select(s);tick(g,.5)
 tick(g,.5,{fire:true})
 if(s===6)assert(g.ammo[s]<=kits[s].size-3,'Automatic sidearm did not sustain fire')
 else{
  assert.equal(g.ammo[s],kits[s].size-1,'Single press fired twice')
  tick(g,.05)
  tick(g,.05,{fire:true})
  assert.equal(g.ammo[s],kits[s].size-2,'Second press ignored')
 }
}
for(const run of [false,true]){
 const g=solo(),fast=solo()
 fast.select(KNIFE)
 tick(g,.5,{run,forward:1})
 tick(fast,.5,{run,forward:1})
 assert(Math.abs(fast.me.speed/g.me.speed-1.2)<.01)
 fast.select(fast.primary)
 tick(fast,.5,{run,forward:1})
 assert(Math.abs(fast.me.speed-g.me.speed)<.01)
}
for(const [name,id,z,yaw,protect,hp] of [
 ['backstab',5,25.3,0,0,0],['front',5,25.3,Math.PI,0,45],
 ['distant',5,23,0,0,100],['outside view',5,28.5,0,0,100],
 ['friendly',1,25.3,0,0,100],['protected',5,25.3,0,2,100]
]){
 const g=solo(),a=target(g,id,0,z,yaw,protect)
 g.select(KNIFE);tick(g,.5)
 const ammo=[...g.ammo]
 g.reload();tick(g,.04,{fire:true})
 assert.equal(a.hp,hp,name)
 assert.equal(g.me.kills,hp?0:1,name+' score')
 assert.deepEqual(g.ammo,ammo)
 assert.equal(g.load,0)
}
console.log('Loadout pairs, respawn editing, gear changes, grenade cooking, bounce, self-damage, drops and cover, sidearms, shotgun, knife speed and backstabs passed')
