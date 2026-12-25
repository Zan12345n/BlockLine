import assert from 'node:assert/strict'
import {Scene} from 'three'
import {buildPort} from './port.js'
import {Session,prep,dist,RESPAWN} from './sim.js'
import {createMatch} from './arena.js'
import {noBots} from './teams.js'

const map=prep(buildPort(new Scene()))
const config={mode:0,level:1,disabledBots:noBots}
const idle={right:0,forward:0}
const actor=(game,seat)=>game.actors.find(a=>a.seat===seat)
const active=game=>game.actors.filter(a=>!a.vacant).map(a=>a.seat).sort()
function checkSpawn(a){
 const side=Number(a.seat>=5)
 assert(map.spawns[side].some(p=>dist(a,p)<.01))
 assert(Math.cos(a.yaw)*(side?-1:1)>.9)
}

for(const team of [0,1]){
 const game=new Session(map,{...config,team})
 assert.equal(game.team,team)
 assert.equal(game.me.seat,5*team)
 checkSpawn(game.me)
 for(let i=0;i<600;i++)game.step(1/120,idle)
 assert.deepEqual(active(game),[5*team])
 assert.deepEqual(game.actors.filter(a=>a.hp),[game.me])
 const duel=new Session(map,{...config,team,disabledBots:noBots^(1<<(6-5*team))})
 const enemy=actor(duel,6-5*team)
 assert.deepEqual(active(duel),[5*team,enemy.seat].sort())
 assert.equal(enemy.team,1)
 checkSpawn(enemy)
 duel.me.protect=0
 duel.damage(duel.me,enemy,100)
 for(let i=0;i<RESPAWN*120+2;i++)duel.step(1/120,idle)
 assert.equal(duel.me.hp,100)
 checkSpawn(duel.me)
}

const player=(id,seat)=>({id,seat,name:'Player'+id,slot:id%4,secondary:4+id%3})
// Exercise all possible host placements, including a guest in physical seat
// zero. Row indices must agree even when IDs no longer indicate allegiance.
for(let first=0;first<10;first++){
 const roster=Array.from({length:10},(_,i)=>player(i,(first+3*i)%10))
 const host=createMatch(map,config,null,roster,0)
 const h=host.game
 h.score=[7,12];h.holding=0
 for(const p of roster){
  const b=actor(h,p.seat)
  assert.equal(b.name,p.name)
  assert(b.human&&b.hp&&!b.vacant)
  checkSpawn(b)
  if(p.id===0)continue
  const guest=createMatch(map,config,null,roster,p.id),g=guest.game
  assert(guest.apply(host.snapshot()))
  assert.equal(g.me.seat,p.seat)
  assert.equal(g.me.id,0)
  assert.equal(g.team,Number(p.seat>=5))
  assert.deepEqual(g.score,b.team?[12,7]:[7,12])
  assert.equal(g.holding,b.team)
  for(const a of g.actors){
   const other=actor(h,a.seat)
   assert.equal(a.name,other.name)
   assert.equal(a.team,other.team^b.team)
   assert(dist(a,other)<.01)
  }
  g.me.yaw=.1*p.id
  assert(host.receive(p.id,guest.input()))
  assert(Math.abs(b.yaw-g.me.yaw)<.001)
 }
}

const roster=[player(0,7),player(5,0),player(1,8)]
for(const fill of [false,true]){
 const settings={...config,disabledBots:fill?noBots^1:noBots}
 const host=createMatch(map,settings,null,roster,0)
 const events=[]
 const guest=createMatch(map,settings,event=>events.push(event),roster,1)
 assert(guest.apply(host.snapshot()))
 assert(host.drop(5))
 assert(!host.drop(5))
 const late=createMatch(map,settings,null,roster.filter(p=>p.id!==5),1)
 assert(guest.apply(host.snapshot()))
 assert(!events.includes('eliminate'))
 for(let i=0;i<600;i++)host.step(1/120,idle)
 for(const peer of [guest,late]){
  assert(peer.apply(host.snapshot()))
  assert.deepEqual(active(peer.game),fill?[0,7,8]:[7,8])
  assert.equal(peer.game.me.name,'Player1')
  assert.equal(!!actor(peer.game,0).hp,fill)
  assert(!actor(peer.game,0).human)
 }
 const forged=host.snapshot()
 forged.actors[actor(host.game,2).id][9]=100
 assert(!guest.apply(forged))
}
for(const bad of [null,10,-1,1.2,'2',7]){
 assert.throws(()=>createMatch(map,config,null,[player(0,7),player(5,bad)],0))
}
for(const disabledBots of [-1,1024,1.2,null,'0']){
 assert.throws(()=>createMatch(map,{...config,disabledBots},null,roster,0))
}
console.log('Solo and online team switches, bot vacancies, seat mapping, respawn and departures passed')
