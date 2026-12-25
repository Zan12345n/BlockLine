import { Session, kits, clamp, ease, dist, KNIFE, RESPAWN, GRENADE_FUSE, SLIDE, SLIDE_COOLDOWN, validPair } from './sim.js'
import {seatOf,validSeats} from './teams.js'

// Snapshot rows start with the host and their four allies. Each renderer
// expects the local player at index zero and their own allies at 1..4.
const seat = n => Number.isInteger(n) && n >= 0 && n < 10
const relativeSeat = (n,first) => 5*((n>=5)^(first>=5))+(n-first+10)%5
const integer = (n, max = 1e9) => Number.isInteger(n) && n >= 0 && n <= max
const finite = (n, max) => Number.isFinite(n) && Math.abs(n) <= max
const numbers = (row, len) => {
 if (!Array.isArray(row) || row.length !== len) return false
 for (let i=0; i<len; ++i) if (!finite(row[i],1e9)) return false
 return true
}
const round = x => Math.round(x*1000)/1000
const noop = () => {}
const idle = {forward:0, right:0}
const safeName = name => String(name || '').replace(/[<>&"'\u0000-\u001f\u007f]/g,'').trim().slice(0,16)
function seatPlayer(a,{id,name,slot}){
 a.botName=a.name
 a.name=safeName(name)||'Player '+(id+1)
 a.human=true
 a.vacant=false
 a.hp=100
 a.kitSlot=slot
 a.duck=0
}
// Keep bit 16 reserved so older clients encode the remaining flags correctly.
const flags = {fire:1, aim:2, run:4, crouch:8, alive:32, editing:64, spent:128, cooking:256}
const permitted=(slot,primary,secondary)=>slot===primary||slot===secondary||slot===KNIFE
const readFlags = (right,forward,bits) => ({right,forward,fire:!!(bits&1),aim:!!(bits&2),run:!!(bits&4),crouch:!!(bits&8)})
const movement = ({x,y,z,vx,vy,vz,grounded,motion,motionLeft,bounced,slide,slideAir,slideCooldown}) =>
 ({x,y,z,vx,vy,vz,grounded,motion,motionLeft,bounced,slide,slideAir,slideCooldown})
function changedTrajectory(sample,truth){
 const dy=Math.abs(sample.y-truth.y)
 if(Math.abs(sample.slide-truth.slide)>.12)return true
 if(!sample.grounded&&!truth.grounded&&sample.slideAir!==truth.slideAir)return true
 if((sample.slideAir&&truth.slideAir||sample.slide&&truth.slide)&&
    Math.hypot(sample.vx-truth.vx,sample.vz-truth.vz)>4)return true
 // At slide-jump speed even a few ticks' disagreement about landing can
 // visibly pull the camera backwards. Smooth a near-touchdown discrepancy
 // instead of restoring an old position after both peers have landed.
 if(truth.grounded&&sample.slideAir&&sample.vy<0&&dy<.5)return false
 if(truth.grounded)return !sample.grounded||dy>.05
 // One side can touch down a few ticks earlier than the other.
 if(sample.grounded)return truth.vy>0||dy>.5
 if(sample.bounced!==truth.bounced || dy>.65 || Math.abs(sample.vy-truth.vy)>3)return true
 if(sample.motion!==truth.motion)return Math.max(sample.motionLeft,truth.motionLeft)>.09
 return truth.motion!==0 && (Math.abs(sample.motionLeft-truth.motionLeft)>.11 ||
  Math.hypot(sample.vx-truth.vx,sample.vz-truth.vz)>3)
}
const validInput = p => {
 if (!integer(p?.seq) || !numbers(p.keys,13)) return false
 const [life,right,forward,yaw,pitch,bits,slot,trigger,jump,reload,primary,secondary,slide] = p.keys
 return integer(life,500) && finite(right,1) && finite(forward,1) &&
   finite(yaw,7) && finite(pitch,1.48) && integer(bits,511) &&
   (!(bits&flags.cooking) || (bits&(flags.alive|flags.spent))===flags.alive) &&
   validPair(primary,secondary) && permitted(slot,primary,secondary) &&
   integer(trigger) && integer(jump) && integer(reload) && integer(slide)
}

// The owner advances the world once. Each additional player gets the same
// movement, cooldown, ammo and collision rules as solo, on the shared actors.
class Authority extends Session {
 constructor(map,settings,effects,roster,hostSeat) {
  super(map,settings,undefined,hostSeat)
  this.online=true
  this.seq=0
  this.people=new Map()
  this.traces=Array(10).fill(null)
  const trace=(a,point,hit)=>{
   this.traces[a.id]=[round(point.x),round(point.y),round(point.z),Number(hit)]
  }
  this.emit=(event,a,b,c)=>{
   if(event==='botFire')trace(a,b,c)
   if(event==='fire')trace(this.me,b,c)
   effects(event,a,b,c)
  }
  for(const person of roster){
   const {id,slot,secondary=4}=person
   const a=this.actors[id]
   seatPlayer(a,person)
   if(!id)continue
   const user=new Session(map,{...settings,slot,secondary},(event,index,point,hit)=>{
    if(event==='fire')this.emit('botFire',a,point,hit)
    if(event==='slash')this.emit('botSlash',a)
   })
   user.actors=this.actors
   user.me=a
   user.score=this.score
   user.projectiles=this.projectiles
   user.blasts=this.blasts
   user.damage=(...args)=>this.damage(...args)
   this.people.set(id,{user,ack:0,controls:idle,seen:-5,trigger:0,jump:0,reload:0,slide:0,points:0,tags:new Float64Array(10).fill(-100)})
  }
 }
 receive(id,packet){
  const record=this.people.get(id)
  if(!record || this.end || !validInput(packet) || packet.seq<=record.ack)return false
  const {user}=record, a=user.me
  const [life,right,forward,yaw,pitch,bits,slot,trigger,jump,reload,primary,secondary,slide]=packet.keys
  if(life!==a.deaths)return false
  // A client cannot equip an unselected item by forging a new pair or
  // claiming to be dead. Only the authoritative health opens the editor.
  if(a.hp && (bits&flags.alive) &&
     (primary!==user.primary||secondary!==user.secondary||bits&flags.editing))return false
  record.ack=packet.seq
  record.seen=this.time
  if(a.hp && (bits & flags.alive)){
   a.yaw=yaw
   user.pitch=clamp(pitch,-1.47,1.47)
   user.select(slot)
   record.controls=readFlags(right,forward,bits)
   // Repeat counters on every input so a lost packet doesn't swallow a tap.
   if(trigger!==record.trigger){user.tap=.12;user.pressHeld=false}
   // Process an edge before a jump in the same packet. The host checks
   // speed, cooldown, surface and clearance using its own movement state.
   if(slide!==record.slide)user.startSlide(record.controls)
   if(jump!==record.jump)user.jump(record.controls)
   if(reload!==record.reload)user.reload()
   // Only the owner measures cooking time. Hold and release are repeated
   // states. A release arriving without a hold is a full-fuse quick throw.
   if((bits&flags.cooking)&&user.grenades)user.prime()
   if((bits&flags.spent)&&(user.grenades||user.fuse))user.toss()
  }else{
   record.controls=idle
   if(!a.hp && !(bits&flags.alive)){
    user.editing=!!(bits&flags.editing)
    if(primary!==user.primary||secondary!==user.secondary)user.setLoadout(primary,secondary)
   }
  }
  Object.assign(record,{trigger,jump,reload,slide})
  return true
 }
 drop(id){
  if(!this.people.delete(id))return false
  const a=this.actors[id]
  a.human=false
  a.kitSlot=0
  a.duck=0
  if(this.disabledBots & (1<<a.seat)){
   a.vacant=true
   a.hp=a.respawn=0
   this.traces[id]=null
   // Keep the shared array in place for the remaining human sessions.
   for(let i=this.projectiles.length-1;i>=0;i--)if(this.projectiles[i].owner===id)this.projectiles.splice(i,1)
  }else{
   a.name=a.botName
   if(a.hp)super.spawn(a,false)
  }
  for(const r of this.people.values())r.tags[id]=-100
  return true
 }
 holdRespawn(a){
  return this.people?.get(a.id)?.user.editing || super.holdRespawn(a)
 }
 spawn(a,first){
  const owner=this.people?.get(a.id)
  if(!owner)return super.spawn(a,first)
  owner.user.spawn(a,first)
  owner.controls=idle
  a.duck=0
  a.cooking=false
 }
 bot(a,dt){
  const record=this.people.get(a.id)
  if(!record)return super.bot(a,dt)
  if(this.time-record.seen>.48)record.controls=idle
  const {user}=record
  user.time=this.time
  user.play(dt,record.controls)
  a.aimPitch=user.pitch
  a.duck=user.crouch
  a.cooking=!!user.fuse
 }
 play(dt,input){
  super.play(dt,input)
  this.me.aimPitch=this.pitch
  this.me.duck=this.crouch
 }
 damage(a,by,amount,critical){
  if(!a.hp || a.protect>0 || this.end)return
  const victim=this.people.get(a.id), shooter=this.people.get(by.id)
  if(victim)victim.user.threat=by
  if(shooter&&by!==a){
   shooter.tags[a.id]=this.time
   // Grenade impacts happen in the shared world, outside user.play().
   shooter.user.hitAt=this.time
   shooter.user.head=!!critical
  }
  super.damage(a,by,amount,critical)
  if(!a.hp){
   if(victim)victim.user.dropGrenade()
   for(const p of this.people.values()){
    p.user.time=this.time
    if(by!==a)p.user.credit(a,by,critical,p.tags[a.id])
    p.tags[a.id]=-100
   }
  }
 }
 step(dt,input){
  if(this.end)return
  super.step(dt,input)
  for(const p of this.people.values()){
   const {user}=p,a=user.me
   user.time=this.time
   if(a.points>p.points){
    p.points=a.points
    user.earn(10)
   }
   if(this.end)user.earn(this.score[a.team]>this.score[1-a.team]?250:100)
  }
 }
 snapshot(){
  return {
   seq:++this.seq,map:this.map.id??0,
   clock:[round(this.time),Number(this.end),...this.score,this.zone.x,this.zone.z,round(this.zoneTime),this.holding],
   actors:this.actors.map(a=>[a.x,a.y,a.z,a.yaw,a.aimPitch,a.vx,a.vy,a.vz,a.speed,a.hp,a.protect,a.respawn,
    a.damageAt,a.flashAt,a.kills,a.deaths,a.assists,a.streak,a.best,a.points,Number(a.grounded),a.duck||0,
    a.motion,a.motionLeft,Number(a.bounced),a.slide,Number(a.slideAir),a.slideCooldown].map(round)),
   players:this.actors.map(a=>{
    const row=this.people.get(a.id),p=a.id===0?this:row?.user
    // Transmit ammo only for the two equipped slots, in loadout order.
    if(!p)return null
    const player=[row?.ack||0,p.slot,p.ammo[p.primary],p.ammo[p.secondary],p.grenades,
     round(p.load),round(p.cool),p.xp,round(p.hitAt),round(p.killAt),
     Number(!!p.head),p.threat?.id??-1,p.primary,p.secondary]
    // Keep idle rows unchanged. A live fuse must never round to zero.
    if(p.fuse)player.push(Math.max(.001,round(p.fuse)))
    return player
   }),
   projectiles:this.projectiles.map(p=>[p.id,p.owner,p.x,p.y,p.z,p.vx,p.vy,p.vz,p.t].map(round)),
   blasts:this.blasts.map(p=>[p.id,p.x,p.y,p.z].map(round)),
   kills:this.killfeed.map(e=>[e.a.id,e.b.id,Number(e.critical),round(e.t),Number(!!e.backstab)]),
   traces:this.traces.slice()
  }
 }
}

function validSnapshot(data,game){
 if(!integer(data?.seq) || data.map!==(game.map.id??0) || !numbers(data.clock,8))return false
 const {bounds}=game.map
 const traceLimit=game.traceRange+Math.max(bounds.x,bounds.z,game.ceiling)+6
 const fallSpeed=Math.max(24,Math.sqrt(48*game.ceiling)+2)
 const [time,end,s0,s1,x,z,zt,hold]=data.clock
 if(time<0 || time>301 || !integer(end,1) || !integer(s0,100) || !integer(s1,100) ||
    !finite(x,bounds.x)|| !finite(z,bounds.z) || !finite(zt,30) || !integer(hold+1,3))return false
 for(const rows of [data.actors,data.traces,data.players])if(!Array.isArray(rows)||rows.length!==10)return false
 for(let i=0;i<10;i++){
  const a=data.actors[i],p=data.players[i],s=data.traces[i]
  const actor=game.fromServer(i)
  if(p===null?i===0:!actor.human)return false
  if(!numbers(a,28) || !finite(a[0],bounds.x) || a[1]<0 || a[1]>game.ceiling || !finite(a[2],bounds.z) || !finite(a[3],7) || !finite(a[4],2) ||
   !finite(a[5],18) || !finite(a[6],fallSpeed) || !finite(a[7],18) || !finite(a[8],18) || a[8]<0 || a[9]<0 || a[9]>100 ||
   !finite(a[10],2) || !finite(a[11],RESPAWN) || !finite(a[12],301) || !finite(a[13],301) ||
   !a.slice(14,20).every(n=>integer(n,2000)) || !integer(a[20],1) || a[21]<0 || a[21]>1 ||
   !integer(a[22],2) || a[23]<0 || a[23]>.75 || !integer(a[24],1) ||
   a[25]<0 || a[25]>SLIDE || !integer(a[26],1) || a[27]<a[25] || a[27]>SLIDE_COOLDOWN ||
   a[25]&&!a[20] || a[26]&&a[20] || (a[25]||a[26])&&a[22])return false
  if(p===null && (game.disabledBots & (1<<actor.seat)) && (a[9]||a[11]))return false
  if(p!==null && (!(numbers(p,14)||numbers(p,15))||!integer(p[0])||!validPair(p[12],p[13])||!permitted(p[1],p[12],p[13])||
   (p.length===15&&(!a[9]||p[4]||p[5]||p[14]<=0||p[14]>GRENADE_FUSE))||
   !integer(p[2],kits[p[12]].size)||!integer(p[3],kits[p[13]].size)||!integer(p[4],1)||!finite(p[5],5)||!finite(p[6],2)||
   !integer(p[7],240000)||!finite(p[8],301)||!finite(p[9],301)||!integer(p[10],1)||!integer(p[11]+1,10)))return false
  if(s!==null&&(!numbers(s,4)||!s.every(n=>finite(n,traceLimit))||!integer(s[3],1)))return false
 }
 // A player can respawn and throw again before the previous fuse expires.
 return Array.isArray(data.projectiles)&&data.projectiles.length<=20&&data.projectiles.every(p=>
   numbers(p,9)&&integer(p[0])&&seat(p[1])&&p.slice(2,8).every(n=>finite(n,100))&&p[8]>=0&&p[8]<=GRENADE_FUSE) &&
   Array.isArray(data.blasts)&&data.blasts.length<=10&&data.blasts.every(b=>
   numbers(b,4)&&integer(b[0])&&b.slice(1).every(n=>finite(n,100))) &&
   Array.isArray(data.kills)&&data.kills.length<=4&&data.kills.every(k=>
   numbers(k,5)&&seat(k[0])&&seat(k[1])&&integer(k[2],1)&&finite(k[3],301)&&integer(k[4],1))
}

class Replica extends Session {
 constructor(map,settings,effects,roster,hostSeat,id){
  super(map,settings,effects,hostSeat)
  this.online=true
  this.predicting=true
  this.id=id
  this.opposite=Number(id>=5)
  this.team^=this.opposite
  this.ack=0
  this.seq=0
  this.since=0
  this.triggers=0
  this.jumps=0
  this.slides=0
  this.reloads=0
  this.localClock=0
  this.lastAction=-5
  this.pose=[]
  this.history=[]
  this.correct={x:0,z:0}
  this.controls={...idle}
  const base=this.actors.map(a=>({...a}))
  for(const a of base){
   const b=this.fromServer(a.id)
   const {id,team}=b
   Object.assign(b,a,{id,team,botName:a.name})
  }
  for(const person of roster)seatPlayer(this.fromServer(person.id),person)
  this.emit=(event,...args)=>{
   if(event==='jump')this.jumps++
   if(event==='slide')this.slides++
   if(event==='reload')this.reloads++
   if(event==='swap'||event==='fire'||event==='reload'||event==='slash'||event==='prime'||event==='toss')this.lastAction=this.localClock
   effects(event,...args)
  }
 }
 fromServer(id){
  return this.actors[relativeSeat(id,this.id)]
 }
 jump(input=this.controls){
  const accepted=super.jump(input)
  // Capture the direction at button-down, even if a key was pressed and
  // released between frames. Subsequent packets send current held controls.
  if(accepted)this.jumpInput={right:input.right||0,forward:input.forward||0}
  return accepted
 }
 step(dt,inp){
  if(this.end)return
  this.localClock+=dt
  this.time+=Math.min(dt,Math.max(0,.3-this.since))
  this.since+=dt
  if(this.mode)this.zoneTime=Math.max(0,this.zoneTime-dt)
  const trigger=inp.fire||this.tap>0
  if(trigger&&!this.triggerHeld)this.triggers++
  this.triggerHeld=trigger
  Object.assign(this.controls,inp)
  const me=this.me
  // Only movement and blaster presentation are predicted, never damage,
  // eliminations, XP or objective ownership.
  if(me.hp){
   this.play(dt,inp)
   const corr=this.correct
   const alpha=1-Math.exp(-dt*13)
   const ox=me.x,oz=me.z
   this.move(me,corr.x*alpha,corr.z*alpha)
   // Unacknowledged samples share the error of the original prediction.
   // Adjust them too or delayed replies repeatedly apply the same offset.
   for(const sample of this.history){
    sample.x+=me.x-ox
    sample.z+=me.z-oz
   }
   corr.x*=1-alpha
   corr.z*=1-alpha
  }else me.respawn=Math.max(0,me.respawn-dt)
  const lead=Math.min(this.since,.09)
  // Present grenades smoothly between packets. Only the authority performs
  // collisions, expiry and damage, so a speculative blast cannot be scored.
  const advance=clamp(.09-this.since+dt,0,dt)
  for(const p of this.projectiles){
   p.x+=p.vx*advance;p.z+=p.vz*advance
   p.y=Math.max(.115,p.y+p.vy*advance)
   p.t=Math.max(0,p.t-advance)
  }
  for(const a of this.actors){
   const dest=this.pose[a.id]
   if(!dest||a===me||!a.hp)continue
   a.motionLeft=Math.max(0,dest.motionLeft-this.since)
   a.slide=Math.max(0,dest.slide-this.since)
   a.slideCooldown=Math.max(0,dest.slideCooldown-this.since)
   if(!a.motionLeft)a.motion=0
   a.x=ease(a.x,dest.x+dest.vx*lead,23,dt)
   a.z=ease(a.z,dest.z+dest.vz*lead,23,dt)
   a.y=ease(a.y,Math.max(0,dest.y+dest.vy*lead),23,dt)
   const diff=dest.yaw-a.yaw
   a.yaw+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-dt*28))
   a.aimPitch=ease(a.aimPitch,dest.pitch,23,dt)
  }
 }
 input(){
  const m=this.me,c=this.controls
  let bits=m.hp?flags.alive:0
  if(!m.hp&&this.editing)bits|=flags.editing
  if(this.fuse)bits|=flags.cooking
  else if(!this.grenades)bits|=flags.spent
  for(const key of ['fire','aim','run','crouch'])if(c[key])bits|=flags[key]
  const seq=++this.seq
  const axes=this.jumpInput||c
  this.jumpInput=null
  this.history.push({seq,...movement(m),jumps:this.jumps,slides:this.slides,time:this.localClock})
  if(this.history.length>64)this.history.shift()
  return {seq,keys:[m.deaths,round(axes.right||0),round(axes.forward||0),round(m.yaw),round(this.pitch),
   bits,this.slot,this.triggers,this.jumps,this.reloads,this.primary,this.secondary,this.slides]}
 }
 reconcile(dest,player,spawn){
  const m=this.me
  const [ack,slot,c0,c1,grenades,load,cool]=player
  const primary=player[12],secondary=player[13]
  // Within a life, only advance from available to held to spent. Stale
  // snapshots must neither re-arm a throw nor cancel a pending prime.
  if(spawn||!m.hp||!grenades){
   if(spawn||!m.hp||!player[14])this.fuse=0
   else if(this.fuse||this.grenades)this.fuse=player[14]
   this.grenades=grenades
  }
  const sample=this.history.find(s=>s.seq===ack)
  // An older acknowledgement cannot cancel an unconfirmed jump. If a
  // confirmed action took a different path, restore position and momentum
  // together to avoid dropping the player into the side of a crate.
  const waiting=s=>s.jumps!==this.jumps||s.slides!==this.slides
  const pending=sample?waiting(sample):this.history.some(waiting)
  const snap=sample?changedTrajectory(sample,dest) || dist(sample,dest)>2.6:
   (!ack&&!this.jumps&&!this.slides&&!this.seq)||(this.since>.7&&dist(m,dest)>3)
  if(spawn || !m.hp || (!pending&&snap)){
   this.history.length=0
   this.correct={x:0,z:0}
   Object.assign(m,movement(dest))
   if(spawn){
    this.jumpInput=null
    this.forward=this.strafe=0
    this.controls={...idle}
    m.yaw=dest.yaw
    this.pitch=dest.pitch
    this.kick=this.tap=this.aim=this.crouch=this.bob=this.swayX=this.swayY=0
    this.lastAction=-5
    this.sprint=this.duckHeld=false
    this.primary=primary;this.secondary=secondary
    this.slot=m.kitSlot=slot
    this.editing=this.pressHeld=this.triggerHeld=false
    this.alerts.length=0
   }
  }else if(sample){
   // Compare at the input the host has actually processed. Keep movement
   // generated since then, gradually absorbing only the prediction error.
   const dx=dest.x-sample.x,dz=dest.z-sample.z
   if(!pending)this.correct={x:dx,z:dz}
   this.history=this.history.filter(s=>s.seq>ack)
  }
  // Keep the locally selected kit while a switch is travelling to the host.
  if(spawn||!m.hp||(slot===this.slot&&this.localClock-this.lastAction>.2&&(!sample||sample.time>=this.lastAction))){
   this.ammo.fill(0)
   this.ammo[primary]=c0;this.ammo[secondary]=c1
   this.cool=cool
   const delay=sample?Math.min(.25,this.localClock-sample.time):0
   if(this.fuse)this.load=0
   else{
    const remaining=Math.max(0,load-delay)
    if(this.load<=0||Math.abs(remaining-this.load)>.2)this.load=remaining
    if(load>0&&this.load<=0)this.ammo[slot]=kits[slot].size
   }
  }
  if(spawn)this.emit('spawn')
 }
 apply(packet){
  if(this.end || !validSnapshot(packet,this) || packet.seq<=this.ack || !packet.players[this.id])return false
  const player=packet.players[this.id]
  if(player[7]<this.xp)return false
  const fresh=!this.ack
  this.ack=packet.seq
  const [time,end,s0,s1,x,z,zt,hold]=packet.clock
  const own=this.me,oldKills=own.kills,oldAssists=own.assists,oldPoints=own.points,lastHold=this.holding
  this.time=time
  this.score=this.opposite?[s1,s0]:[s0,s1]
  this.zone={x,y:0,z}
  this.zoneTime=zt
  this.holding=(hold===1||hold===0)?hold^this.opposite:hold
  this.killfeed=packet.kills.map(([a,b,head,t,back])=>({a:this.fromServer(a),b:this.fromServer(b),critical:!!head,t,backstab:!!back}))
  this.projectiles=packet.projectiles.map(([id,owner,x,y,z,vx,vy,vz,t])=>
   ({id,owner:this.fromServer(owner).id,x,y,z,vx,vy,vz,t}))
  const last=this.blasts
  this.blasts=packet.blasts.map(([id,x,y,z])=>({id,x,y,z}))
  for(const point of this.blasts)if(!last.some(p=>p.id===point.id))this.emit('blast',point)
  const threat=player[11]===-1?null:this.fromServer(player[11])
  this.threat=threat
  this.killer=threat===own?'Your grenade':threat?.name||'Opponent'
  for(let id=0;id<10;id++){
   const a=this.fromServer(id)
   if(!packet.players[id]){
    a.human=false
    a.vacant=!!(this.disabledBots & (1<<a.seat))
    if(a.vacant){
     a.hp=a.respawn=0
     continue
    }
    a.name=a.botName
   }
   const [x,y,z,yaw,pitch,vx,vy,vz,speed,hp,protect,respawn,damageAt,flashAt,kills,deaths,assists,streak,best,points,ground,duck,motion,motionLeft,bounced,slide,air,slideCooldown]=packet.actors[id]
   const spawn=hp>0 && (!a.hp||deaths!==a.deaths)
   const fell=!hp && a.hp>0,shot=flashAt>a.flashAt && time-flashAt<.32,hurt=damageAt>a.damageAt && time-damageAt<.35
   const dest={x,y,z,yaw,pitch,vx,vy,vz,grounded:!!ground,motion,motionLeft,bounced:!!bounced,slide,slideAir:!!air,slideCooldown}
   Object.assign(a,{hp,protect,respawn,damageAt,kills,deaths,assists,streak,best,points,duck})
   if(a===own){
    this.reconcile(dest,player,spawn)
    if(hurt)this.emit('hurt')
    if(fell)this.emit('down')
   }else{
    a.kitSlot=packet.players[id]?.[1]??0
    a.cooking=!!packet.players[id]?.[14]
    Object.assign(a,{speed,flashAt,vx,vy,vz,grounded:!!ground,motion,motionLeft,bounced:!!bounced,slide,slideAir:!!air,slideCooldown})
    if(fresh||spawn||!hp||dist(a,dest)>4)Object.assign(a,{x,y,z,yaw,aimPitch:pitch})
    this.pose[a.id]=dest
    if(hurt)this.emit('flash',a)
    const trace=packet.traces[id]
    if(shot&&a.kitSlot===KNIFE)this.emit('botSlash',a)
    else if(shot&&trace)this.emit('botFire',a,{x:trace[0],y:trace[1],z:trace[2]},!!trace[3])
   }
   if(fell)this.emit('eliminate',a)
  }
  const [,,,,,,,xp,hitAt,killAt,head]=player
  if(hitAt>this.hitAt&&time-hitAt<.35)this.emit('hit',!!head)
  this.hitAt=hitAt
  this.killAt=killAt
  this.head=!!head
  if(this.mode&&lastHold!==0&&this.holding===0&&dist(own,this.zone)<3.8)this.emit('capture')
  let caption
  if(own.kills>oldKills){
   this.emit('kill',own.streak)
   const hit=this.killfeed.find(e=>e.a===own&&e.b!==own)
   caption=hit?(hit.backstab?'BACKSTAB  ':hit.critical?'HEADSHOT  ':'ELIMINATED  ')+hit.b.name.toUpperCase():'ELIMINATION'
  }else if(own.assists>oldAssists)caption='ASSIST'
  else if(own.points>oldPoints&&own.points%5===1)caption='ZONE HELD'
  if(xp>this.xp)this.earn(xp-this.xp,caption)
  this.end=!!end
  this.since=0
  return true
 }
}

