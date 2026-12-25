import {dist,clearView,clamp,modes,healDelay,kits,KNIFE,RESPAWN,GRENADE_FUSE,grenadeDamage} from './sim.js'
const {min,max,cos,sin,abs,round,ceil}=Math
const black='rgba(8,19,30,.82)',orange='#ff7234',ice='#4bdaff',light='#e4edf4',colors=[ice,orange,'#ffce60']
const defaultKeys={forward:'W',left:'A',back:'S',right:'D',sprint:'Shift',crouch:'C',jump:'Space',pause:'Esc',primary:'1',secondary:'2',knife:'3',grenade:'G',reload:'R'}
// Use compact legends only in the equipment strip. Movement cues have room
// for the same key names displayed by the controls menu.
function compactKey(key){
 if(key.startsWith('Mouse '))return 'M'+key.slice(6)
 if(key.startsWith('Wheel '))return 'WH'+key.slice(6)
 return key
}
export const clock=t=>Math.floor(ceil(t)/60)+':'+String(ceil(t)%60).padStart(2,'0')
export function drawHUD(c,W,H,g,project,inp,stats=''){
 const u=max(.68,min(H/770,W/1270)),w=W/u,h=H/u,x=w/2,y=h/2
 const a=g.me,t=g.time,narrow=w<850,age=t-a.damageAt
 const label=action=>inp.labels?.[action]||defaultKeys[action]
 c.clearRect(0,0,W,H)
 c.save();c.scale(u,u)
 function rect(x,y,b,d,color){c.fillStyle=color;c.fillRect(x,y,b,d)}
 function text(message,x,y,size,color='#fff',align='center',weight=700,face='BC',width){
  c.font=weight+' '+size+'px '+face;c.textAlign=align;c.textBaseline='middle'
  c.fillStyle=color
  if(width)c.fillText(message,x,y,width)
  else c.fillText(message,x,y)
 }
 function poly(color,...p){
  c.fillStyle=color;c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1])
  c.closePath();c.fill()
 }
 function circle(x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
 function shadow(on){c.shadowColor=on?'#040810d9':'transparent';c.shadowBlur=on?4:0;c.shadowOffsetY=on?1:0}
 function hudBar(x,y,l,h,col,ratio){
  rect(x,y,l,h,'#61707a8c');rect(x,y,l*ratio,h,col)
  for(let i=1;i<10;i++)rect(x+l*i/10,y,1.8,h,'#0c1827cf')
 }
 function grenadeIcon(x,y,tint,size=1){
  c.save();c.translate(x,y);c.rotate(-.29);c.scale(size,size)
  poly(tint,-5,-6,5,-6,9,-2,9,6,5,10,-5,10,-9,6,-9,-2)
  rect(-5,-11,10,4,tint);rect(-9,0,18,2,'#0b1725');rect(-1,-6,2,16,'#0b1725')
  c.restore()
 }
 // Damage vignette and direction cue.
 if(a.hp&&(age<.8||a.hp<32)){
  const gradient=c.createRadialGradient(x,y,min(x,y)*.4,x,y,Math.hypot(x,y))
  gradient.addColorStop(0,'#e7241200');gradient.addColorStop(1,'rgba(239,25,11,'+min(.9,max(0,.84-age*1.35)+(a.hp<32?.33:0))+')')
  rect(0,0,w,h,gradient)
  if(g.threat&&g.threat!==a&&age<1.3){
   c.save();c.translate(x,y);c.rotate(a.yaw+Math.atan2(g.threat.x-a.x,a.z-g.threat.z));c.globalAlpha=min(1,(1.3-age)*2)
   poly('#ff4732',-30,-86,0,-103,30,-86,0,-94)
   c.restore()
  }
 }
 let offscreenZone=false
 if(g.mode){
  const pt=project(g.zone,2.4),color=colors[g.holding]||'#fff'
  const px=clamp(pt.x/u,38,w-38),py=clamp(pt.y/u,128,h-116)
  if(pt.visible){
   c.save();c.translate(px,py);c.rotate(Math.PI/4);rect(-12,-12,24,24,color);rect(-10,-10,20,20,black);c.restore()
   text('H',px,py,16,color)
   shadow(true);text(ceil(dist(a,g.zone))+' m',px,py+27,15);shadow(false)
  }else if(a.hp&&dist(a,g.zone)>3.8)offscreenZone=true
 }
 for(const b of g.actors){
  if(!b.hp||b===a)continue
  const screen=project(b,2.29)
  if(!screen.visible||!clearView(g.map.walls,g.eye,b,1.84))continue
  const X=screen.x/u,Y=screen.y/u
  if(b.team){
   shadow(true);poly(orange,X-5,Y-4,X+5,Y-4,X,Y+2);shadow(false)
   if(b.hp<100&&t-b.damageAt<1.55){rect(X-19,Y-12,38,4,black);rect(X-19,Y-12,.38*b.hp,4,orange)}
   else if(b.protect>0)text('◆',X,Y-15,12)
  }else{
   shadow(true);poly(ice,X-6,Y-6,X,Y-2,X+6,Y-6,X+6,Y-2,X,Y+2,X-6,Y-2)
   if(dist(b,a)<23)text(b.name,X,Y-18,14,'white','center',700,'Barlow')
   shadow(false)
  }
 }
 // Score strip
 c.save();c.translate(x,20);if(narrow)c.scale(.77,.77)
 poly(black,-161,0,161,0,151,47,-151,47)
 for(const i of [0,1]){
  const dir=i?1:-1
  c.save();c.scale(dir,1)
  poly(i?'#b94320cd':'#087baccd',51,0,161,0,151,47,51,47)
  rect(51,43,100,4,'#0e1a2a94');rect(51,43,100*g.score[i]/g.goal,4,colors[i])
  for(let j=0;j<3;j++){const pos=111+j*10;poly('#ffffffb0',pos,30,pos+7,15,pos+13,15,pos+6,30)}
  c.restore()
  text(g.score[i],dir*79,22,32,'#fff','center',800)
 }
 text(clock(g.left),0,22,27,g.left>30?'#fff':orange)
 const title=modes[g.mode].toUpperCase()+'   /   '+g.goal
 const L=g.mode?144:191
 poly('#0c1825cd',-L/2-5,47,L/2+5,47,L/2,72,-L/2,72)
 text(title,0,59,15,light)
 if(g.mode){
  const status=['HOLDING','ENEMY ZONE','CONTESTED'][g.holding]||'CAPTURE'
  const color=colors[g.holding]||'white'
  shadow(true);text(status+'   '+clock(g.zoneTime),0,88,18,color)
  // Keep the new objective easy to locate after a rotation, even when
  // it's behind the player. The arrow is relative to the camera heading.
  if(offscreenZone){
   const bearing=a.yaw+Math.atan2(g.zone.x-a.x,a.z-g.zone.z)
   const side=sin(bearing)<0?-1:1
   c.save();c.translate(side*78,89);c.rotate(bearing)
   poly(color,0,-9,6,6,0,3,-6,6)
   c.restore()
   text(ceil(dist(a,g.zone))+' m',side*110,88,16)
  }
  shadow(false)
 }
 c.restore()
 // Fit each arena without stretching the shorter axis. Keep the player
 // arrow and pips legible at the same size even on large maps.
 const mapName=(g.map.name||'Pier 7').toUpperCase(),bounds=g.map.bounds
 const l=narrow?14:24,top=narrow?20:22,m=narrow?min(116,max(70,x-l-133)):164
 const span=max(bounds.x,bounds.z)*2,scale=(m-12)/span,unit=m/(65*scale)
 c.save();c.translate(l+m*.5,top+m*.5)
 rect(-m/2-1,-m/2-1,m+2,m+2,'#d7e9fd88')
 rect(-m/2,-m/2,m,m,'#081622f0')
 c.beginPath();c.rect(-m/2,-m/2,m,m);c.clip()
 c.scale(scale,scale)
 rect(-bounds.x,-bounds.z,bounds.x*2,bounds.z*2,'#1c3143')
 for(let i=-Math.floor(span/20)*10;i<=span/2;i+=10){
  if(abs(i)<bounds.z)rect(-bounds.x,i,bounds.x*2,.28*unit,'#ffffff14')
  if(abs(i)<bounds.x)rect(i,-bounds.z,.28*unit,bounds.z*2,'#ffffff14')
 }
 for(const q of g.map.walls)rect(q.x0,q.z0,q.w,q.d,q.h>1.3?'#8b9caf':'#556474')
 if(g.mode){
  const color=colors[g.holding]||'#fff'
  circle(g.zone.x,g.zone.z,4.6*unit,color);circle(g.zone.x,g.zone.z,3.55*unit,'#1c2a38')
  text('H',g.zone.x,g.zone.z,5.6*unit,color)
 }
 for(const b of g.actors){
  if(!b.hp||b===a||b.team&&t-b.flashAt>1.05)continue
  circle(b.x,b.z,1.95*unit,'#0c141e');circle(b.x,b.z,1.55*unit,colors[b.team])
 }
 c.translate(a.x,a.z);c.rotate(-a.yaw);c.scale(unit,unit)
 c.beginPath();c.moveTo(0,0);c.arc(0,0,11,-2.36,-.78);c.fillStyle='#fff3';c.fill()
 poly('#ffffff',0,-3.5,2.75,2.25,0,1.24,-2.75,2.25)
 c.restore()
 if(stats||!narrow){
  rect(l,top+m+5,m,26,'#0a1a2bd4');text(stats||mapName,l+m/2,top+m+18,narrow?12:15,stats?ice:'#fff','center',700,'BC',m-8)
 }
 // Elimination feed
 if(!narrow)g.killfeed.forEach(({a:by,b,t:when,critical,backstab},i)=>{
  if(t-when>4)return
  const r=w-22,Y=24+i*30
  c.globalAlpha=min(1,(4-t+when)*2);rect(r-194,Y,194,26,black)
  text(by.name,r-115,Y+12,14,colors[by.team],'right',700,'Barlow',73)
  if(by===b)grenadeIcon(r-97,Y+13,orange,.81)
  else if(backstab){
   c.save();c.translate(r-97,Y+13);c.rotate(Math.PI/4)
   poly('#fff',-2,-10,2,-5,2,2,-2,2)
   rect(-4,2,8,2,light);rect(-1.5,4,3,6,light);c.restore()
  }else text(critical?'✦':'››',r-97,Y+11,19)
  text(by===b?'SELF':b.name,r-79,Y+12,14,colors[b.team],'left',700,'Barlow',73)
  c.globalAlpha=1
 })
 if(a.hp){
  const melee=g.slot===KNIFE,low=!melee&&g.ammo[g.slot]<=g.kit.size*.22
  // Crosshair remains at the ray center, including during aim transitions.
  c.save();c.translate(x,y)
  const open=6+a.speed*.53+g.kick*260
  if(g.aim<.94&&!g.load){
   c.globalAlpha=(1-g.aim)
   for(let i=0;i<4;i++){
    rect(-1.75,open-1,3.5,9,'#06101b90');rect(-.98,open,1.96,7,'#fff')
    c.rotate(Math.PI/2)
   }
   c.globalAlpha=1
  }
  circle(0,0,3.2,'#0008');circle(0,0,1.9,g.aim>.75?'#ff6439':'#fff')
  if(t-g.hitAt<.19){
   c.rotate(Math.PI/4)
   for(let i=0;i<4;i++){
    const col=t-g.killAt<.19?'#ff592c':g.head?'#ffce72':'white'
    rect(-2,-19,4,12,'#0005');rect(-1.35,-18,2.7,10,col);c.rotate(Math.PI/2)
   }
  }
  c.restore()
  const cooking=g.fuse>0,fuseColor=g.fuse<=1?'#ff5142':g.fuse<=2?orange:'#ffce60'
  if(cooking){
   // Each notch is one second. Keep the centre clear for aiming a throw.
   const step=2*Math.PI/GRENADE_FUSE,start=-Math.PI/2
   c.save();c.translate(x,y)
   c.lineWidth=7;c.strokeStyle=black
   c.beginPath();c.arc(0,0,31,0,2*Math.PI);c.stroke()
   c.lineWidth=4;c.strokeStyle=fuseColor
   for(let i=0;i<g.fuse;i++){
    const angle=start+step*i
    c.beginPath();c.arc(0,0,31,angle,angle+min(step-.065,step*(g.fuse-i)));c.stroke()
   }
   poly(black,-107,43,112,43,107,74,-112,74)
   grenadeIcon(-91,58,fuseColor,.86)
   text((ceil(g.fuse*10)/10).toFixed(1)+'s',-56,58,22,fuseColor,'center',800)
   rect(-28,49,1,19,'#d7e9fd5c')
   text('RELEASE TO THROW',39,58,16,light,'center',700,'BC',120)
   c.restore()
  }else if(!melee&&g.load>0){
   shadow(true);text('RELOADING',x,y+51,16)
   shadow(false);rect(x-43,y+66,86,3,black);rect(x-43,y+66,86*g.reloadProgress,3,orange)
  }else if(low){
   shadow(true);text('[ '+label('reload').toUpperCase()+' ]  RELOAD',x,y+56,17,'#ffe7c0','center',700,'BC',212);shadow(false)
  }
  const prompt=!cooking&&!g.load&&g.aim<.6&&!inp.fire&&!low
  const sliding=g.slide>0,canVault=(prompt||sliding)&&g.vaultPlan(inp)
  if(prompt&&(canVault||g.bounceNormal())){
   const key=label('jump').toUpperCase()
   const Y=y+min(57,h*.11),keyWidth=clamp(key.length*9,34,90),half=(canVault?42:69)+keyWidth/2
   c.save();c.translate(x,Y)
   poly(black,-half,-15,half+4,-15,half,15,-half-4,15)
   text(key,-half+12,0,16,ice,'left',700,'BC',keyWidth)
   text(canVault?'VAULT':'WALL BOUNCE',half-10,0,16,'white','right')
   c.restore()
  }
  // Point to the most urgent exposed grenade, including our own rebounds.
  // Ownership has already been remapped to the local actor indices.
  let danger=null
  for(const p of g.projectiles){
   const owner=g.actors[p.owner]
   if(owner!==a&&owner.team===a.team)continue
   // No warning flash on a safe outbound throw. A close rebound or a
   // last-moment release is still dangerous to the thrower.
   if(owner===a&&p.t>.5&&Math.hypot(p.vx,p.vz)>10&&(p.x-a.x)*p.vx+(p.z-a.z)*p.vz>=0)continue
   if((!danger||p.t<danger.t)&&grenadeDamage(g.map.walls,p,a)>0)danger=p
  }
  let alertY=y+h*.176
  if(danger){
   const bearing=a.yaw+Math.atan2(danger.x-a.x,a.z-danger.z)
   const radius=cooking?155:127
   const dx=sin(bearing)*radius,dy=-cos(bearing)*radius
   const color=danger.t<=1?'#ff4436':orange
   c.save();c.translate(x+dx,y+dy)
   c.save();c.rotate(bearing)
   poly(black,-13,-18,0,-34,13,-18)
   poly(color,-9,-20,0,-31,9,-20)
   c.restore()
   circle(0,0,19,black);circle(0,0,16,color)
   grenadeIcon(0,0,'#fff')
   c.restore()
   if(dy>0)alertY=max(alertY,y+dy+46)
  }
  let index=0
  g.alerts.forEach(alert=>{
   const age=t-alert.t
   if(age>1.9)return
   const cy=alertY+index++*29
   c.globalAlpha=min(1,(1.9-age)*3.2);rect(x-112,cy-13,224,26,black)
   text(alert.caption,x-96,cy,16,'white','left',700,'BC',130);text('+'+alert.xp+' XP',x+96,cy,16,'#ff993c','right')
   c.globalAlpha=1
  })
  // Health, streak and current kit
  const bottom=h-(narrow?17:24)
  c.save();c.translate(l,bottom)
  if(narrow)c.scale(.78,.78)
  poly(black,0,0,207,0,220,-67,0,-67)
  const recovering=a.hp<100&&age>=healDelay
  const healthColor=recovering?'#69f4b0':a.hp>30?ice:'#ff594e'
  if(a.hp<100){
   poly(black,0,-70,119,-70,124,-94,0,-94)
   rect(0,-94,3,24,recovering?healthColor:orange)
   text(recovering?'HEALING':'HEAL IN '+ceil(healDelay-age)+'s',12,-82,16,recovering?healthColor:light,'left')
  }
  rect(22,-51,9,26,healthColor);rect(13.5,-42.5,26,9,healthColor)
  text(ceil(a.hp),51,-38,37,'white','left',800)
  text('HP',108,-34,17,light,'left')
  if(a.streak>1)text('×'+a.streak,192,-37,24,'#ff9142','right')
  hudBar(14,-16,180,6,healthColor,a.hp/100)
  c.restore()
  // The tabs always correspond to the same three controls, even when
  // the primary and secondary change between lives.
  const bar=narrow?244:312
  const fit=min(1,(w-2*l-(narrow?182:233))/bar)
  const row=narrow?40:48,tab=narrow?26:31
  c.save();c.translate(w-l-fit*bar,bottom);c.scale(fit,fit)
  function badge(action,left,y,selected){
   const key=compactKey(label(action)),size=clamp(7+key.length*7,18,narrow?30:42)
   rect(left,y-9,size,18,selected?orange:'#35495b')
   text(key,left+size/2,y-1,15,selected?'#111b27':light,'center',800,'BC',size-4)
   return size
  }
  function item(id,key,start,end){
   const active=id===g.slot,base=-row-2,Y=base-tab/2
   poly(active?'#702f14ee':black,start,base,end,base,end+5,base-tab,start+5,base-tab)
   if(active)rect(start+5,base-tab,end-start,2.5,orange)
   const pad=badge(key,start+8,Y,active)+4
   text(kits[id].name,(start+end+pad)/2+2,Y,narrow?17:19,active?'#fff':'#c3d2e0','center',active?800:700,'BC',end-start-pad-9)
  }
  item(g.primary,'primary',9,bar*.38)
  item(g.secondary,'secondary',bar*.38+2,bar*.71)
  item(KNIFE,'knife',bar*.71+2,bar-5)
  poly(black,0,0,bar,0,bar,-row,8,-row)
  const mid=-row/2,iconX=32+badge('grenade',14,mid,cooking),split=iconX+47
  grenadeIcon(iconX,mid,cooking?fuseColor:g.grenades?ice:'#8393a2')
  text(cooking?'!':g.grenades,iconX+24,mid-1,28,cooking?fuseColor:g.grenades?'#fff':'#94a4b4','center',800)
  rect(split,mid-13,1,26,'#dfefff44')
  if(cooking){
   hudBar(split+14,mid-4,bar-split-28,8,fuseColor,g.fuse/GRENADE_FUSE)
  }else if(melee){
   for(let i=0;i<3;i++){
    const X=split+15+i*9
    poly(ice,X,mid-8,X+4,mid-8,X+10,mid,X+4,mid+8,X,mid+8,X+6,mid)
   }
   text('+20% SPEED',bar-12,mid-1,narrow?20:24,ice,'right',800,'BC',bar-split-62)
  }else{
   const ammo=g.ammo[g.slot],size=g.kit.size
   hudBar(split+14,mid-3,bar-split-112,6,low?orange:'#fff',ammo/size)
   text(ammo,bar-48,mid-2,narrow?31:37,low?orange:'#fff','right',800)
   text('/ '+size,bar-11,mid+1,19,'#b7c8d3','right')
  }
  c.restore()
  // On narrow windows, shift the speed readout above the equipment strip.
  const movingFast=sliding||g.slideAir
  if(movingFast&&!inp.tab){
   const left=l+(narrow?172:220),right=w-l-fit*bar,between=right-left>=246
   const color=sliding?orange:ice
   c.save();c.translate(between?clamp(x,left+123,right-123):x,bottom-(between?24:92))
   poly(black,-110,-17,118,-17,110,17,-118,17)
   for(let i=0;i<3;i++){
    const X=-103+8*i
    poly(color,X,-6,X+4,-6,X+9,0,X+4,6,X,6,X+5,0)
   }
   text(a.speed.toFixed(1),-33,-1,22,'white','right',800,'BC',40)
   text('m/s',-29,0,15,light,'left')
   rect(-2,-9,1,18,'#d7e9fd5c')
   if(!sliding||canVault)text(sliding?'SLIDING':'SLIDE JUMP',53,0,17,color,'center',800)
   else{
    rect(8,-10,52,20,color)
    text(label('jump').toUpperCase(),34,-1,15,'#101c28','center',800,'BC',46)
    text('JUMP',84,0,16)
   }
   c.restore()
  }
  if(w>=1010){
   let line=''
   if(a.protect>0&&t>3)line='SPAWN PROTECTION'
   else if(!movingFast&&t<6){
    const move=[label('forward'),label('left'),label('back'),label('right')]
    line=g.sprint?label('crouch')+'   SLIDE      •      '+label('jump')+'   JUMP':
     move.join(move.some(k=>k.length>1)?' ':'')+'   MOVE      •      '+label('sprint')+'   SPRINT      •      '+label('pause')+'   PAUSE'
   }
   if(line){
    shadow(true);text(line.toUpperCase(),x,movingFast?bottom-58:h-38,16,'white','center',700,'BC',w-2*(l+bar+9));shadow(false)
   }
  }
 }else{
  rect(0,0,w,h,'#03091668')
  // Keep the bottom of the card above the clickable Loadout button in
  // CSS pixels, independent of resolution, HUD scale and aspect ratio.
  const fit=min(1,(W-28)/382,H/284)/u
  c.save();c.translate(x,y);c.scale(fit,fit)
  rect(-191,-72,382,136,'#08131eef')
  text('ELIMINATED BY',0,-50,17,'#b8cddb')
  text(g.killer.toUpperCase(),0,-13,43,orange,'center',800,'BC',346)
  const remaining=ceil(a.respawn)
  text(remaining>0?'RESPAWN IN '+remaining+'s':'READY TO RESPAWN',0,33,20)
  rect(-191,60,382,4,'#314355')
  rect(-191,60,382*clamp(1-a.respawn/RESPAWN,0,1),4,orange)
  c.restore()
 }
 if(inp.tab){
  c.save();c.translate(x,y)
  const r=min(1,w/650,h/615)
  c.scale(r,r)
  rect(-300,-280,600,560,'#0b1725f5')
  text(mapName+'   /   '+modes[g.mode].toUpperCase(),-273,-246,25,'white','left',700,'BC',545)
  for(let team=0;team<2;team++){
   const Y=-205+team*235
   rect(-277,Y,554,32,team?'#9b3b2088':'#05658599')
   text((team^g.team)?'BRAVO':'ALPHA',-258,Y+16,20,colors[team],'left')
   for(const [i,label] of ['ELIMS','DEATHS',g.mode?'HOLD':'ASSISTS'].entries())text(label,30+i*94,Y+16,16,light,'center')
   g.actors.filter(b=>b.team===team&&!b.vacant).sort((a,b)=>b.kills-a.kills).forEach((b,j)=>{
    const y=Y+51+36*j
    if(b===a)rect(-277,y-16,554,33,'#ffffff19')
    text(b.name+(b===a&&g.online?'  (YOU)':''),-258,y,18,b.hp?'white':'#95a4b8','left',700,'Barlow')
    for(const [i,value] of [b.kills,b.deaths,g.mode?b.points:b.assists].entries())text(value,30+i*94,y,19)
   })
  }
  c.restore()
 }
 c.restore()
}
