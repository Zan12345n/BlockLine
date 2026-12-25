// Run with --stats for full solo rounds at every difficulty. Normal checks
// use the first minute of unmodified solo and shared matches on Pier 7.
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {buildPort} from './port.js'

// sim.js captures its random source on import. Re-seed each match so its
// outcome is independent of test order and geometry initialization.
let seed
const originalRandom=Math.random
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
const {prep,Session,modes}=await import('./sim.js')
const {createMatch}=await import('./arena.js')
Math.random=originalRandom
const map=prep(buildPort(new Scene()))
const idle={right:0,forward:0,run:false,aim:false,crouch:false,fire:false}
const roster=[0,5].map(id=>({id,name:'Player'+id,slot:0}))
const dt=1/120,radius=.42,eps=1e-6
const stats=process.argv.includes('--stats')

function run(mode,level,online){
 seed=0x51672+mode
 const settings={mode,level,slot:0}
 const label=modes[mode]+' '+['Casual','Standard','Veteran','Elite'][level]+(online?' hosted':' solo')
 function effects(event){
  assert(event!=='jump'&&event!=='land','A bot triggered first-person movement effects')
 }
 const seat=id=>createMatch(map,settings,effects,roster,id)
 const host=online&&seat(0),guest=online&&seat(5)
 const game=online?host.game:new Session(map,settings,effects)
 const bots=game.actors.filter(a=>a!==game.me&&!a.human)
 const tracks=bots.map(a=>({a,x:a.x,y:a.y,z:a.z,alive:true,motion:0,flight:0,air:0}))
 const starts=[0,0,0],landings=[0,0,0],visible=[false,false,false]
 const seconds=stats&&!online?game.length+1:60
 let respawns=0,crossings=0
 for(let frame=0;frame<seconds/dt&&!game.end;frame++){
  if(online){
   if(frame%6===0)assert(host.receive(5,guest.input()))
   guest.step(dt,idle)
  }
  game.step(dt,idle)
  for(const t of tracks){
   const a=t.a
   if(!a.hp){t.alive=false;t.flight=t.air=t.motion=0;continue}
   if(!t.alive){
    respawns++
    assert(a.grounded&&a.y===0&&!a.motion&&!a.bounced,'Bot respawned in midair')
    t.alive=true
   }else assert(Math.hypot(a.x-t.x,a.z-t.z)<.16,'Bot teleported during movement')
   assert([a.x,a.y,a.z,a.vx,a.vy,a.vz,a.speed,a.yaw,a.aimPitch,a.motionLeft].every(Number.isFinite))
   assert(a.y>=0&&a.y<10&&Math.abs(a.x)<=map.bounds.x-radius+eps&&Math.abs(a.z)<=map.bounds.z-radius+eps)
   assert((a.motion===0&&a.motionLeft===0)||((a.motion===1||a.motion===2)&&a.motionLeft>0))
   if(a.grounded){
    assert(!a.bounced&&!a.motion&&a.vy===0,'Landing left airborne state set')
    if(t.flight)landings[t.flight]++
    if(t.flight===1&&t.cover){
     const w=t.cover
     if((t.startX<w.x0&&a.x>w.x1)||(t.startX>w.x1&&a.x<w.x0)||
        (t.startZ<w.z0&&a.z>w.z1)||(t.startZ>w.z1&&a.z<w.z0))crossings++
    }
    t.air=t.flight=0
   }else{
    assert((t.air+=dt)<2.5,'Bot stayed airborne too long')
    if(a.motion&&a.motion!==t.motion){
     assert(a.vy>0,'Missing lift at takeoff')
     assert.equal(a.bounced,a.motion===2)
     assert(t.flight!==2,'Second wall jump before landing')
     if(a.motion===2){
      // Check the previous tick, before the impulse moves the bot away.
      const n=game.wallContact(t)
      assert(t.air>dt&&n,'Wall jump without airborne contact')
      assert(n.x*a.vx+n.z*a.vz>0,'Wall jump did not push away from wall')
     }
     t.startX=t.x;t.startZ=t.z;t.cover=null
     t.flight=a.motion
     starts[a.motion]++
    }
   }
   for(const w of map.walls){
    if(t.flight===1&&a.x>w.x0&&a.x<w.x1&&a.z>w.z0&&a.z<w.z1)t.cover=w
    if(a.y+.015+eps<w.h&&a.x>w.x0-radius+eps&&a.x<w.x1+radius-eps&&a.z>w.z0-radius+eps&&a.z<w.z1+radius-eps)
     assert.fail(label+' bot '+a.id+' intersected scenery at '+[a.x,a.y,a.z])
   }
   t.motion=a.motion;t.x=a.x;t.y=a.y;t.z=a.z
  }
  if(online&&(frame%6===5||game.end)){
   assert(guest.apply(JSON.parse(JSON.stringify(host.snapshot()))),'Guest rejected '+label+' snapshot')
   for(const a of bots){
    const b=guest.game.fromServer(a.id)
    assert.equal(b.motion,a.motion)
    assert.equal(b.grounded,a.grounded)
    assert.equal(b.bounced,a.bounced)
    assert(Math.abs(b.motionLeft-a.motionLeft)<.001&&Math.abs(b.vy-a.vy)<.001)
    // Positions interpolate on the guest, while motion flags arrive immediately.
    if(a.hp&&b.motion&&b.y>.25)visible[b.motion]=true
   }
  }
 }
 const rates=stats?' ('+starts.slice(1).map(n=>(60*n/game.time).toFixed(1)).join(', ')+' per minute)':''
 console.log(label,Math.round(game.time)+'s',starts[1]+' vaults,',starts[2]+' wall jumps,',crossings+' crossings,',respawns+' respawns'+rates)
 if(level===3){
  assert(crossings>0,label+' had no vault across cover')
  for(const motion of [1,2]){
   const move=motion===1?'vault':'wall jump'
   assert(landings[motion]>0,label+' had no completed '+move)
   if(online)assert(visible[motion],label+' guest saw no '+move)
  }
 }
}
for(const mode of [0,1]){
 for(const level of stats?[0,1,2,3]:[3])run(mode,level,false)
 run(mode,3,true)
}