export function createMatch(map,settings,effects,roster,selfId){
 const owner=selfId===0
 // A connection ID remains constant when its player changes sides. The
 // conversion to snapshot rows depends only on physical seats, so a guest
 // leaving while others load cannot shift anyone else's actor.
 if(!Array.isArray(roster)||!validSeats(roster,settings.disabledBots)||
    roster.some(p=>!seat(p.id)||!validPair(p.slot,p.secondary??4)))throw Error('Invalid lobby roster')
 const local=roster.find(r=>r.id===selfId)
 const host=roster.find(r=>r.id===0)
 if(!local||!host)throw Error('Invalid lobby roster')
 const hostSeat=seatOf(host)
 const rows=new Map(roster.map(p=>[p.id,relativeSeat(seatOf(p),hostSeat)]))
 if(rows.size!==roster.length)throw Error('Invalid lobby roster')
 const players=roster.map(p=>({...p,id:rows.get(p.id)}))
 const Game=owner?Authority:Replica
 const game=new Game(map,{...settings,slot:local.slot,secondary:local.secondary??4},effects||noop,players,hostSeat,rows.get(selfId))
 return {
  game,step:(dt,input)=>game.step(dt,input),
  input:owner?noop:()=>game.input(),snapshot:owner?()=>game.snapshot():noop,
  receive:owner?(id,packet)=>game.receive(rows.get(id),packet):noop,
  apply:owner?noop:packet=>game.apply(packet),
  drop:owner?id=>game.drop(rows.get(id)):noop
 }
}
