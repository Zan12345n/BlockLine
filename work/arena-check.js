import assert from 'node:assert/strict'
import * as THREE from 'three'
import {buildPort} from './port.js'
import {prep,dist,kits,KNIFE,RESPAWN,GRENADE_FUSE} from './sim.js'
import {createMatch} from './arena.js'

const map=prep(buildPort(new THREE.Scene()))
const roster=[0,5,1,6,2,7,3,8,4,9].map((id,i)=>({id,name:'Player'+id,slot:i%4,secondary:4+i%3}))
const transport=p=>JSON.parse(JSON.stringify(p))
const idle={right:0,forward:0,run:false,aim:false,crouch:false,fire:false}
const dt=1/120
function lobby(n=10,mode=0,varied=false){
 const players=roster.slice(0,n).map(p=>varied?{...p}:{...p,slot:0,secondary:4})
 const match=id=>createMatch(map,{mode,level:1,slot:0},(event,...args)=>events[id].push([event,...args]),players,id)
 const events=Array.from({length:10},()=>[])
 const host=match(0),guest=match(5)
 function exchange(input={},ticks=6){
  const payload=transport(guest.input())
  assert(Buffer.byteLength(JSON.stringify(payload))<1024)
  assert(host.receive(5,payload)||guest.game.me.deaths!==host.game.actors[5].deaths)
  assert(!host.receive(5,payload),'duplicate input was used')
  for(let i=0;i<ticks;i++){
   guest.step(dt,{...idle,...input})
   host.step(dt,idle)
  }
  const packet=transport(host.snapshot())
  assert(Buffer.byteLength(JSON.stringify(packet))<14000)
  assert(guest.apply(packet),'snapshot rejected '+JSON.stringify(packet))
  assert(!guest.apply(packet),'duplicate snapshot was used')
 }
 return {host,guest,g:guest.game,h:host.game,events,match,exchange}
}
{
 const {match,host,h}=lobby(10,0,true)
 for(let id=1;id<=9;id++){
  const replica=match(id),g=replica.game
  assert(replica.apply(transport(host.snapshot())))
  assert.equal(g.me.id,0)
  assert.equal(g.me.team,0)
  assert.equal(g.me.name,'Player'+id)
  const person=roster.find(p=>p.id===id)
  assert.equal(g.slot,person.slot)
  assert.equal(g.secondary,person.secondary)
  assert.deepEqual(new Set(g.actors.map(x=>x.name)),new Set(roster.map(x=>x.name)))
  for(const a of g.actors){
   const b=h.actors.find(x=>x.name===a.name)
   assert.equal(a.team,b.team^h.actors[id].team)
   assert.equal(a.kitSlot,b.kitSlot)
   assert.equal(g.actors[a.id],a)
   assert(Math.abs(a.yaw-b.yaw)<.001)
   assert(dist(a,b)<.01)
  }
 }
}
{
 const {host,g,h,guest,exchange,events}=lobby()
 const remote=h.actors[5]
 assert(g.me.yaw>3)
 guest.step(dt,{...idle,forward:1})
 for(let i=0;i<8;i++)exchange({forward:1})
 assert(remote.z>-25)
 assert(dist(g.me,remote)<.5)
 g.look(.3,.15)
 exchange()
 assert(Math.abs(h.actors[5].aimPitch+.15)<.003)
 assert(Math.abs(h.actors[5].yaw-g.me.yaw)<.003)
 g.jump()
 guest.input() // Simulate a lost packet containing jump.
 exchange()
 assert(remote.y>0)
 for(let i=0;i<18;i++)exchange()
 assert.equal(remote.y,0)
 assert(!g.select(2),'unselected primary')
 assert(!g.select(5),'unselected secondary')
 assert(g.select(4))
 for(let i=0;i<8;i++)exchange()
 assert.equal(host.snapshot().players[5][1],4)
 const ammo=g.ammo[4]
 g.tap=.14
 exchange({fire:true})
 guest.input()
 exchange()
 assert.equal(host.snapshot().players[5][3],ammo-1)
 g.reload()
 exchange()
 assert(host.snapshot().players[5][5]>0)
 for(let i=0;i<44;i++)exchange()
 assert.equal(g.ammo[4],ammo)
 assert.equal(host.snapshot().players[5][3],ammo)
 assert(events[0].some(([name,a])=>name==='botFire'&&a===remote))
 assert(events[5].some(([name])=>name==='fire'))
 assert(events[5].every(([name,a])=>!['botFire','flash'].includes(name)||a.id!==0))
 assert(host.drop(5))
 assert(!host.drop(5))
 assert(!host.receive(5,guest.input()))
 assert(!remote.human)
 const pos={x:remote.x,z:remote.z}
 for(let i=0;i<180;i++)host.step(dt,idle)
 assert(dist(pos,remote)>1,'dropped seat did not return to bot control')
}
{
 // A guest picks a different pair while dead. Even if the edit packet at
 // zero is lost, the previous hold remains active until the user finishes.
 const {host,guest,g,h,exchange,events,match}=lobby()
 const p=h.actors[5],user=h.people.get(5).user,watch=match(1)
 const forged=guest.input()
 forged.keys[6]=forged.keys[10]=3
 assert(!host.receive(5,forged))
 assert.equal(user.slot,0)
 assert(!g.setLoadout(3,6))
 assert(g.select(KNIFE))
 for(let i=0;i<6;i++)exchange({forward:1})
 assert.equal(p.kitSlot,KNIFE)
 assert.equal(user.slot,KNIFE)
 assert(p.speed>7,'knife movement not active on authority')
 assert(watch.apply(transport(host.snapshot())))
 assert.equal(watch.game.fromServer(5).kitSlot,KNIFE)
 p.protect=0;h.damage(p,h.me,110)
 assert(guest.apply(transport(host.snapshot())))
 assert.equal(g.me.hp,0)
 assert.equal(g.me.respawn,RESPAWN)
 g.editing=true
 assert(g.setLoadout(3,6))
 assert(!g.setLoadout(3,KNIFE))
 for(let i=0;i<RESPAWN*20+5;i++)exchange()
 assert.equal(p.hp,0)
 assert.equal(p.respawn,0)
 assert.equal(user.primary,3)
 assert.equal(user.secondary,6)
 assert.equal(g.me.hp,0)
 g.editing=false
 guest.input()
 exchange()
 assert.equal(g.me.hp,100)
 assert.equal(g.slot,3)
 assert.equal(g.secondary,6)
 assert.equal(p.kitSlot,3)
 assert.equal(g.ammo[0]+g.ammo[4]+g.ammo[KNIFE],0)
 assert.equal(g.ammo[3],kits[3].size)
 assert.equal(g.ammo[6],kits[6].size)
 assert(!g.select(1))
 assert(!g.select(4))
 assert(!g.select(5))
 for(let i=0;i<20;i++)exchange({fire:true})
 assert.equal(user.ammo[3],kits[3].size-1,'single press fired twice')
 exchange()
 assert(g.select(6))
 for(let i=0;i<8;i++)exchange()
 for(let i=0;i<10;i++)exchange({fire:true})
 assert(user.ammo[6]<kits[6].size-3)
 assert(events[5].some(([name])=>name==='spawn'))
}
{
 // A pre-throw update cannot refill the inventory. Losing the first packet
 // must not lose the throw. Repeated inputs must not spawn extra grenades.
 const {host,guest,g,h,exchange,events,match}=lobby()
 const p=h.actors[5],user=h.people.get(5).user,watch=match(1)
 const prior=transport(host.snapshot())
 assert(g.toss())
 assert(guest.apply(prior))
 assert.equal(g.grenades,0)
 assert(!g.toss())
 guest.input()
 exchange()
 assert.equal(user.grenades,0)
 assert.equal(h.projectiles.length,1)
 assert.equal(g.projectiles.length,1)
 assert.equal(g.projectiles[0].owner,0)
 assert.equal(h.projectiles[0].owner,5)
 assert(watch.apply(transport(host.snapshot())))
 assert.equal(watch.game.projectiles[0].owner,watch.game.fromServer(5).id)
 for(let i=0;i<GRENADE_FUSE*20;i++)exchange()
 assert.equal(user.tossCount,1)
 assert.equal(h.projectiles.length,0)
 assert.equal(g.projectiles.length,0)
 assert.equal(events[5].filter(([e])=>e==='blast').length,1)
 assert.equal(events[0].filter(([e])=>e==='blast').length,1)
 assert.equal(g.grenades,0)
 assert(!g.toss())
 const expired=transport(guest.input())
 p.protect=0;h.damage(p,h.me,110)
 assert(guest.apply(transport(host.snapshot())))
 for(let i=0;i<RESPAWN*20+2;i++)exchange()
 assert.equal(g.grenades,1)
 assert.equal(user.grenades,1)
 expired.seq=1e5
 assert(!host.receive(5,expired),'old life used new grenade')
 assert(g.toss())
 exchange()
 assert.equal(h.projectiles.length,1)
 assert.equal(user.tossCount,2)
 // Resolve this projectile at the host's feet and verify authoritative
 // damage and credit on both ends, including the guest blast feedback.
 h.me.protect=0
 Object.assign(h.projectiles[0],{x:h.me.x,y:.25,z:h.me.z,t:.001,vx:0,vy:0,vz:0})
 exchange()
 assert.equal(h.me.hp,0)
 assert.equal(g.me.kills,1)
 assert.equal(g.killfeed[0].a,g.me)
 assert.equal(g.killfeed[0].b.name,h.me.name)
 assert.equal(events[5].filter(([e])=>e==='blast').length,2)
 assert.equal(events[5].filter(([e])=>e==='hit').length,1)
}
{
 // A press and release between two input packets uses the full fuse.
 const {host,guest,g,h}=lobby()
 assert(g.prime())
 assert(g.toss())
 assert(host.receive(5,guest.input()))
 assert(host.receive(5,guest.input()))
 assert.equal(h.projectiles.length,1)
 assert.equal(h.projectiles[0].t,GRENADE_FUSE)
}
{
 const {host,guest,g,h,exchange}=lobby()
 const user=h.people.get(5).user
 const ammo=--user.ammo[0]
 user.reload()
 const before=host.snapshot()
 assert(g.prime())
 guest.input() // Drop the initial press.
 for(let i=0;i<36;i++)guest.step(dt,idle)
 assert(guest.apply(before))
 assert(g.fuse>0 && g.fuse<GRENADE_FUSE && !g.load && !g.grenades)
 const invalid=guest.input()
 invalid.keys[5]|=128 // A grenade can't be held and released simultaneously.
 assert(!host.receive(5,invalid))
 for(let i=0;i<30;i++)exchange({fire:true})
 assert(Math.abs(user.fuse-(GRENADE_FUSE-1.5))<.001,'guest clock changed authoritative fuse')
 assert(Math.abs(g.fuse-user.fuse)<.001)
 assert.equal(user.ammo[0],ammo,'fired or completed a reload while holding a grenade')
 assert.equal(h.projectiles.length,0)
 const held=host.snapshot()
 for(const [index,value] of [[4,1],[5,1],[14,-1],[14,GRENADE_FUSE+1]]){
  const bad=transport(held)
  bad.players[5][index]=value
  assert(!guest.apply(bad))
 }
 assert(g.toss())
 guest.input() // Drop the initial release.
 assert(guest.apply(held))
 assert(!g.fuse && !g.grenades,'stale hold rearmed a released grenade')
 exchange()
 exchange()
 assert.equal(h.projectiles.length,1)
 assert(Math.abs(h.projectiles[0].t-(GRENADE_FUSE-1.6))<.001)
}
{
 // The replica may count down without updates, never deal damage. The
 // host's fuse continues even if the player sends no further inputs.
 const {host,guest,g,h,events}=lobby()
 assert(g.prime())
 assert(host.receive(5,guest.input()))
 for(let i=0;i<GRENADE_FUSE*120+2;i++)guest.step(dt,idle)
 assert.equal(g.me.hp,100)
 assert(g.fuse>0 && !g.blasts.length)
 for(let i=0;i<GRENADE_FUSE*120+2;i++)host.step(dt,idle)
 assert(guest.apply(transport(host.snapshot())))
 assert.deepEqual([g.me.hp,g.me.deaths,g.me.kills,g.xp,g.fuse],[0,1,0,0,0])
 assert.equal(g.killer,'Your grenade')
 assert.deepEqual(h.score,[0,0])
 assert(!events[5].some(([name])=>name==='hit'||name==='kill'))
 assert.equal(events[5].filter(([name])=>name==='blast').length,1)
}
{
 // A single blast can take out both the enemy and the thrower. The
 // resulting XP and elimination caption belong only to the enemy hit.
 const {host,guest,g,h}=lobby()
 assert(g.toss())
 assert(host.receive(5,guest.input()))
 const p=h.actors[5]
 Object.assign(h.me,{x:p.x,z:p.z,protect:0})
 Object.assign(h.projectiles[0],{vx:0,vy:0,vz:0,t:.001})
 host.step(dt,idle)
 assert(guest.apply(host.snapshot()))
 assert.deepEqual([g.me.deaths,g.me.kills,g.xp],[1,1,100])
 assert.equal(g.alerts[0].caption,'ELIMINATED  PLAYER0')
}
{
 // A killed player drops a live grenade. All ten drops can still be in
 // flight when the next life starts and everyone throws again.
 const {host,guest,h,g}=lobby()
 const users=[h,...Array.from(h.people.values(),p=>p.user)]
 for(const u of users)assert(u.prime())
 for(let i=0;i<30;i++)host.step(dt,idle)
 assert(guest.apply(host.snapshot()))
 assert.equal(g.fuse,GRENADE_FUSE-.25)
 assert(h.actors[5].cooking&&g.fromServer(0).cooking,'Held grenades missing from other players')
 const stale=guest.input()
 for(const u of users)h.damage(u.me,h.actors[(u.me.id+5)%10],110)
 assert.equal(h.projectiles.length,10)
 for(const p of h.projectiles)assert(Math.abs(p.t-(GRENADE_FUSE-.25))<.001)
 assert(guest.apply(host.snapshot()))
 assert.equal(g.fuse,0)
 for(let i=0;i<RESPAWN*120+2;i++)host.step(dt,idle)
 assert(!host.receive(5,stale),'old prime used a new life')
 for(const u of users)assert(u.toss())
 assert.equal(h.projectiles.length,20)
 assert(guest.apply(transport(host.snapshot())))
 assert.equal(new Set(g.projectiles.map(p=>p.id)).size,20)
 assert(!h.actors[5].cooking&&!g.fromServer(0).cooking,'Grenade pose persisted into the next life')
}
{
 const {host,guest,g,h,exchange,events,match}=lobby()
 const p=h.actors[5],watch=match(1)
 Object.assign(p,{z:12,x:0,yaw:Math.PI,protect:0})
 Object.assign(h.me,{z:13.6,x:0,yaw:Math.PI,protect:0})
 assert(guest.apply(transport(host.snapshot())))
 assert(g.select(KNIFE))
 for(let i=0;i<6;i++)exchange()
 for(let i=0;i<3;i++)exchange({fire:true})
 assert.equal(h.me.hp,0)
 assert.equal(g.me.kills,1)
 assert.equal(g.killfeed[0].a,g.me)
 assert.equal(g.killfeed[0].backstab,true)
 assert.equal(events[0].filter(([name])=>name==='botSlash').length,1)
 assert(watch.apply(transport(host.snapshot())))
 assert.equal(events[1].filter(([name])=>name==='botSlash').length,1)
 assert.equal(events[1].filter(([name])=>name==='botFire').length,0)
}
{
 const {host,h,g,guest,events,exchange}=lobby()
 h.me.z=22
 const ally=h.actors[6],p=h.actors[5]
 Object.assign(ally,{x:0,z:16})
 Object.assign(p,{x:0,z:11})
 p.protect=h.me.protect=ally.protect=0
 const sample=host.snapshot()
 assert(guest.apply(transport(sample)))
 assert(dist(g.me,p)<.01)
 for(let i=0;i<6;i++)exchange({fire:true})
 assert.equal(h.me.hp,0)
 assert.equal(ally.hp,100,'friendly fire')
 assert.equal(g.me.kills,1)
 assert.equal(g.me.streak,1)
 assert.equal(g.xp,125)
 assert.equal(h.xp,0)
 assert.equal(g.killfeed[0].b.name,h.me.name)
 assert.equal(g.killfeed[0].a,g.me)
 assert.deepEqual(h.score,[0,1])
 assert.deepEqual(g.score,[1,0])
 assert(events[5].some(([kind])=>kind==='kill'))
 assert(events[0].some(([kind])=>kind==='down'))
 for(let i=0;i<RESPAWN*20+2;i++)exchange()
 assert.equal(h.me.hp,100)
 Object.assign(h.me,{x:0,z:25,yaw:0,protect:0})
 Object.assign(p,{x:0,z:13,yaw:Math.PI,protect:0})
 Object.assign(ally,{x:10,z:26,protect:0})
 h.shoot();h.shoot()
 assert(guest.apply(transport(host.snapshot())))
 assert.equal(g.me.hp,0)
 assert.equal(g.killer,h.me.name)
 assert.equal(g.me.deaths,1)
 assert(events[5].some(([kind])=>kind==='down'))
 assert.deepEqual(g.score,[1,1])
 for(let i=0;i<RESPAWN*20+2;i++)exchange()
 assert.equal(g.me.hp,100)
 assert(events[5].some(([kind])=>kind==='spawn'))
 assert(dist(g.me,p)<.05)
 h.score[1]=35
 exchange()
 assert(h.end&&g.end)
 assert.deepEqual(g.score,[35,1])
 assert.equal(g.xp,375)
 assert.equal(h.xp,225)
 assert.equal(events[5].filter(([kind])=>kind==='xp').reduce((n,[,x])=>n+x,0),375)
}
{
 const {host,h,g,guest,events,exchange}=lobby(10,1)
 const p=h.actors[5]
 p.z=4.2
 for(let i=0;i<22;i++)exchange()
 assert(g.holding===0&&h.holding===1)
 assert(h.score[1]===1&&g.score[0]===1&&g.me.points===1)
 assert(g.xp===10)
 assert(events[5].some(([kind])=>kind==='capture'))
 h.me.z=4.4
 for(let i=0;i<22;i++)exchange()
 assert.equal(g.holding,2)
 assert.equal(g.score[0],1)
 assert.equal(h.score[0],0)
}
{
 // Start near the front of a real low barrier in Pier 7. Both peers
 // should choose a vault, even with no previous forward input.
 const {host,guest,g,h,events,match,exchange}=lobby()
 const p=h.actors[5],observer=match(1)
 const barrier=map.walls.find(w=>w.h<1.1 && w.w>3 && w.z>17)
 const start={x:barrier.x,z:barrier.z1+.74,yaw:0}
 Object.assign(p,start)
 Object.assign(g.me,start)
 g.jump({forward:1,right:0})
 assert.equal(g.me.motion,1)
 exchange({forward:1})
 assert.equal(p.motion,1)
 assert(p.motionLeft>0 && Math.abs(p.motionLeft-g.me.motionLeft)<.002)
 assert(observer.apply(transport(host.snapshot())))
 const visible=observer.game.actors.find(a=>a.name===p.name)
 assert.equal(visible.motion,1)
 assert(Math.abs(visible.motionLeft-p.motionLeft)<.002)
 assert.equal(visible.bounced,false)
 assert.equal(events[5].filter(([name])=>name==='jump').length,1)
 for(let i=0;i<24;i++)exchange(i<8?{forward:1}:idle)
 assert(p.z<barrier.z0 && p.grounded && g.me.grounded)
 assert(dist(g.me,p)<.04)
 assert.equal(g.me.motion,0)
 assert.equal(g.me.motionLeft,0)
 assert.equal(g.me.bounced,false)
}
for(const rejected of [false,true]){
 const {host,guest,g,h,events,match,exchange}=lobby()
 const p=h.actors[5],observer=match(6)
 const wall=map.walls.find(w=>w.x===0 && w.z===0 && w.h>2)
 const start={x:wall.x,z:wall.z1+.52,yaw:0}
 Object.assign(p,start)
 Object.assign(g.me,start)
 const forward={...idle,forward:1}
 g.jump(forward)
 for(let i=0;i<3;i++)exchange(forward)
 assert(p.y>0&&!p.grounded&&!p.bounced&&!g.me.bounced)
 // This acknowledgement was already in flight when the guest bounced.
 assert(host.receive(5,transport(guest.input())))
 const prior=transport(host.snapshot())
 g.jump(forward)
 assert(g.me.bounced && g.me.motion===2)
 assert(guest.apply(prior))
 assert(g.me.bounced && g.me.motion===2,'stale update cancelled a pending bounce')
 if(rejected)p.z+=1.75 // Host was too far from the wall at the second jump.
 exchange(forward)
 assert.equal(p.bounced,!rejected)
 assert.equal(g.me.bounced,p.bounced)
 assert.equal(g.me.motion,p.motion)
 assert(Math.abs(g.me.vy-p.vy)<.005)
 assert(Math.abs(g.me.vz-p.vz)<.005)
 assert(Math.abs(g.me.motionLeft-p.motionLeft)<.002)
 assert(observer.apply(transport(host.snapshot())))
 const visible=observer.game.actors.find(a=>a.name===p.name)
 assert.equal(visible.motion,p.motion)
 assert.equal(visible.bounced,p.bounced)
 if(!rejected){
  assert(p.vz>0 && p.motion===2)
  g.jump(forward)
  assert.equal(events[5].filter(([name])=>name==='jump').length,2)
 }
 for(let i=0;i<30;i++)exchange()
 assert(p.grounded && g.me.grounded)
 assert(dist(p,g.me)<.04)
 assert.equal(g.me.bounced,false)
 assert.equal(g.me.motion,0)
 assert.equal(g.me.motionLeft,0)
}
{
 const {h,g,exchange}=lobby()
 const p=h.actors[5]
 p.protect=h.me.protect=0
 h.damage(p,h.me,60)
 h.damage(h.me,p,60)
 for(let i=0;i<59;i++)exchange()
 assert.equal(p.hp,40)
 assert.equal(g.me.hp,40)
 for(let i=0;i<21;i++)exchange()
 assert(Math.abs(g.me.hp-60)<.2)
 assert(Math.abs(h.me.hp-60)<.2)
 assert(Math.abs(g.me.hp-p.hp)<.002)
 h.damage(p,h.me,10)
 for(let i=0;i<59;i++)exchange()
 assert(Math.abs(g.me.hp-50)<.2,'second hit did not reset the healing delay')
 for(let i=0;i<55;i++)exchange()
 assert.equal(g.me.hp,100)
 assert.equal(h.me.hp,100)
}
{
 // Vary arrival time and lose a few packets on each leg. Chasing every
 // delayed position as if it were current causes persistent oscillation.
 const {host,guest,g,h}=lobby()
 const queue=[]
 let peak=0
 for(let frame=0;frame<1440;frame++){
  if(!(frame%6)){
   const send=frame/6
   const keys=guest.input(),state=host.snapshot()
   if(send%10!==4)queue.push([frame+9+send%5,()=>host.receive(5,keys)])
   if(send%10!==7)queue.push([frame+10+send%3,()=>guest.apply(state)])
  }
  while(queue.length&&queue[0][0]<=frame)queue.shift()[1]()
  const forward=frame<1200?Math.sin(frame/90):0
  host.step(dt,idle)
  guest.step(dt,{...idle,forward})
  peak=Math.max(peak,dist(g.me,h.actors[5]))
 }
 assert(peak<1.25,'prediction oscillated with delayed input')
 assert(dist(g.me,h.actors[5])<.025,'reconciliation failed to settle')
}
{
 const {host,h,g,guest,exchange}=lobby(2)
 const wrong=n=>({seq:n,clock:[],actors:[],players:[],kills:[],traces:[]})
 const snap=host.snapshot(),kp=guest.input()
 assert(guest.apply(snap))
 const before=JSON.stringify(g.me)
 for(const item of [null,false,{},NaN,'x',[0],wrong(5),{...snap,seq:7,actors:[1]},
   {...snap,seq:8,players:[null]}, {...snap,seq:9,kills:[[20,10,0,9,0]]}, {...snap,seq:10,traces:Array(10).fill([-1000,1,2,0])},
   {...snap,seq:11,projectiles:[[1,10,1,2,3,4,5,6,1]]},{...snap,seq:12,blasts:[[-1,0,0,0]]}]){
  assert(!guest.apply(item))
  assert(!host.receive(5,item))
 }
 for(const [field,value] of [[1,5],[2,100],[4,2],[12,4],[13,7]]){
  const packet=transport(snap)
  packet.seq++
  packet.players[5][field]=value
  assert(!guest.apply(packet))
 }
 for(const i of [1,2,3,4,5,6,10,11]){
  const p=transport(kp)
  p.keys[i]=999
  assert(!host.receive(5,p))
 }
 assert.equal(JSON.stringify(g.me),before)
 assert(!host.receive(0,kp))
 assert(!host.receive(1,kp))
 assert(host.receive(5,kp))
 for(let i=0;i<8;i++)exchange({forward:1})
 const p=h.actors[5]
 for(let i=0;i<100;i++)host.step(dt,idle)
 assert(p.speed<.2,'stale command moved player indefinitely')
}
console.log('Arena checks passed for all seats, equipment locks, respawn choices, grenades, backstabs, movement, regeneration, prediction, action loss, reload, teams, XP, objectives, invalid packets and disconnects')
