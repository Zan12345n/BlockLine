import * as T from 'three'
import {makeOperative,pulseGeometry} from './ops.js'
import {buildMap} from './maps.js'
import {makeViewmodel} from './viewmodel.js'
import {prep,clearView,RESPAWN,GRENADE_FUSE} from './sim.js'
import {drawHUD} from './hud.js'
const {cos,sin,random,min,max,hypot}=Math
export class FrameTiming{
 constructor(software){
  this.software=software;this.scale=1;this.reset()
 }
 reset(){
  this.elapsed=this.frames=this.peak=this.cost=this.fastWindows=0
  this.stats=''
 }
 sample(seconds){
  if(!(seconds>0&&Number.isFinite(seconds)))return false
  this.frames++;this.elapsed+=seconds
  this.peak=max(this.peak,seconds)
  // One late frame (such as initial shader compilation) should not trigger
  // a resize. Use sustained load and recover much more slowly than we drop.
  this.cost+=min(seconds,this.software?.2:.05)
  if(this.elapsed<1)return false
  this.stats=Math.round(this.frames/this.elapsed)+' FPS   /   '+Math.round(this.peak*1000)+' MS MAX'
  const avg=this.cost/this.frames,was=this.scale
  this.fastWindows=avg<.0135?this.fastWindows+1:0
  if(avg>(this.software?.093:.0205)&&this.frames>=4){
   this.scale=max(this.software?.66:.64,this.scale*.84)
  }else if(this.fastWindows>=4){
   this.scale=min(1,this.scale*1.08);this.fastWindows=0
  }
  this.elapsed=this.frames=this.peak=this.cost=0
  return was!==this.scale
 }
}
function machine(ctx){
 const ext=ctx.getExtension('WEBGL_debug_renderer_info')
 return /SwiftShader|software|llvmpipe|softpipe/i.test(ext?ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL):'')
}
const zoneColors=[0x39e4ff,0xff653b,0xffd452]
function buildZone(){
 const base=new T.Group()
 for(const [geo,y,opacity] of [[new T.RingGeometry(3.66,3.8,64),.034,.96],[new T.CircleGeometry(3.71,64),.022,.15],[new T.CylinderGeometry(3.8,3.8,.37,64,1,true),.19,.24]]){
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({transparent:true,opacity,side:T.DoubleSide,depthWrite:false}))
  if(y<.1)mesh.rotation.x=-Math.PI*.5
  mesh.position.y=y;base.add(mesh)
 }
 return base
}
function flareMap(){
 const c=document.createElement('canvas')
 c.width=c.height=64
 const ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32)
 g.addColorStop(0,'#fffff0')
 g.addColorStop(.17,'#ffb747df')
 g.addColorStop(.42,'#ff612469')
 g.addColorStop(1,'#ff310000')
 ctx.fillStyle=g;ctx.fillRect(0,0,64,64)
 return new T.CanvasTexture(c)
}
// A short trail follows the first-person swing. Time it to the cut itself,
// leaving the view clear through the wind-up and recovery.
function swipe(ctx,w,h,age){
 const t=(age-.066)/.20
 if(t<=0||t>=1)return
 const size=min(w*.82,h*.83)
 ctx.save()
 ctx.translate(w*.5,h*.5);ctx.rotate(-.53);ctx.scale(size,size)
 const head=.62-1.42*t,tail=head+.58
 const fade=sin(Math.PI*t)
 const arc=ctx.createLinearGradient(head,0,tail,0)
 arc.addColorStop(0,'#cfffff00');arc.addColorStop(.15,'#edffff')
 arc.addColorStop(.45,'#60eeffac');arc.addColorStop(1,'#3ccfff00')
 ctx.fillStyle=arc
 const y=x=>.102-x*x*.48
 for(const span of [.032,.008]){
  ctx.globalAlpha=fade*(span>.01?.42:.97)
  ctx.beginPath();ctx.moveTo(head,y(head))
  const middle=(tail+head)*.5,high=y(middle)+.04
  ctx.quadraticCurveTo(middle,high-span,tail,y(tail))
  ctx.quadraticCurveTo(middle,high+span,head,y(head))
  ctx.fill()
 }
 ctx.restore()
}
export function display(canvas,hud,pref,mapId=pref.map??0){
 const fast=pref.fast
 const test=document.createElement('canvas').getContext('webgl2',{powerPreference:'high-performance'})
 const low=test&&machine(test)
 test?.getExtension('WEBGL_lose_context')?.loseContext()
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:!low&&!fast,powerPreference:'high-performance'})
 if(!gl)throw Error('WebGL 2 is unavailable. Try enabling hardware acceleration in your browser.')
 const software=machine(gl),lite=software||!!fast,timing=new FrameTiming(software)
 const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:false})
 renderer.autoClear=false
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(73,1,.04,320)
 let map,environment
 // Switch only the scenery. Keep the WebGL context, player models and HUD
 // alive even when several different maps are voted in consecutively.
 function loadMap(id){
  if(map?.id===id)return
  const next=new T.Scene()
  const layout=prep(buildMap(next,lite,id))
  if(environment){
   scene.remove(environment)
   const owned=new Set()
   environment.traverse(obj=>{
    if(obj.shadow)owned.add(obj.shadow)
    if(obj.geometry)owned.add(obj.geometry)
    if(obj.material){
     const m=obj.material
     owned.add(m)
     if(m.map)owned.add(m.map)
     for(const u of Object.values(m.uniforms||{}))if(u.value?.isTexture)owned.add(u.value)
    }
   })
   for(const resource of owned)resource.dispose()
   renderer.renderLists.dispose()
  }
  environment=next;map=layout
  scene.background=next.background;scene.fog=next.fog
  scene.add(next)
  renderer.shadowMap.needsUpdate=!lite
 }
 loadMap(mapId)
 renderer.shadowMap.enabled=!lite
 renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=!lite
 const context=hud.getContext('2d')
 const view=makeViewmodel(lite)
 const zone=buildZone();scene.add(zone)
 const ops=[null]
 const shadeGeo=new T.CircleGeometry(.65,16),shade=new T.MeshBasicMaterial({color:0x091426,transparent:true,opacity:.35,depthWrite:false})
 for(let i=1;i<10;i++){
  const op=makeOperative(i<5?0:1,i%5)
  const shadow=new T.Mesh(shadeGeo,shade);shadow.scale.y=.74;shadow.position.y=.018;shadow.rotation.x=-Math.PI/2
  op.root.add(shadow);op.shadow=shadow
  scene.add(op.root);ops.push(op)
 }
 const sparks=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),200)
 sparks.count=0;sparks.frustumCulled=false;scene.add(sparks)
 const o=new T.Object3D(),color=new T.Color(),particles=[]
 const lines=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({transparent:true,opacity:.77,depthWrite:false}),48)
 lines.count=0;lines.frustumCulled=false;scene.add(lines)
 const traces=[]
 const v=new T.Vector3(),w=new T.Vector3()
 let cut=.41,travelFov=0,slideRoll=0
 const chargeGeo=pulseGeometry(),paint=new T.MeshBasicMaterial({vertexColors:true})
 const glow=new T.SpriteMaterial({map:flareMap(),transparent:true,blending:T.AdditiveBlending,depthWrite:false})
 // A projectile may still be airborne when its owner respawns and throws again.
 const maxCharges=20
 const wave=new T.RingGeometry(.942,1,16),charges=[],blasts=[]
 function floorAt(p){
  let floor=0
  if(p.y>.015)for(const w of map.walls){
   if(w.h>floor&&w.h<=p.y+.015&&p.x>w.x0&&p.x<w.x1&&p.z>w.z0&&p.z<w.z1)floor=w.h
  }
  return floor
 }
 // Pool these meshes by simultaneous count, independent of projectile IDs.
 function makeCharge(){
  const body=new T.Mesh(chargeGeo,paint),spark=new T.Sprite(glow)
  const shadow=new T.Mesh(shadeGeo,shade)
  shadow.rotation.x=-Math.PI*.5
  scene.add(body,spark,shadow)
  return {body,spark,shadow}
 }
 function pulse(pt){
  let pool=blasts.find(b=>b.age>=.46)
  if(!pool){
   if(blasts.length>=maxCharges)pool=blasts.reduce((a,b)=>a.age>b.age?a:b)
   else{
    const spark=new T.Sprite(glow.clone())
    const ripple=new T.Mesh(wave,new T.MeshBasicMaterial({color:0xffcb69,transparent:true,depthWrite:false,side:T.DoubleSide}))
    ripple.rotation.x=-Math.PI*.5
    scene.add(spark,ripple)
    blasts.push(pool={spark,ripple})
   }
  }
  pool.age=0
  pool.spark.position.set(pt.x,pt.y+.36,pt.z)
  pool.ripple.position.set(pt.x,pt.y+.05,pt.z)
  for(let i=0;i<(lite?31:48);i++){
   const angle=i*2.4,speed=2+random()*11
   particles.push({x:pt.x,y:pt.y+.15,z:pt.z,dx:cos(angle)*speed,dy:1+random()*8,dz:sin(angle)*speed,
    r:.055+random()*.18,t:.22+random()*.45,tint:[0xff6023,0xffdb65,0xfff4cd,0x35455f][i%4]})
  }
 }
 function pulses(dt,list,eye){
  const n=min(list.length,maxCharges)
  for(let i=0;i<max(n,charges.length);i++){
   const {body,spark,shadow}=charges[i]??=makeCharge(),p=i<n?list[i]:null
   const d=p?hypot(p.x-eye.x,p.y-eye.y,p.z-eye.z):0
   body.visible=spark.visible=shadow.visible=d>.39
   if(!body.visible)continue
   const floor=floorAt(p),size=min(1,(d-.39)*1.3),t=max(0,p.t)
   // The pulse accelerates from one beat per second to five at detonation.
   const urgency=1-t/GRENADE_FUSE
   const flash=.5+.5*cos(2*Math.PI*t*(3+2*urgency))
   body.position.set(p.x,max(p.y,floor+.15),p.z)
   body.scale.setScalar(size)
   const spin=t*6*min(1,max(0,(p.y-floor-.15)*3))
   body.rotation.set(spin,-t*3,spin*.54)
   spark.position.copy(body.position)
   spark.scale.setScalar(size*(.65+flash*(.42+.7*urgency)))
   shadow.position.set(p.x,floor+.015,p.z)
   shadow.scale.setScalar(.36*size/(1+(p.y-floor)*.36))
  }
  for(const b of blasts){
   if(b.age>=.46)continue
   const t=min(1,b.age/.46),fade=1-t
   b.spark.visible=b.ripple.visible=true
   b.spark.scale.setScalar(4.4+5.6*(1-fade*fade))
   b.spark.material.opacity=fade**2.5
   b.ripple.scale.setScalar(.3+5.5*(1-fade*fade))
   b.ripple.material.opacity=.86*fade*fade
   b.age+=dt
   if(b.age>=.46)b.spark.visible=b.ripple.visible=false
  }
 }
 function spray(pt,n,tint,boom=false){
  if(pt.y<-.5||pt.y>20||Math.abs(pt.x)>30||Math.abs(pt.z)>33)return
  for(let i=0;i<n;i++)particles.push({x:pt.x,y:pt.y+(boom?random()*.95+.53:0),z:pt.z,dx:(random()-.5)*8,dy:random()*5+(boom?2:.1),dz:(random()-.5)*8,r:(boom?.12:.025)*(random()+.5),t:boom?.5+random()*.3:.12+random()*.15,tint:i%3===0?(boom?0x223449:0xfffedd):tint})
 }
 function effects(dt){
  let j=0
  for(let i=particles.length-1;i>=0;i--){
   const p=particles[i]
   if(p.t<=0||j>=200){particles.splice(i,1);continue}
   p.x+=p.dx*dt;p.y+=p.dy*dt;p.z+=p.dz*dt;p.dy-=dt*20
   if(p.y<.03){p.y=.03;p.dy=Math.abs(p.dy)*.4}
   o.position.set(p.x,p.y,p.z);o.scale.setScalar(min(1,p.t*6)*p.r)
   o.rotation.set(p.t*8,i,p.t*5)
   o.updateMatrix();sparks.setMatrixAt(j,o.matrix);sparks.setColorAt(j++,color.set(p.tint))
   p.t-=dt
  }
  sparks.count=j
  if(j){sparks.instanceMatrix.needsUpdate=true;sparks.instanceColor.needsUpdate=true}
  j=0
  for(let i=traces.length-1;i>=0;i--){
   const b=traces[i]
   if(b.t<=0||j>=48){traces.splice(i,1);continue}
   const l=b.from.distanceTo(b.to)
   o.position.lerpVectors(b.from,b.to,.54+(1-b.t/.085)*.22)
   o.lookAt(b.to)
   const thick=.026*(.5+b.t/.085)
   o.scale.set(thick,thick,min(l*.47,12))
   o.updateMatrix();lines.setMatrixAt(j,o.matrix);lines.setColorAt(j++,color.set(b.tint))
   b.t-=dt
  }
  lines.count=j
  if(j){lines.instanceMatrix.needsUpdate=true;lines.instanceColor.needsUpdate=true}
 }
 function fx(event,a,b,c){
  if(event==='spawn')travelFov=slideRoll=0
  if(event==='flash')ops[a.id].hit()
  if(event==='swap'){cut=.41;view.select(a)}
  if(event==='slash'){cut=0;view.fire()}
  if(event==='botSlash')ops[a.id].slash()
  if(event==='prime'){cut=.41;view.prime()}
  if(event==='toss')view.toss()
  if(event==='blast')pulse(a)
  if(event==='fire'){view.fire();spray(b,c?8:4,c?0xff6532:0xffc167)}
  if(event==='eliminate')spray(a,25,a.team?0xff621c:0x4becff,true)
  if(event==='botFire'){
   ops[a.id].fire()
   const from=new T.Vector3(a.x-sin(a.yaw)*1.12,a.y+1.34*(1-(a.duck||0)*.24),a.z-cos(a.yaw)*1.12)
   const off=c?.3:2.9
   const to=new T.Vector3(b.x+(random()-.5)*off,1.22+b.y+(random()-.5)*off*.64,b.z+(random()-.5)*off)
   traces.push({from,to,t:.085,tint:a.team?0xff9637:0x6bf4ff})
  }
 }
 let sw=0,sh=0,dpr=1
 const pixelLimit=software?(fast?345000:475000):(fast?1120000:2600000)
 function resizeWorld(){
  const ratio=min(dpr,Math.sqrt(pixelLimit/sw/sh))*timing.scale
  const width=max(1,Math.round(sw*ratio)),height=max(1,Math.round(sh*ratio))
  if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false)
 }
 function resize(){
  sw=max(1,innerWidth);sh=max(1,innerHeight);dpr=min(2,devicePixelRatio||1)
  const pix=fast?min(dpr,Math.sqrt(2200000/sw/sh)):dpr
  const width=max(1,Math.round(sw*pix)),height=max(1,Math.round(sh*pix))
  if(hud.width!==width)hud.width=width
  if(hud.height!==height)hud.height=height
  context.setTransform(width/sw,0,0,height/sh,0,0)
  resizeWorld()
  camera.aspect=sw/sh;camera.updateProjectionMatrix()
 }
 function adapt(seconds){
  if(timing.sample(seconds))resizeWorld()
 }
 function draw(game,dt,inp){
  if(sw!==innerWidth||sh!==innerHeight||dpr!==min(2,devicePixelRatio||1))resize()
  const a=game.me,eye=game.eye
  if(game.mode){
   zone.visible=true;zone.position.set(game.zone.x,0,game.zone.z)
   zone.children.forEach(t=>t.material.color.set(zoneColors[game.holding]||0xfcfff7))
  }else zone.visible=false
  for(const b of game.actors.slice(1)){
   const op=ops[b.id]
   op.root.visible=b.hp>0
   if(!op.root.visible)continue
   if(software&&!clearView(map.walls,eye,b,2.18)){
    // Reject fully covered models conservatively on CPU-based renderers.
    let occluded=true
    for(const dx of [-.73,.73])for(const dz of [-.73,.73]){
     if(clearView(map.walls,eye,{x:b.x+dx,y:b.y,z:b.z+dz},2.18))occluded=false
    }
    if(occluded){op.root.visible=false;continue}
   }
   op.root.position.set(b.x,b.y,b.z);op.root.rotation.y=b.yaw
   op.root.scale.y=1-(b.duck||0)*.24;op.update(dt,b.speed,b.aimPitch,b)
   // The contact shadow belongs on the deck or the crate below the actor.
   const gap=max(0,b.y-floorAt(b)),size=1/(1+gap*.2)
   op.shadow.position.y=(.018-gap)/op.root.scale.y
   op.shadow.scale.set(size,.74*size,1)
  }
  pulses(dt,game.projectiles,eye)
  effects(dt)
  const d=game.time-a.damageAt
  const shake=max(0,1-d*4.5)*(pref.shake?.024:0)
  camera.position.set(a.x,a.hp?eye.y:max(.48,eye.y-(RESPAWN-a.respawn)*2),a.z)
  const zoom=1-game.aim*(1-game.kit.zoom)
  // Blend from the sprint into a slide, and keep the extra field of view
  // across takeoff while the grounded tilt eases back to level.
  const sliding=a.grounded&&game.slide>0
  const cap=sliding||game.slideAir?7.5:game.sprint?4:0
  const settle=1-Math.exp(-dt*12),motion=pref.shake&&a.hp?(1-game.aim)**2:0
  travelFov+=(min(cap,a.speed*.5)-travelFov)*settle
  slideRoll+=((sliding?min(.013,a.speed*.001):0)-slideRoll)*settle
  camera.fov=(pref.fov+travelFov*motion)*zoom
  if(sw<sh)camera.fov=min(104,camera.fov*1.28)
  camera.updateProjectionMatrix()
  camera.rotation.set(game.pitch+game.kick+shake*sin(d*50),a.yaw,shake*cos(d*60)+(a.hp?slideRoll*motion:.14),'YXZ')
  renderer.clear()
  renderer.render(scene,camera)
  if(a.hp){
   renderer.clearDepth()
   view.render(renderer,{
    dt,time:game.time,speed:sliding?0:a.speed,sprint:game.sprint,aim:game.aim,reload:game.reloadProgress,
    fuse:game.fuse,
    swayX:game.swayX,swayY:game.swayY,grounded:a.grounded,ammo:game.ammo[game.slot],
    motion:a.motion,motionLeft:a.motionLeft,shake:pref.shake,
    lateralSpeed:a.vx*cos(a.yaw)-a.vz*sin(a.yaw)
   })
  }
  function project(p,height=0){
   v.set(p.x,p.y+height,p.z)
   w.copy(v).project(camera)
   return {x:(.5+w.x*.5)*sw,y:(.5-w.y*.5)*sh,visible:w.z>0&&w.z<1&&Math.abs(w.x)<1&&Math.abs(w.y)<1}
  }
  drawHUD(context,sw,sh,game,project,inp,pref.stats?(timing.stats||'… FPS'):'')
  if(cut<.41){
   if(a.hp&&!inp.tab)swipe(context,sw,sh,cut)
   cut+=dt
  }
 }
 return {get map(){return map},loadMap,draw,fx,adapt,resize,software,fast,resetTiming(){timing.reset()},
  dispose(){renderer.dispose();renderer.forceContextLoss()},
  reset(slot){
   particles.length=0;traces.length=0;cut=.41;travelFov=slideRoll=0
   for(const b of blasts){b.age=.46;b.ripple.visible=b.spark.visible=false}
   view.select(slot);resize()
  }}
}
