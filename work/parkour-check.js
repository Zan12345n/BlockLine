// Run from the source directory with node parkour-check.js.
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {buildPort} from './port.js'
import {prep,Session} from './sim.js'

const map=prep(buildPort(new Scene()))
const idle={forward:0,right:0}, forward={forward:1,right:0}
const radius=.42, eps=1e-6
let checks=0
const failures=[]
function check(name,run){
 try {run();checks++} catch(e) {failures.push(name+' — '+e.message)}
}
function solo(){
 const g=new Session(map,{mode:0,level:1,slot:0})
 for(const a of g.actors.slice(1)){a.hp=0;a.respawn=240}
 g.me.protect=0
 return g
}
function near(actual,want,error=eps){
 assert(Math.abs(actual-want)<=error,'expected '+want+', got '+actual)
}
function safe(a){
 assert([a.x,a.y,a.z,a.vx,a.vy,a.vz].every(Number.isFinite),'position or speed is non-finite')
 assert(a.y>=-eps&&Math.abs(a.x)<=map.bounds.x-radius+eps&&Math.abs(a.z)<=map.bounds.z-radius+eps,
  'outside world at '+[a.x,a.y,a.z])
 for(const w of map.walls){
  if(a.y+.015+eps<w.h && a.x>w.x0-radius+eps && a.x<w.x1+radius-eps &&
     a.z>w.z0-radius+eps && a.z<w.z1+radius-eps)
   assert.fail('intersected geometry at '+[w.x,w.z]+' with feet at '+[a.x,a.y,a.z])
 }
}
function tick(g,seconds){
 for(let f=0;f<Math.round(seconds*120);f++)g.step(1/120,idle)
}

check('healing delay, rate, interruption and cap',()=>{
 const g=solo(),a=g.me, attacker=g.actors[5]
 g.damage(a,attacker,70)
 tick(g,2.95)
 near(a.hp,30)
 tick(g,1.05)
 near(a.hp,50,20/120+eps) // Allow for the frame straddling the 3 s threshold.
 const before=a.hp
 tick(g,.5)
 near(a.hp-before,10)
 g.damage(a,attacker,15)
 const after=a.hp
 near(after,before-5)
 tick(g,2.95)
 near(a.hp,after)
 tick(g,.55)
 near(a.hp,after+10,20/120+eps)
 tick(g,5)
 assert.equal(a.hp,100)
})
check('no passive healing or jump while dead',()=>{
 const g=solo(),a=g.me
 g.damage(a,g.actors[5],100)
 assert.equal(a.hp,0)
 a.respawn=8 // Isolate healing from the normal 2.65 s respawn.
 tick(g,4)
 assert.equal(a.hp,0)
 g.jump(forward)
 assert.equal(a.vy,0)
 tick(g,4.1)
 assert.equal(a.hp,100)
 safe(a)
})
check('no second jump in open air',()=>{
 const g=solo()
 g.jump()
 tick(g,.3)
 const {vy}=g.me
 g.jump()
 near(g.me.vy,vy)
 assert(!g.me.bounced)
})

