import {R,inside,dist,chooseLane,wallRun} from './navigation.js'
export {dist,prep} from './navigation.js'
export const RESPAWN=4,KNIFE=7
export const GRENADE_FUSE=5
const FUSE_EPSILON=1e-8
export const kits=[
 {name:'VOLT-7',desc:'Balanced auto',size:30,power:28,rate:10,load:1.55,zoom:.69,spread:.005,kick:.013},
 {name:'RIFT-9',desc:'Rapid fire',size:36,power:21,rate:14,load:1.35,zoom:.76,spread:.009,kick:.011},
 {name:'NOVA-3',desc:'Precision',size:8,power:78,rate:1.8,load:1.95,zoom:.43,spread:.006,kick:.036},
 {name:'BOOM-12',desc:'Shotgun',size:6,power:16,rate:1.32,load:2.05,zoom:.84,spread:.013,kick:.05,single:true},
 {name:'GLOCK',desc:'Light pistol',size:16,power:31,rate:6.5,load:1.1,zoom:.80,spread:.007,kick:.016,single:true},
 {name:'DEAGLE',desc:'Heavy pistol',size:7,power:58,rate:2.9,load:1.55,zoom:.73,spread:.008,kick:.032,single:true},
 {name:'SWITCH',desc:'Automatic pistol',size:22,power:17,rate:16,load:1.4,zoom:.81,spread:.017,kick:.012},
 {name:'KNIFE',desc:'Speed boost',size:0,power:55,rate:1.9,load:0,zoom:1}
]
export const validPair=(p,s)=>Number.isInteger(p)&&p>=0&&p<4&&Number.isInteger(s)&&s>=4&&s<7
export const modes=['Team Deathmatch','Hardpoint']
export const goals=[35,100]
export const healDelay=3,healRate=20
export const VAULT=.58,BOUNCE=.34
export const SLIDE=.60,SLIDE_COOLDOWN=1.15
const SLIDE_SPEED=14.4,JUMP_SPEED=15.8
const names=['You','Pixel','Echo','Juno','Dash','Viper','Blitz','Frost','Rook','Nyx']
const {max,min,sin,cos,hypot,atan2,abs,random,PI,floor}=Math
const TAU=2*PI
export const clamp=(n,lo,hi)=>max(lo,min(hi,n))
export const ease=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-dt*k))
const vec=(x,z,y=0)=>({x,z,y}),turn=(a,b)=>atan2(sin(b-a),cos(b-a))
const pierZones=[vec(0,4.35),vec(-20.9,-4.7),vec(13.45,3.8),vec(0,-4.35),vec(20.9,4.7),vec(-13.45,-3.8)]
const pierPatrol=[1,-12.5,10,-20,20].map(x=>vec(x,4))
// Map authors specify opening lanes from Alpha's end. Mirror them for
// Bravo, and avoid sending a squad into a wall on asymmetric maps.
function openingRoutes(map,zones){
 const patrol=map.patrol?.length?map.patrol:map.id?zones:pierPatrol
 return [1,-1].map(s=>patrol.map(({x,z},i)=>{
  const p=vec(x*s,z*s)
  return map.walls.some(w=>inside(w,p.x,p.z,.46))?zones[i%zones.length]:p
 }))
}
// Returns the first intersection along a ray in world units.
function box(x,y,z,ix,iy,iz,ax,ay,az,bx,by,bz){
 const x1=(ax-x)*ix,x2=(bx-x)*ix,z1=(az-z)*iz,z2=(bz-z)*iz
 let low=max(0,min(x1,x2),min(z1,z2)),high=min(max(x1,x2),max(z1,z2))
 if(low>high)return Infinity
 const y1=(ay-y)*iy,y2=(by-y)*iy
 low=max(low,min(y1,y2))
 return low<=min(high,max(y1,y2))?low:Infinity
}
export function ray(walls,p,d,limit=100){
 const ix=1/(d.x||1e-10),iy=1/(d.y||1e-10),iz=1/(d.z||1e-10)
 for(const w of walls)limit=min(limit,box(p.x,p.y,p.z,ix,iy,iz,w.x0,0,w.z0,w.x1,w.h,w.z1))
 return limit
}
export function clearView(walls,a,b,off=1.5){
 const dx=b.x-a.x,dz=b.z-a.z,dy=b.y+off-a.y
 return ray(walls,a,vec(dx,dz,dy),1)>=1
}
// Share the blast footprint with the HUD so cover also shields the warning.
export function grenadeDamage(walls,p,b){
 const d=hypot(b.x-p.x,b.z-p.z,b.y+1-p.y)
 if(d>=6.5||!clearView(walls,p,b,1))return 0
 return Math.ceil(125*min(1,(6.5-d)/5))
}
export class Session{
 constructor(map,settings,emit=()=>{},firstSeat=settings.team===1?5:0){
  this.map=map;this.emit=emit;this.mode=settings.mode;this.level=settings.level
  this.team=Number(firstSeat>=5)
  this.disabledBots=settings.disabledBots===undefined?0:settings.disabledBots
  if(!Number.isInteger(this.disabledBots)||this.disabledBots<0||this.disabledBots>1023)throw Error('Invalid bot settings')
  this.time=0;this.length=this.mode?300:240;this.goal=goals[this.mode];this.score=[0,0];this.end=false
  this.zones=map.zones?.length?map.zones:pierZones
  this.zone=this.zones[0];this.zoneTime=30;this.holding=-1;this.pointTimer=0
  this.opening=openingRoutes(map,this.zones)
  this.openingTime=5.4*map.bounds.z/31
  this.traceRange=max(92,2*hypot(map.bounds.x,map.bounds.z)+2)
  this.ceiling=map.walls.reduce((h,w)=>max(h,w.h+3.5),10)
  this.primary=validPair(settings.slot,4)?settings.slot:0
  this.secondary=validPair(0,settings.secondary)?settings.secondary:4
  this.projectiles=[];this.blasts=[];this.tossCount=0;this.editing=false
  this.slot=this.primary;this.xp=0;this.actors=[];this.pitch=0;this.aim=0;this.swayX=0;this.swayY=0
  this.killfeed=[];this.alerts=[]
  // Actors are always indexed from the local player's perspective. Physical
  // seats determine the spawn, route and bot setting regardless of camera.
  for(let i=0;i<10;i++){
   const team=Number(i>=5),seat=5*(team^this.team)+(i+firstSeat)%5
   const b={id:i,team,seat,name:names[i],kills:0,deaths:0,assists:0,best:0,points:0}
   this.actors.push(b)
   if(!i)this.me=b
   this.spawn(b,true)
   b.vacant=b!==this.me && !!(this.disabledBots & (1<<seat))
   if(b.vacant)b.hp=0
  }
 }
 get kit(){return kits[this.slot]}
 get slide(){return this.me.slide}
 get slideAir(){return this.me.slideAir}
 get eye(){const a=this.me;return vec(a.x,a.z,a.y+1.65-this.crouch*.51+this.bob)}
 get direction(){const y=this.me.yaw,p=this.pitch+this.kick;return vec(-sin(y)*cos(p),-cos(y)*cos(p),sin(p))}
 get left(){return max(0,this.length-this.time)}
 get reloadProgress(){return this.load>0?1-this.load/this.kit.load:0}
 spawn(a,first){
  const side=Number(a.seat>=5),index=a.seat%5
  const pts=this.map.spawns[side]
  let place=pts[index]
  if(first&&pts.length>=9){
   if(index===1)place=pts[7]
   if(index===2)place=pts[8]
  }
  if(!first){
   let best=-Infinity
   for(const p of pts){
    let quality=random()*8
    for(const other of this.actors){
     if(!other.hp)continue
     const d=dist(p,other)
     if(d<2.8)quality-=20
     if(other.team!==a.team){quality+=min(16,d)*.38;if(d<20&&clearView(this.map.walls,vec(p.x,p.z,1.5),other))quality-=9}
    }
    if(quality>best){best=quality;place=p}
   }
  }
  Object.assign(a,{...place,y:0,yaw:(side?PI:0)+(first?0:Math.sign(place.x)*(side?-.32:.32)),aimPitch:0,hp:100,streak:0,backstab:false,kitSlot:0,
   slide:0,slideCooldown:0,slideAir:false,
   vx:0,vz:0,vy:0,speed:0,grounded:true,motion:0,motionLeft:0,bounced:false,protect:first?1.1:1.8,damageAt:-100,flashAt:-100,tag:-100,think:random()*.1,delay:.35,burst:0,route:0,goal:null,target:null,side:random()<.5?1:-1,shift:0,respawn:0,point:null,hunt:null,lane:null,leap:null,agileAt:0,scanAt:0})
  if(a===this.me){
   this.slot=this.primary;a.kitSlot=this.slot
   this.grenades=1;this.fuse=0;this.editing=false;this.pressHeld=false
   this.forward=this.strafe=0
   this.ammo=kits.map((k,i)=>i===this.primary||i===this.secondary?k.size:0);this.cool=0;this.load=0;this.pitch=0;this.kick=0;this.aim=0;this.stepCycle=0;this.foot=0
   this.bob=0;this.crouch=0;this.duckHeld=false;this.sprint=false;this.hitAt=-100;this.killAt=-100;this.threat=null;this.alerts.length=0;this.tap=0
   if(!first)this.emit('spawn')
  }
 }
 move(a,dx,dz){
  const {bounds,walls}=this.map
  let x=clamp(a.x+dx,-bounds.x+R,bounds.x-R),z=a.z
  for(const w of walls)if(w.h>a.y+.015&&inside(w,x,z))x=dx>0?w.x0-R:w.x1+R
  z=clamp(z+dz,-bounds.z+R,bounds.z-R)
  for(const w of walls)if(w.h>a.y+.015&&inside(w,x,z))z=dz>0?w.z0-R:w.z1+R
  a.x=x;a.z=z
 }
 look(x,y){
  if(!this.me.hp)return
  const scale=1-this.aim*(1-this.kit.zoom)
  this.me.yaw=(this.me.yaw-x*scale)%TAU;this.pitch=clamp(this.pitch-y*scale,-1.47,1.47)
  this.swayX=clamp(this.swayX+x*4,-1,1);this.swayY=clamp(this.swayY+y*4,-1,1)
 }
 holdRespawn(a){return a===this.me&&this.editing}
 setLoadout(primary,secondary){
  if(this.me.hp||this.end||!validPair(primary,secondary))return false
  this.primary=primary;this.secondary=secondary;this.slot=primary
  this.me.kitSlot=primary;this.load=0;this.aim=0
  return true
 }
 select(index){
  if(!this.me.hp||this.end||this.fuse||index===this.slot||
     (index!==this.primary&&index!==this.secondary&&index!==KNIFE))return false
  this.slot=index;this.me.kitSlot=index;this.load=0;this.cool=max(this.cool,.24);this.aim=0
  this.tap=0;this.emit('swap',index)
  return true
 }
 reload(){
  if(!this.me.hp||this.fuse||this.slot===KNIFE||this.load>0||this.ammo[this.slot]===this.kit.size)return
  this.load=this.kit.load;this.emit('reload',this.load)
 }
 // Sweep the player's footprint forward. The first face must be low
 // and narrow enough to cross during the high part of a vault.
 vaultPlan(input){
  const a=this.me,forward=input?.forward??this.forward
  if(!a.hp||!a.grounded||forward<.25)return null
  const yaw=a.yaw-Math.atan2(.45*(input?.right??this.strafe),forward)
  return this.vaultVector(a,-sin(yaw),-cos(yaw))
 }
 vaultVector(a,x,z){
  const ix=1/(x||1e-10),iz=1/(z||1e-10)
  let first=1.16,depth=0
  for(const w of this.map.walls){
   const rise=w.h-a.y
   if(rise<=.015)continue
   const l=(w.x0-R-a.x)*ix,r=(w.x1+R-a.x)*ix
   const u=(w.z0-R-a.z)*iz,v=(w.z1+R-a.z)*iz
   const near=max(min(l,r),min(u,v)),far=min(max(l,r),max(u,v))
   if(near<-.002||near>first||far<=near+.06)continue
   first=near
   depth=rise<=1.32&&far-near<=3.25?far-near:0
  }
  if(!depth)return null
  const speed=clamp((depth+.22)/.30,7.9,11.6)
  return {vx:x*speed,vz:z*speed}
 }
 bounceNormal(a=this.me){
  if(!a.hp||a.grounded||a.bounced)return null
  return this.wallContact(a)
 }
 wallContact(a){
  const {bounds,walls}=this.map
  let best=.50,normal=null
  const face=(gap,x,z)=>{
   if(gap<-.003||gap>=best)return
   best=gap;normal={x,z}
  }
  // Only allow a rebound while the player's feet are below the side
  // rail or end wall. The original pier has low rails and tall ends.
  const edge=this.map.edge
  if(a.y<(edge?.z??Infinity)){face(bounds.z-R-a.z,0,-1);face(bounds.z-R+a.z,0,1)}
  if(a.y<(edge?.x??1.6)){face(bounds.x-R-a.x,-1,0);face(bounds.x-R+a.x,1,0)}
  for(const w of walls){
   if(w.h<1.7||a.y>w.h-.3)continue
   if(a.z>w.z0-R+.04&&a.z<w.z1+R-.04){
    face(w.x0-R-a.x,-1,0);face(a.x-w.x1-R,1,0)
   }
   if(a.x>w.x0-R+.04&&a.x<w.x1+R-.04){
    face(w.z0-R-a.z,0,-1);face(a.z-w.z1-R,0,1)
   }
  }
  return normal
 }
 // Local players, remote humans and bots use the same impulses.
 takeoff(a,plan){
  if(plan)Object.assign(a,plan,{vy:10.9,motion:1,motionLeft:VAULT})
  else{a.vy=8.55;a.motion=a.motionLeft=0}
  a.grounded=false
 }
 rebound(a,n){
  a.vx=n.x?n.x*10.4:clamp(a.vx,-7.2,7.2)
  a.vz=n.z?n.z*10.4:clamp(a.vz,-7.2,7.2)
  a.vy=8.65;a.motion=2;a.motionLeft=BOUNCE;a.bounced=true
 }
 // Sliding uses real travel speed. Pushing against a wall while holding
 // sprint, standing still and firing a second input cannot create a boost.
 startSlide(input){
  const a=this.me
  if(!a.hp||this.end||!a.grounded||!this.sprint||this.duckHeld||a.slideCooldown>0||
     a.speed<7||input?.fire||(input?.aim&&this.slot!==KNIFE))return false
  const v=hypot(a.vx,a.vz)
  if(v<7)return false
  const dx=a.vx/v,dz=a.vz/v,probe={x:a.x,y:a.y,z:a.z}
  this.move(probe,.14*dx,.14*dz)
  if(dist(probe,a)<.09)return false
  a.vx=dx*SLIDE_SPEED;a.vz=dz*SLIDE_SPEED
  a.slide=SLIDE;a.slideCooldown=SLIDE_COOLDOWN
  this.sprint=false;this.duckHeld=true
  this.emit('slide')
  return true
 }
 jump(input){
  const a=this.me
  if(!a.hp||this.end)return false
  if(a.grounded){
   const plan=this.vaultPlan(input)
   // A quick slide + jump can arrive before the first movement tick.
   if(!plan&&input?.crouch&&!this.duckHeld)this.startSlide(input)
   if(!plan&&a.slide>0){
    const speed=hypot(a.vx,a.vz)
    if(speed>7){
     const boost=clamp(speed+2.4,13.2,JUMP_SPEED)/speed
     a.vx*=boost;a.vz*=boost
     a.slideAir=true
    }
   }
   this.takeoff(a,plan)
  }else{
   const n=this.bounceNormal()
   if(!n)return false
   a.slideAir=false
   this.rebound(a,n)
  }
  a.slide=0
  this.emit('jump',a.motion)
  return true
 }
 moveBody(a,dt,x,z,groundForce){
  const vault=a.motion===1,bounce=a.motion===2
  const carry=a.slide>0||a.slideAir
  if(carry){
   // Steer the existing velocity by a limited angle, keeping the boost
   // through key releases and preventing diagonal input from adding speed.
   const limit=dt*(a.slideAir?1.65:.85),heading=atan2(a.vx,a.vz)
   const angle=heading+(x||z?clamp(turn(heading,atan2(x,z)),-limit,limit):0)
   const speed=max(0,hypot(a.vx,a.vz)-dt*(a.slideAir?1.3:7))
   a.vx=sin(angle)*speed;a.vz=cos(angle)*speed
  }else{
   const k=a.grounded?groundForce:vault?(a.motionLeft>.125?0:8):bounce?(.65+2.6*(1-a.motionLeft/BOUNCE)):5
   a.vx=ease(a.vx,x,k,dt)
   a.vz=ease(a.vz,z,k,dt)
  }
  const ox=a.x,oz=a.z
  this.move(a,a.vx*dt,a.vz*dt)
  a.speed=hypot(a.x-ox,a.z-oz)/dt
  if(carry){
   // A glancing impact can keep its tangent. A head-on impact ends the
   // slide so there is no stored launch impulse behind cover.
   if(abs(a.x-ox-a.vx*dt)>1e-6)a.vx=0
   if(abs(a.z-oz-a.vz*dt)>1e-6)a.vz=0
   if(hypot(a.vx,a.vz)<8){a.slideAir=false;a.slide=0}
   else a.slide=max(0,a.slide-dt)
  }
  let floorHeight=0
  for(const w of this.map.walls)if(w.h<=a.y+.015&&inside(w,a.x,a.z))floorHeight=max(floorHeight,w.h)
  a.vy-=(vault?36.6:24)*dt;a.y+=a.vy*dt
  a.motionLeft=max(0,a.motionLeft-dt)
  if(!a.motionLeft)a.motion=0
  if(a.y<=floorHeight){
   if(a===this.me&&!a.grounded&&a.vy<-5)this.emit('land')
   a.y=floorHeight;a.vy=0;a.grounded=true
   a.bounced=false;a.motion=a.motionLeft=0;a.slideAir=false
  }else{
   a.grounded=false
   if(a.slide>0){a.slideAir=true;a.slide=0}
  }
 }
 play(dt,input){
  const a=this.me
  this.forward=input.forward;this.strafe=input.right
  const vault=a.motion===1
  this.swayX*=Math.exp(-dt*9);this.swayY*=Math.exp(-dt*9)
  this.kick*=Math.exp(-dt*14)
  this.cool=max(-dt,this.cool-dt)
  if(this.load>0){
   this.load-=dt
   if(this.load<=0){this.load=0;this.ammo[this.slot]=this.kit.size}
  }
  const melee=this.slot===KNIFE&&!this.fuse
  const fire=!this.fuse&&(this.tap>0||input.fire&&(!this.kit.single||!this.pressHeld))
  this.pressHeld=!!input.fire
  this.tap-=dt
  this.aim=ease(this.aim,input.aim&&!melee&&!this.load&&!this.fuse?1:0,19,dt)
  if(input.crouch&&!this.duckHeld)this.startSlide(input)
  this.duckHeld=!!input.crouch
  a.slideCooldown=max(0,a.slideCooldown-dt)
  const sliding=a.slide>0
  const tuck=vault?.77*sin(PI*a.motionLeft/VAULT):0
  this.crouch=ease(this.crouch,input.crouch||sliding?1:tuck,15,dt)
  this.sprint=!!(input.run&&input.forward>.05&&!input.crouch&&(!input.aim||melee||this.fuse)&&!fire&&!sliding)
  const speed=(melee?1.2:1)*(this.sprint?9:input.crouch?3.5:6.25)*(1-.4*this.aim)/max(1,hypot(input.right,input.forward))
  const x=(input.right*cos(a.yaw)-input.forward*sin(a.yaw))*speed,z=(-input.right*sin(a.yaw)-input.forward*cos(a.yaw))*speed
  this.moveBody(a,dt,x,z,20)
  this.stepCycle+=dt*a.speed*2
  this.bob=ease(this.bob,a.grounded&&!sliding?sin(this.stepCycle)*.031*min(1,a.speed/6)*(1-this.aim):0,18,dt)
  if(a.grounded&&a.speed>2&&!sliding){
   this.foot-=a.speed*dt
   if(this.foot<=0){this.foot=2.75;this.emit('step')}
  }
  if(this.fuse){
   this.tickFuse(dt)
  }else if(!this.load&&this.cool<=0){
   if(!melee&&!this.ammo[this.slot])this.reload()
   else if(fire){this.tap=0;this.shoot()}
  }
 }
 // Resolve a single arcade hit against the closest visible character.
 trace(p,d){
  let length=ray(this.map.walls,p,d,this.traceRange),target=null,head=false
  const ix=1/(d.x||1e-10),iy=1/(d.y||1e-10),iz=1/(d.z||1e-10)
  const pad=.035,body=.48+pad,cap=.388+pad
  for(const a of this.actors){
   if(!a.hp||a.team===this.me.team||a.protect>0)continue
   const base=a.y-(a.duck||0)*.51
   const bHit=box(p.x,p.y,p.z,ix,iy,iz,a.x-body,a.y,a.z-body,a.x+body,base+1.53,a.z+body)
   const hHit=box(p.x,p.y,p.z,ix,iy,iz,a.x-cap,base+1.49,a.z-cap,a.x+cap,base+2.12+pad,a.z+cap)
   if(min(bHit,hHit)<length){target=a;length=min(bHit,hHit);head=hHit<=bHit}
  }
  return {length,target,head}
 }
 impact(target,amount,head=false){
  if(this.predicting||!target.hp||target.protect>0)return
  this.hitAt=this.time;this.head=head
  if(this.me.id===0)target.tag=this.time
  this.emit('hit',head)
  this.damage(target,this.me,amount,head)
 }
 shoot(){
  const me=this.me,s=this.slot,k=this.kit
  if(!me.hp||this.end||this.fuse||this.load>0||(s!==KNIFE&&!this.ammo[s]))return false
  me.protect=0;this.cool=1/k.rate+min(0,this.cool)
  if(s===KNIFE){this.slash();return true}
  me.flashAt=this.time;this.ammo[s]--
  const p=this.eye,dir=this.direction
  const spread=(1-this.aim)*(k.spread+me.speed*.00058)+(me.grounded?0:.012)
  dir.x+=(random()-.5)*spread;dir.y+=(random()-.5)*spread;dir.z+=(random()-.5)*spread
  const scatter=s===3,results=new Map()
  let point
  // The shotgun fires one central ray and an eight-point ring.
  for(let i=0;i<(scatter?9:1);i++){
   const angle=i*PI/4,span=.091-.019*this.aim
   const side=i?cos(angle)*span:0,up=i?sin(angle)*span:0
   const d=i?vec(dir.x+side*cos(me.yaw),dir.z-side*sin(me.yaw),dir.y+up):dir
   const {length,target,head}=this.trace(p,d)
   if(!i)point=vec(p.x+d.x*length,p.z+d.z*length,p.y+d.y*length)
   if(!target)continue
   const damage=k.power*(head?(scatter?1.18:1.84):1)*(scatter?clamp(1.35-length*.052,.18,1):1)
   const hit=results.get(target)||{amount:0,head:false}
   hit.amount+=damage;hit.head||=head
   results.set(target,hit)
  }
  this.kick+=k.kick*(1-this.aim*.48)
  this.emit('fire',s,point,results.size>0)
  for(const [a,hit] of results){
   this.impact(a,Math.round(hit.amount),hit.head)
   if(this.score[me.team]>=this.goal)break
  }
  return true
 }
 slash(){
  const m=this.me,p=this.eye,f=this.direction
  m.flashAt=this.time;this.emit('slash',KNIFE)
  if(this.predicting)return
  let best=2.45,target
  for(const a of this.actors){
   if(!a.hp||a.team===m.team||a.protect>0)continue
   const dx=a.x-m.x,dz=a.z-m.z,dy=a.y-m.y,d=hypot(dx,dy,dz)
   if(d>best||d<.001||abs(dy)>1.65||(dx*f.x+dy*f.y+dz*f.z)<.62*d)continue
   if(!clearView(this.map.walls,p,a,1.1))continue
   target=a;best=d
  }
  if(!target)return
  const dx=m.x-target.x,dz=m.z-target.z
  const behind=dx*sin(target.yaw)+dz*cos(target.yaw)>.5*hypot(dx,dz)
  target.backstab=behind
  this.impact(target,behind?target.hp:this.kit.power)
 }
 // Pulling the pin spends the charge. Its one clock follows it from the
 // hand to the field, including if the carrier is eliminated mid-throw.
 prime(){
  const m=this.me
  if(!m.hp||!this.grenades||this.end)return false
  this.grenades=0;this.tossCount++;this.tap=0;m.protect=0
  this.load=0;this.aim=0;this.fuse=GRENADE_FUSE
  this.nextFuseTick=GRENADE_FUSE-1
  this.emit('prime')
  return true
 }
 tickFuse(dt){
  this.fuse-=dt
  if(this.fuse<=FUSE_EPSILON){
   // Only the host decides whether a last-moment release made it in time.
   if(this.predicting)this.fuse=FUSE_EPSILON
   else this.launchGrenade(0,0,0,0)
  }else if(this.fuse<=this.nextFuseTick+FUSE_EPSILON){
   // Network corrections can cross a second boundary more than once.
   this.nextFuseTick=Math.ceil(this.fuse-FUSE_EPSILON)-1
   this.emit('fuseTick')
  }
 }
 launchGrenade(vx,vy,vz,t){
  this.fuse=0
  if(this.predicting)return
  const owner=this.me.id
  this.projectiles.push({...this.eye,id:owner+10*this.tossCount,owner,vx,vy,vz,t})
 }
 dropGrenade(){
  if(this.fuse)this.launchGrenade(0,0,0,this.fuse)
 }
 toss(){
  const m=this.me
  // A tap may start and finish between two input packets.
  if(!m.hp||this.end||(!this.fuse&&!this.prime()))return false
  const f=this.direction
  this.launchGrenade(21*f.x+.55*m.vx,21*f.y+3.5+.55*m.vy,21*f.z+.55*m.vz,this.fuse)
  this.tap=0;this.cool=max(this.cool,.38)
  this.emit('toss',this.slot)
  return true
 }
 fly(dt){
  const {walls,bounds}=this.map,r=.115
  for(let i=this.projectiles.length-1;i>=0;i--){
   const p=this.projectiles[i],step=min(dt,p.t)
   p.vy-=19*step
   // Resolve each axis separately to bounce against the deck, crates and rails.
   let x=p.x+p.vx*step,z=p.z+p.vz*step
   if(abs(x)>bounds.x-r||walls.some(w=>p.y-r<w.h&&inside(w,x,p.z,r)))p.vx*=-.52
   else p.x=x
   if(abs(z)>bounds.z-r||walls.some(w=>p.y-r<w.h&&inside(w,p.x,z,r)))p.vz*=-.52
   else p.z=z
   let top=0
   for(const w of walls)if(inside(w,p.x,p.z,r))top=max(top,w.h)
   p.y+=p.vy*step
   if(p.y<top+r){
    p.y=top+r
    p.vy=p.vy< -1.2?-p.vy*.42:0
    const drag=p.vy?.66:Math.exp(-6*step)
    p.vx*=drag;p.vz*=drag
   }
   p.t-=dt
   if(p.t>FUSE_EPSILON)continue
   this.projectiles.splice(i,1)
   const burst={id:p.id,x:p.x,y:p.y,z:p.z}
   this.blasts.push(burst)
   if(this.blasts.length>10)this.blasts.shift()
   this.emit('blast',burst)
   const owner=this.actors[p.owner]
   for(const b of this.actors){
    if(!b.hp||(owner!==b&&owner.team===b.team)||b.protect>0||this.score[owner.team]>=this.goal)continue
    const damage=grenadeDamage(walls,p,b)
    if(!damage)continue
    if(owner===this.me&&owner!==b)this.impact(b,damage)
    else this.damage(b,owner,damage)
   }
  }
 }
 earn(count,caption){
  this.xp+=count
  if(caption){this.alerts.unshift({xp:count,caption,t:this.time});this.alerts.length=min(3,this.alerts.length)}
  this.emit('xp',count)
 }
 damage(a,by,amount,critical=false){
  if(!a.hp||a.protect>0||this.end)return
  a.hp=max(0,a.hp-amount);a.damageAt=this.time
  if(a===this.me){this.threat=by;this.emit('hurt')}
  else this.emit('flash',a)
  if(a.hp)return
  if(a===this.me)this.dropGrenade()
  a.slide=a.slideCooldown=0;a.slideAir=false
  this.emit('eliminate',a)
  a.respawn=RESPAWN;a.deaths++
  if(a!==by){
   by.kills++;by.streak++;by.best=max(by.best,by.streak)
   if(!this.mode)this.score[by.team]++
  }
  this.killfeed.unshift({a:by,b:a,t:this.time,critical,backstab:!!a.backstab})
  this.killfeed.length=min(this.killfeed.length,4)
  if(a===this.me){this.killer=by===a?'Your grenade':by.name;this.emit('down')}
  this.credit(a,by,critical,a.tag)
 }
 credit(a,by,critical,tag){
  if(a===by)return
  if(by===this.me){
   this.killAt=this.time;this.earn(critical?125:100,(a.backstab?'BACKSTAB  ':critical?'HEADSHOT  ':'ELIMINATED  ')+a.name.toUpperCase())
   this.emit('kill',by.streak)
  }else if(a.team!==this.me.team&&this.time-tag<5){
   this.me.assists++;this.earn(50,'ASSIST')
  }
 }
 botMove(a,dt,x,z,destination,fighting,inZone){
  const level=this.level,now=this.time
  if(a.grounded&&!a.y&&!inZone&&!a.lane&&now>=a.agileAt&&now>=a.scanAt){
   // Decide at a limited rate, independently of the physics tick.
   a.scanAt=now+.10+random()*.04
   const lane=chooseLane(this.map,a,destination,level,this.actors)
   if(lane){
    if(random()<[.14,.49,.79,1][level]){
     a.lane=lane;a.lineUpUntil=now+dist(a,lane.entry)/5.25+.46
    }else a.scanAt=now+.95
   }else if(level>0){
    const n=this.wallContact(a)
    const leap=n&&wallRun(this.map,a,n,x,z,destination,fighting)
    if(leap){
     if(random()<[0,.13,.36,.78][level]){
      this.takeoff(a,null)
      a.leap=leap;leap.pushAt=now+.105
      a.agileAt=now+[0,7,5,3.3][level]+random()
     }else a.scanAt=now+.69
    }
   }
  }
  if(a.lane){
   const lane=a.lane,dx=lane.entry.x-a.x,dz=lane.entry.z-a.z
   const gap=dx*lane.x+dz*lane.z+.70,off=abs(dx*lane.z-dz*lane.x)
   if(now>a.lineUpUntil||!a.grounded||inZone||gap<-.002){
    a.lane=null;a.scanAt=now+.45
   }else if(off<=.115&&gap<=1.05){
    // Re-check the actual footprint after steering. A bot never teleports
    // to the entry point, even when bumped sideways by another actor.
    const plan=this.vaultVector(a,lane.x,lane.z)
    if(plan){
     this.takeoff(a,plan)
     a.agileAt=now+[6,3.75,2.4,1.35][level]+random()*.6
    }
    a.lane=null;a.scanAt=now+.45
   }else{
    const k=min(10,5.25/max(.01,hypot(dx,dz)))
    x=dx*k;z=dz*k
   }
  }
  if(a.leap){
   const leap=a.leap
   if(now<leap.pushAt){
    x=leap.x;z=leap.z
   }else{
    // At the second jump, the wall must still be in reach. Running
    // past a corner turns this into a normal jump instead.
    const n=this.bounceNormal(a)
    if(n&&n.x===leap.n.x&&n.z===leap.n.z)this.rebound(a,n)
    a.leap=null
   }
  }
  if(a.motion===1){
   // Keep moving through the landing instead of turning back to an old corner.
   const k=5.25/max(1,hypot(a.vx,a.vz))
   x=a.vx*k;z=a.vz*k
  }
  const flying=!a.grounded
  this.moveBody(a,dt,x,z,15)
  if(flying&&a.grounded){a.goal=null;a.route=0;a.leap=null}
 }
 bot(a,dt){
  const walls=this.map.walls,difficulty=a.team||this.online?min(this.level,2):1
  const origin=vec(a.x,a.z,a.y+1.52)
  a.think-=dt;a.shift-=dt;a.delay-=dt;a.route-=dt
  if(a.think<=0){
   a.think=.13+.075*random()
   let best=Infinity,foe=null,nearest=Infinity,hunt=null
   for(const b of this.actors){
    if(a.team===b.team||!b.hp||b.protect>0)continue
    const d=dist(a,b)
    if(d<nearest){nearest=d;hunt=b}
    const angle=abs(turn(a.yaw,atan2(a.x-b.x,a.z-b.z)))
    if(d>39||(d>8&&angle>1.92&&a.target!==b&&this.time-b.flashAt>1.5&&this.time-a.damageAt>2.2))continue
    const human=b===this.me||b.human,duck=b===this.me?this.crouch:b.duck
    const priority=d*(a.target===b?.68:1)*(human?1.12:1)
    if(priority<best&&clearView(walls,origin,b,human?1.5-duck*.51:1.55)){best=priority;foe=b}
   }
   if(a.target!==foe){
    a.burst=0;a.delay=.27+random()*.32+.09*(1-difficulty);a.target=foe
   }
   a.hunt=hunt
  }
  let x=0,z=0,face=a.yaw,pitch=0
  const b=a.target&&a.target.hp?a.target:null
  const inZone=this.mode&&dist(a,this.zone)<3.35
  const rush=this.mode&&!inZone&&a.seat%5!==4
  if(b){
   const dx=b.x-a.x,dz=b.z-a.z,d=max(.01,hypot(dx,dz))
   face=atan2(-dx,-dz)
   const human=b===this.me||b.human,duck=b===this.me?this.crouch:b.duck
   pitch=Math.atan2(b.y-a.y-(human?duck*.51:0),d)
   if(a.shift<=0){a.side=-a.side;a.shift=.48+random()*1.08}
   const side=a.side*(inZone?1.15:2.05),f=d>18?2.8:d<4?-2.8:.35
   x=(dx*f-dz*side)/d;z=(dz*f+dx*side)/d
   if(a.delay<=0&&abs(turn(a.yaw,face))<.32&&clearView(walls,origin,b,human?1.52-duck*.51:1.55)){
    a.protect=0;a.flashAt=this.time
    if(a.burst===0)a.burst=3+floor(random()*4)
    a.delay=--a.burst>0?.145+random()*.065:.43+random()*.53
    const chance=clamp(.65-d*.011+.135*(difficulty-1)-(human?.085+min(b.speed,8)*.015:0),.09,.86)
    const success=random()<chance
    this.emit('botFire',a,b,success)
    if(success)this.damage(b,a,human?14+3*difficulty:23)
   }
  }
  let destination=b
  if(!b||rush){
   if(this.mode){
    if(!a.point||a.point.zone!==this.zone||dist(a,a.point)<.65){
     let t=a.id*2.39+this.time*.27
     for(let i=0;i<4;i++,t+=PI/2){
      a.point=vec(this.zone.x+2.15*sin(t),this.zone.z+2.15*cos(t))
      if(!walls.some(w=>inside(w,a.point.x,a.point.z,.46)))break
      a.point=vec(this.zone.x,this.zone.z)
     }
     a.point.zone=this.zone
    }
    destination=a.point
   }else if(this.time<this.openingTime&&abs(a.z)>6){
    const routes=this.opening[Number(a.seat>=5)]
    destination=routes[(a.seat%5)%routes.length]
   }else destination=a.hunt||this.zones[0]
   if(!a.goal||dist(a,a.goal)<.27||a.route<=0){
    a.goal=this.map.next(a,destination);a.route=.23+random()*.17
   }
   const dx=a.goal.x-a.x,dz=a.goal.z-a.z,d=max(.08,hypot(dx,dz)),speed=inZone?2.1:b?3.5:5.25
   x=dx/d*speed;z=dz/d*speed
   if(!b&&d>.08)face=atan2(-dx,-dz)
  }
  for(const other of this.actors){
   if(a===other||!other.hp)continue
   const dx=a.x-other.x,dz=a.z-other.z,d=hypot(dx,dz)
   if(d<1.53&&d>.001){x+=dx*(1.53-d)*3.4/d;z+=dz*(1.53-d)*3.4/d}
  }
  this.botMove(a,dt,x,z,destination,!!b,inZone)
  if(!b&&(a.lane||a.motion===1)&&a.speed>.1)face=atan2(-a.vx,-a.vz)
  a.yaw=(a.yaw+turn(a.yaw,face)*(1-Math.exp(-11*dt)))%TAU
  a.aimPitch=ease(a.aimPitch,pitch,8,dt)
 }
 objective(dt){
  const prev=this.holding
  let blue=false,orange=false,occupy=false
  this.zoneTime=30-(this.time%30)
  this.zone=this.zones[floor(this.time/30)%this.zones.length]
  for(const a of this.actors)if(a.hp&&dist(a,this.zone)<3.8){
   if(a.team)orange=true;else blue=true
   if(a===this.me)occupy=true
  }
  this.holding=blue?(orange?2:0):(orange?1:-1)
  if(prev!==this.holding&&this.holding===0&&occupy)this.emit('capture')
  if(this.holding===0||this.holding===1){
   if(prev!==this.holding)this.pointTimer=0
   this.pointTimer+=dt
   if(this.pointTimer>=1){
    this.pointTimer--
    this.score[this.holding]++
    for(const a of this.actors)if(a.hp&&a.team===this.holding&&dist(a,this.zone)<3.8)a.points++
    if(occupy){this.earn(10,this.me.points%5===1?'ZONE HELD':null)}
   }
  }
 }
 step(dt,input){
  if(this.end)return
  this.time+=dt
  for(const a of this.actors){
   if(a.vacant)continue
   if(!a.hp){
    a.respawn=max(0,a.respawn-dt)
    if(!a.respawn&&!this.holdRespawn(a))this.spawn(a,false)
    continue
   }
   a.protect=max(0,a.protect-dt)
   const recover=this.time-a.damageAt-healDelay
   if(a.hp<100&&recover>0)a.hp=min(100,a.hp+min(dt,recover)*healRate)
   if(a===this.me)this.play(dt,input);else this.bot(a,dt)
   if(this.score[0]>=this.goal||this.score[1]>=this.goal)break
  }
  if(this.projectiles.length)this.fly(dt)
  if(this.mode)this.objective(dt)
  if(this.score[0]>=this.goal||this.score[1]>=this.goal||this.left<=0){
   this.end=true;this.earn(this.score[0]>this.score[1]?250:100)
  }
 }
}
