// Run with node slide-check.js. Use the clear lane up the middle of Pier 7
// for speed checks and real walls, crates and rails for collision checks.
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {buildPort} from './port.js'
import {Session,KNIFE,prep,dist,SLIDE,SLIDE_COOLDOWN} from './sim.js'
import {createMatch} from './arena.js'

const map=prep(buildPort(new Scene()))
const config={mode:0,level:1,slot:0,secondary:4}
const idle={right:0,forward:0},run={...idle,run:true,forward:1},duck={...run,crouch:true}
const dt=1/120
function near(x,y,eps=1e-5){assert(Math.abs(x-y)<eps,x+' differs from '+y)}
function solo(){
 const events=[]
 const g=new Session(map,config,e=>events.push(e))
 g.events=events
 g.bot=()=>{}
 return g
}
function tick(g,seconds,input=run,hz=120){
 for(let f=0;f<Math.round(hz*seconds);f++){
  g.step(1/hz,input)
  assert(g.me.speed<15.81)
 }
}
function sprint(g){tick(g,.25);assert(g.sprint&&g.me.speed>8.9)}

{
 const g=solo()
 assert(!g.startSlide(duck))
 tick(g,.5,{...idle,crouch:true})
 assert(g.crouch>.9&&g.slide===0)
 tick(g,.25,{...idle,forward:1})
 assert(!g.startSlide(duck),'Walk triggered a sprint slide')
 sprint(g)
 const before=g.me.z
 tick(g,dt,duck)
 assert(g.slide>0&&g.me.speed>14&&g.me.slideCooldown>1)
 tick(g,.2,idle)
 assert(g.me.z<before-2.7&&g.slide>0,'Releasing a quick tap cut off the slide')
 tick(g,.45)
 assert(!g.slide&&!g.slideAir)
 assert(!g.startSlide(duck),'Repeated boost on cooldown')
 tick(g,.55)
 assert(g.startSlide(duck))
 tick(g,1.3,duck)
 assert(!g.slide&&g.me.speed<3.6)
 assert.equal(g.events.filter(e=>e==='slide').length,2,'Holding crouch retriggered a slide')
}
{
 const g=solo()
 sprint(g)
 assert(g.jump(duck),'Simultaneous slide and jump did not launch')
 assert(g.slideAir&&!g.slide)
 assert(!g.jump(duck)&&!g.startSlide(duck))
 assert.deepEqual(g.events.filter(e=>e==='slide'||e==='jump'),['slide','jump'])
 tick(g,.2,{...run,right:1})
 assert(g.me.vx>3&&g.me.vx<6&&g.me.vz< -13,'Air steering lost momentum or snapped direction')
 tick(g,.55)
 assert(g.me.grounded&&!g.slideAir&&!g.startSlide(duck))
 tick(g,.5)
 assert(g.startSlide(duck))
 g.me.protect=0;g.damage(g.me,g.actors[5],100)
 assert(!g.startSlide(duck)&&!g.jump(duck)&&!g.slide&&!g.slideAir)
 g.spawn(g.me,true)
 assert(!g.slide&&!g.slideAir&&!g.me.slideCooldown&&!g.sprint)
}
for(const hz of [30,60,120,240]){
 for(const knife of [false,true]){
  const g=solo(),ordinary=solo()
  if(knife){g.select(KNIFE);ordinary.select(KNIFE)}
  for(const s of [g,ordinary])tick(s,.25,run,hz)
  assert(g.startSlide(duck))
  tick(g,.15,duck,hz)
  const z=g.me.z,oz=ordinary.me.z
  assert(g.jump(duck)&&ordinary.jump(run))
  near(g.me.vy,ordinary.me.vy)
  tick(g,.65,idle,hz);tick(ordinary,.65,run,hz)
  const travel=z-g.me.z,normal=oz-ordinary.me.z
  assert(travel>normal*1.35&&g.me.speed>14)
  assert(g.slideAir&&g.me.y>0)
  tick(g,.25,run,hz)
  assert(g.me.grounded&&!g.slideAir&&g.me.speed<(knife?11.2:9.4))
  if(hz===120&&!knife)console.log('First 0.65 s airborne at 120 Hz:',normal.toFixed(2),'m normally,',travel.toFixed(2),'m after a slide')
 }
}
{
 const g=solo(),a=g.me
 Object.assign(a,{x:0,z:5})
 tick(g,.55)
 assert(a.speed<.01&&!g.startSlide(duck),'Pushing against a solid wall granted a boost')
 a.z=6;sprint(g)
 assert(g.startSlide(duck))
 tick(g,.25)
 near(a.z,1.92)
 assert(!g.slide&&g.jump(run)&&!g.slideAir,'A wall stored a slide launch')
 tick(g,.12)
 assert(g.jump(run)&&a.bounced&&a.vz>0&&!g.jump(run))
}
{
 const g=solo(),a=g.me
 a.z=9;sprint(g)
 g.startSlide(duck);g.jump(duck)
 tick(g,.36)
 near(a.z,1.92)
 assert(!g.slideAir)
 assert(g.jump(run)&&a.motion===2&&a.bounced&&a.vz>0)
 assert(!g.jump(run))
 tick(g,1)
 assert(a.grounded&&!a.bounced)
}
{
 const g=solo()
 Object.assign(g.me,{x:-2.9,z:23.75})
 sprint(g);g.startSlide(duck);tick(g,.12)
 assert(g.vaultPlan(run)&&g.slide>0)
 assert(g.jump(run)&&g.me.motion===1&&!g.slideAir,'Slide overrode a vault')
 tick(g,.66)
 assert(g.me.grounded&&g.me.z<18)
}
{
 const g=solo()
 Object.assign(g.me,{x:-1.43,y:1.17,z:9.21})
 tick(g,.13);g.startSlide(duck);tick(g,.19)
 assert(g.me.y<1.17&&!g.me.grounded&&g.me.speed>12&&!g.slide)
 assert(!g.jump(run),'Free jump after leaving a crate')
 tick(g,.45)
 assert(g.me.grounded&&!g.slideAir)
}