function at(x,z){
 const w=map.walls.find(w=>w.x===x && w.z===z)
 assert(w,'missing Pier 7 obstacle at '+[x,z])
 return w
}
for(const [direction,dx,dz] of [['N',0,-1],['S',0,1],['E',1,0],['W',-1,0]]){
 const yaw=Math.atan2(-dx,-dz)
 const half=w=>(dx?w.w:w.d)/2
 const progress=(a,w)=>(a.x-w.x)*dx+(a.z-w.z)*dz
 function facing(w,gap){
  const g=solo(),d=half(w)+radius+gap
  Object.assign(g.me,{x:w.x-d*dx,z:w.z-d*dz,yaw})
  safe(g.me)
  return g
 }
 for(const hz of [60,120]){
  const label=direction+' '+hz+' Hz '
  function fly(g,input=idle){
   let peak=g.me.y
   for(let f=0;f<2*hz;f++){
    g.step(1/hz,input)
    safe(g.me)
    peak=Math.max(peak,g.me.y)
    if(g.me.grounded)return peak
   }
   assert.fail('never landed')
  }

  // Each test lane has a clear approach and an unobstructed landing.
  for(const [name,w] of [
   ['thin barrier',dx?at(5.9,7.31):at(-2.9,19.1)],
   ['low crate',dx?at(14.86,11.9):at(7.68,1.23)]
  ])check(label+'vault '+name,()=>{
   near(w.h,name==='low crate'?1.17:1.03)
   const g=facing(w,.35),a=g.me
   g.jump(forward)
   assert.equal(a.motion,1,'vault did not launch')
   assert(!a.grounded)
   safe(a)
   const peak=fly(g,forward)
   assert(peak>=w.h,'flight stayed below obstacle')
   assert(progress(a,w)>=half(w)+radius-eps,'failed to clear far edge')
   near(a.y,0)
  })

  const tall=at(0,0)
  check(label+'tall container blocks vault',()=>{
   const g=facing(tall,.35),a=g.me
   g.jump(forward)
   assert.notEqual(a.motion,1)
   assert(!a.grounded)
   const peak=fly(g,forward)
   assert(peak<tall.h)
   assert(progress(a,tall)<=-half(tall)-radius+eps,'crossed container')
  })
  check(label+'wall bounce once and reset',()=>{
   const g=facing(tall,.15),a=g.me
   g.jump()
   tick(g,.4)
   assert(!a.grounded && a.vy<0,'expected descending jump')
   const start=progress(a,tall)
   g.jump()
   assert.equal(a.motion,2,'wall bounce did not launch')
   assert.equal(a.bounced,true)
   assert(a.vy>0 && a.vx*dx+a.vz*dz<0,'expected upward and outward impulse')
   g.step(1/hz,idle)
   safe(a)
   assert(progress(a,tall)<start && a.vy>0)
   const velocity=[a.vx,a.vy,a.vz]
   g.jump()
   assert.deepEqual([a.vx,a.vy,a.vz],velocity,'second bounce granted in same airtime')
   fly(g)
   assert.equal(a.bounced,false,'landing did not restore bounce')
  })
  check(label+'arena edge collision',()=>{
   const g=solo(),a=g.me
   Object.assign(a,{x:dx*(map.bounds.x-radius-.3),z:dz*(map.bounds.z-radius-.3),yaw})
   safe(a)
   g.jump(forward)
   fly(g,forward)
   near(dx?a.x*dx:a.z*dz,(dx?map.bounds.x:map.bounds.z)-radius)
   g.jump()
   tick(g,.25)
   g.jump()
   assert.equal(a.motion,2,'boundary did not support bounce')
   assert(a.vx*dx+a.vz*dz<0,'boundary bounce should push inward')
   fly(g)
   assert.equal(a.bounced,false)
  })
 }
}
// Include angled approaches and the cases where tall cover sits just beyond
// a low crate. A blocked landing must never force the player through a wall.
check('oblique approaches to every low object',()=>{
 let attempts=0
 for(const w of map.walls.filter(w=>w.h<1.3)){
  for(const [x,z] of [[1,0],[0,1],[-1,0],[0,-1]])for(const angle of [-.3,-.08,0,.08,.3]){
   const g=solo(),a=g.me
   a.x=w.x-x*(w.w*.5+radius+.35)
   a.z=w.z-z*(w.d*.5+radius+.35)
   a.yaw=Math.atan2(-x,-z)+angle
   // Some faces are inaccessible because they abut another obstacle.
   if(Math.abs(a.x)>map.bounds.x-radius||Math.abs(a.z)>map.bounds.z-radius)continue
   if(map.walls.some(b=>a.x>b.x0-radius&&a.x<b.x1+radius&&a.z>b.z0-radius&&a.z<b.z1+radius))continue
   g.jump(forward)
   if(a.motion!==1)continue
   attempts++
   for(let frame=0;frame<240&&!a.grounded;frame++){
    const {x:ox,z:oz}=a
    g.step(1/120,forward)
    safe(a)
    assert(Math.hypot(a.x-ox,a.z-oz)<.125,'vault teleported player through cover')
   }
   assert(a.grounded,'vault did not end')
  }
 }
 assert(attempts>0)
})
if(failures.length){
 console.error(failures.join('\n'))
 throw new Error(failures.length+' parkour or healing checks failed, '+checks+' passed')
}
console.log(checks+' checks passed for healing, vaults, wall bounces, bounds and collisions')