function party(){
 const roster=[0,5,1,6,2,7,3,8,4,9].map(id=>({id,name:'Player'+id,slot:0,secondary:4}))
 const room=id=>createMatch(map,config,null,roster,id)
 const host=room(0),guest=room(5),observer=room(1)
 const g=guest.game,p=host.game.actors[5]
 function sync(){
  assert(host.receive(5,guest.input()))
  assert(guest.apply(host.snapshot()))
 }
 function step(f,controls=run){
  for(let i=0;i<f;i++){guest.step(dt,controls);host.step(dt,idle)}
 }
 for(let i=0;i<8;i++){step(5);sync()}
 assert(g.me.speed>8.8&&p.speed>8.8)
 return {host,guest,observer,g,p,sync,step}
}
{
 const {host,guest,observer,g,p,step,sync}=party()
 assert(host.receive(5,guest.input()))
 const old=host.snapshot()
 assert(g.startSlide(duck))
 guest.input() // lose the first slide sample
 assert(guest.apply(old)&&g.slide>0,'Stale update canceled an unacknowledged slide')
 step(3,run);sync()
 assert(p.slide>0&&p.grounded)
 step(9)
 assert(g.jump(run))
 const jumpPacket=guest.input()
 assert(host.receive(5,jumpPacket)&&!host.receive(5,jumpPacket))
 assert(p.slideAir&&g.slideAir&&p.vz>15)
 const airborne=host.snapshot()
 assert(guest.apply(airborne)&&observer.apply(airborne))
 assert(observer.game.fromServer(5).slideAir)
 for(let i=0;i<32;i++){step(5,i<16?run:idle);sync()}
 assert(p.grounded&&g.me.grounded&&!p.slideAir&&!g.slideAir)
 assert(dist(p,g.me)<.04)
}
for(const blocked of [true,false]){
 const {host,guest,g,p,step,sync}=party()
 assert(g.startSlide(duck)&&g.jump(run))
 const missed=guest.input() // lose both actions together, after a very quick tap
 step(5)
 if(blocked)p.slideCooldown=.5
 sync()
 assert(!host.receive(5,missed))
 assert.equal(p.slideAir,!blocked)
 assert.equal(g.slideAir,!blocked)
 assert(p.vy>0)
 if(blocked)near(g.me.vz,p.vz,.002)
 else assert(p.vz>15)
}
{
 const {host,guest,p,g}=party()
 const bad=guest.input()
 bad.keys[12]=.1
 assert(!host.receive(5,bad))
 for(const [field,value] of [[25,SLIDE+.01],[26,1],[27,SLIDE_COOLDOWN+.01]]){
  const update=host.snapshot()
  update.actors[5][field]=value
  assert(!guest.apply(update))
 }
 assert(g.startSlide(duck))
 p.slideCooldown=.5
 assert(host.receive(5,guest.input()))
 assert(guest.apply(host.snapshot()))
 assert(!g.slide&&!p.slide&&g.me.slideCooldown===.5,'Host did not correct a rejected slide')
}
{
 // Drop a slide packet, vary delivery by several ticks and acknowledge a
 // jump near touchdown. The delayed reply must not rewind the camera.
 const {host,guest,g,p}=party()
 const queue=[]
 let airborne=false
 for(let frame=0;frame<300;frame++){
  if(frame===7)g.startSlide(duck)
  if(frame===15)g.jump(run)
  if(frame%6===0){
   const send=frame/6,keys=guest.input(),state=host.snapshot()
   if(send%10!==2)queue.push([frame+5+(send+5)%4,()=>host.receive(5,keys)])
   if(send%10!==1)queue.push([frame+5+(send+5)%3,()=>{
    const old={...g.me}
    assert(guest.apply(state))
    assert(dist(g.me,old)<.01,'Delayed response rewound a slide jump')
   }])
  }
  while(queue.length&&queue[0][0]<=frame)queue.shift()[1]()
  host.step(dt,idle)
  guest.step(dt,frame<109?run:idle)
  airborne||=p.slideAir
 }
 assert(airborne&&dist(g.me,p)<.04)
}
console.log('Slide, jump, steering, collision, cooldown, landing, respawn and network checks passed')
