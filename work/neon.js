import {world} from './world.js'

// Neon District. The East Loop crosses a pedestrian market and a bus terminal.
// The two halves share walkable footprints, with different storefronts and signs.
export function buildNeon(scene,low=false){
 const {box,wall,solid,beam,cyl,label,glow,far,finish}=world(scene,low,{
  x:42,z:46,ground:0xe9eaff,surface,sky:0x2a267b,horizon:0xff9aba,fog:0x9080c0,
  light:[-46,62,-29],sun:0xffccbc,night:true
 })
 const pi=Math.PI,sides=[1,-1],cyan=0x47f7ff,ice=0xbeffff,pink=0xff4c94,
  peach=0xff9c69,gold=0xffdd85,white=0xfffce5,lime=0xb4ff87,
  steel=0x516381,ink=0x162442,dark=0x0e1731,blue=0x1e3963,
  purple=0xb576ff,red=0xe64569,orange=0xff803f
 let seed=9106
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const lit=(...args)=>{glow(true);box(...args);glow(false)}
 const sign=label
 // The pavement, reflected signage and crossing paint are baked into the
 // shared ground texture. Avoid coplanar faces or extra per-frame lights.
 function surface(ctx){
  function rect(x,z,w,d,color){
   ctx.fillStyle=color
   ctx.fillRect(x-w*.5,z-d*.5,w,d)
  }
  function stripe(x,z,num,step,w,d,horizontal,shade){
   for(let j=0;j<num;j++){
    const u=(j-(num-1)*.5)*step
    rect(x+(horizontal?u:0),z+(horizontal?0:u),w,d,shade)
   }
  }
  function pool(x,z,radius,shade){
   const f=ctx.createRadialGradient(x,z,0,x,z,radius)
   f.addColorStop(0,shade+'8a');f.addColorStop(.52,shade+'47');f.addColorStop(1,shade+'00')
   rect(x,z,2*radius,2*radius,f)
  }
  // Preserve the concrete grain under the charcoal paving blocks.
  const cream='#bdcadd',gold='#ffd77b'
  ctx.globalCompositeOperation='multiply'
  rect(0,0,88,96,'#637196')
  stripe(0,0,46,2,86,.065,false,'#adb5c2')
  stripe(0,0,41,2,.065,94,true,'#adb5c2')
  rect(0,0,14.9,96,'#9b9fb5')
  rect(0,0,86,7,'#959db5')
  ctx.globalCompositeOperation='source-over'
  for(const s of sides){
   rect(s*7.7,0,.24,92,cream)
   rect(s*24.6,0,3.8,92,'#414f74ad')
   rect(s*6.66,20,.14,26,cream)
   rect(s*6.66,-20,.14,26,cream)
   stripe(.13*s,0,21,4,.13,2.1,false,gold)
   stripe(0,5*s,12,1.14,.6,1.85,true,cream)
   stripe(0,35*s,12,1.14,.6,1.85,true,cream)
   rect(0,3.31*s,84,.15,cream)
   stripe(31*s,0,6,1,2.18,.54,false,cream)
   stripe(8*s,0,6,1,2.18,.54,false,cream)
   for(const z of [-38,-19,0,19,38]){
    rect(s*7.17,z,.62,2,'#242f4a')
    stripe(s*7.17,z,9,.21,.6,.078,false,'#73849e')
   }
   for(const k of sides){
    const x=3.63*k,z=19*s
    rect(x,z,.49,2.65,cream)
    for(const dir of sides){
     ctx.save();ctx.translate(x,z-1.42*k);ctx.rotate(.72*dir)
     rect(dir*.52*k,0,1.34,.5,cream);ctx.restore()
    }
   }
   // Station signs cast pools and broken streaks of color on the wet road.
   const tone=s===1?'#22dff5':'#ff348e'
   pool(0,s*36,12,tone)
   pool(3*s,s*12,7,tone)
   pool(-9*s,12*s,7,s===1?'#ef3994':'#ff915d')
   pool(10*s,20*s,6,s===1?'#ff8b57':'#26eeff')
   pool(26*s,12*s,8,'#fc5491')
   pool(-25*s,13*s,6,'#ed9357')
   for(const k of sides)for(const i of [9,24,39])pool(i*s,k*1.6,4.8,'#23d1eb')
   for(let i=0;i<80;i++){
    const x=(rand()-.5)*8,z=s*(33+rand()*8)
    rect(x,z,.16+rand()*1.7,.06+rand()*.082,tone+'42')
   }
  }
  pool(0,0,7,'#cb6dff')
 }
 // The city beyond the walkable streets. Narrow light strips and caps keep
 // its silhouette legible without spending geometry on individual windows.
 far(true)
 for(let i=0;i<36;i++){
  const t=i*pi/18+.018*rand(),x=Math.sin(t)*(65+rand()*17),z=Math.cos(t)*(72+rand()*16)
  const w=9+rand()*9,d=8+rand()*7,h=18+rand()*44
  const shade=[0x21395e,0x423764,0x38376c,0x233555,0x574577][i%5]
  box(x,h/2,z,w,h,d,shade)
  const light=[0x5ca7ed,0xcf74ad,0x7d8bd4,0xe78694][i%4]
  if(i%3)box(x,h+1.9,z,w*.73,3.8,d*.73,shade)
  if(i%3===0){
   box(x,h+3.8,z,.29,7.6,.29,dark)
   lit(x,h+7.61,z,.43,.45,.43,pink)
  }
  lit(x,h-1,z,w+.1,.44,d+.1,light)
  if(i%2)lit(x-w*.37,h*.67,z,.45,h*.6,d+.15,light)
  for(let j=0;j<(low?2:6);j++){
   const y=h-5-j*2.7
   if(y>11)box(x,y,z,w+.05,.78,d+.05,j%3?blue:0x4568a0)
  }
 }
 // Landmark tower with a ring and a lit mast at the end of the main avenue.
 for(const s of sides){
  const c=s===1?cyan:pink,x=3*s,z=-65*s
  cyl(x,19,z,1.75,4.4,38,8,0x674691)
  cyl(x,33,z,6,3,3.3,12,ink)
  glow(true)
  for(const y of [34.8,37])cyl(x,y,z,6.1,6.1,.33,12,c)
  cyl(x,46,z,.19,.52,16,6,c)
  cyl(x,55,z,.42,.42,.83,6,gold)
  glow(false)
  cyl(x,36,z,5.8,6,2.2,12,0x395384)
  cyl(x,38.2,z,2.8,5.8,2,12,ink)
 }
 // Street-level facades also form the four boundaries of the district.
 for(const s of sides){
  for(let i=-4;i<=4;i++){
   const z=i*10.4,x=s*46.5,h=9+(i*19+50)%11,c=[cyan,peach,pink,purple][i+4&3]
   box(x,h/2,z,9,h,10.4,i%2?0x344061:0x453c63)
   box(x-s*4.51,1.85,z,.06,3.3,8.4,ink)
   box(x-s*4.55,3.78,z,.52,.52,9.3,dark)
   lit(x-s*4.84,3.88,z,.09,.13,9,c)
   if(i%2===0)sign(x-s*4.56,2.25,z,4.7,1.1,['LOOP','PULSE','KARAOKE','VINYL','TOKA'][(i+4)/2],c,null,-s*pi/2)
   for(let j=0;j<(low?1:3);j++)if(h>6+j*3)box(x-s*4.56,6+j*3,z,.15,1.5,8,j%2?blue:steel)
   if(!low)for(const k of sides)box(x-s*4.68,1.8,z+k*3,.18,3.6,.24,steel)
  }
  for(let i=-3;i<=3;i++){
   const h=i?12+3*(Math.abs(i)%3):8,x=12*i,z=s*51,c=s===1?cyan:pink
   box(x,h/2,z,12,h,10,i%2?0x474369:0x25345a)
   box(x,2.15,s*45.9,10,4.3,.24,ink)
   box(x,4.7,s*45.84,11,1.2,.36,dark)
   lit(x,4.09,s*45.59,10.9,.13,.1,c)
   sign(x,4.75,s*45.63,8,.85,i?'CITY TRANSIT':s===1?'ALPHA TERMINAL':'BRAVO TERMINAL',c,null,s===1?pi:0)
   if(i)for(let y=7;y<h-1;y+=low?5.5:3.2)box(x,y,s*45.92,10,1.8,.22,blue)
   if(!low)for(let j=0;j<4;j++)box(x,1+j*.74,s*45.76,10,.07,.08,steel)
  }
 }
 far(false)
 // A common local frame for both front and side faces. Positive depth faces
 // the street so labels, light strips and lettering sit in front of the trim.
 function front(x,z,yaw){
  const C=Math.cos(yaw),S=Math.sin(yaw)
  const X=(u,k)=>x+u*C+k*S,Z=(u,k)=>z-u*S+k*C
  return {
   b:(u,y,k,w,h,d,c)=>box(X(u,k),y,Z(u,k),w,h,d,c,yaw),
   l:(u,y,k,w,h,d,c)=>lit(X(u,k),y,Z(u,k),w,h,d,c,yaw),
   t:(u,y,k,w,h,msg,c,bg=null)=>sign(X(u,k),y,Z(u,k),w,h,msg,c,bg,yaw),
   line:(u,y,v,h,k,w,c)=>beam(X(u,k),y,Z(u,k),X(v,k),h,Z(v,k),w,w,c)
  }
 }
 // Original illuminated marquees. An arcade cat and a ramen bowl remain
 // recognizable from the opposite pavement even at low render scales.
 function marquee(f,type,mid,w,h,c){
  const {b,l,line,t}=f
  b(0,mid,.29,w+.5,h+.5,.61,ink)
  l(0,mid,.62,w+.08,h+.08,.06,c)
  b(0,mid,.66,w-.16,h-.16,.07,type?0x331853:0x0b2846)
  const p=w*.063,m=mid+h*.14
  if(type){
   l(0,m,.74,p*7,p*4,.09,peach)
   for(const k of sides){
    l(k*2.5*p,m+p*2.4,.74,p*2,p*.88,.09,peach)
    l(k*3*p,m+p*3.2,.74,p,p*.83,.09,peach)
    l(k*p*1.5,m+.18*p,.81,p*.64,p*1.47,.07,ink)
    l(k*p*2.6,m-.56*p,.81,p*.83,p*.43,.07,pink)
    l(k*4.4*p,m,.76,p*1.8,p*.24,.08,white)
    l(k*4.3*p,m-p*.85,.76,p*1.4,p*.24,.08,white)
   }
   l(0,m-.63*p,.81,p,.55*p,.07,ink)
   l(0,m-p*1.62,.81,2.2*p,.47*p,.07,white)
  }else{
   glow(true)
   for(let i=0;i<3;i++)line((i-1)*p*1.52,m+1.3*p,(i-1)*p*1.52+.5*p,m+3.2*p,.8,.2*p,white)
   for(let i=0;i<2;i++)line(i*.68*p,m-.48*p,3.7*p+i*.68*p,m+3.53*p,.78,.28*p,gold)
   glow(false)
   for(let j=0;j<3;j++)l(0,m-j*.91*p,.88,p*(8-1.6*j),p,.09,j===1?white:red)
   l(0,m+.48*p,.94,p*9,p*.47,.11,gold)
   l(0,m-2.67*p,.88,p*3,p*.7,.11,peach)
  }
  t(0,mid-h*.34,.77,w*.74,h*.17,type?'PIXEL CLUB':'HOT RAMEN',white)
 }
 function shop(x,z,w,d,h,side,name,c,style,advert=0){
  const shade=[0x535077,0x3c506f,0x845471,0x434677][style%4]
  solid(x,z,w,d,h,shade)
  box(x,.27,z,w+.08,.54,d+.08,ink)
  box(x,3.63,z,w+.27,.85,d+.27,dark)
  lit(x,3.22,z,w+.36,.093,d+.36,c)
  box(x,h-.16,z,w+.34,.32,d+.34,ink)
  if(!low){
   box(x-.16*w,h+.61,z,.4*w,1.24,.43*d,steel)
   box(x+.24*w,h+.42,z+.2*d,.27*w,.86,.27*d,blue)
  }
  // Opposite faces identify the same shop from both ends of a lane.
  for(const k of sides){
   const f=front(x,z+k*d/2,k===1?0:pi),W=w-.94
   f.b(0,1.76,.05,W,2.72,.13,ink)
   f.b(0,1.97,.112,W-.4,1.69,.06,style%2?0x37658d:0x334775)
   for(const j of sides)f.b(j*(W*.19),1.78,.16,.13,2.69,.082,dark)
   f.l(0,2.65,.18,W-.68,.073,.05,c)
   f.t(0,3.68,.17,W*.89,.64,name,c)
   if(!low){
    f.b(-W*.31,2,.19,W*.16,.5,.09,ink)
    f.t(-W*.31,2,.25,W*.144,.37,'OPEN',white)
    f.b(0,.84,.15,W,.15,.13,steel)
    f.b(0,3.15,.42,W,.14,.95,dark)
    for(const j of sides)f.b(j*W*.5,1.6,.12,.17,3.2,.18,steel)
   }
   if(k===side&&advert){
    marquee(f,advert===1,h*.5+2,(w-.8),Math.min(w-.9,h-5),c)
   }else if(h>6){
    for(let i=6;i<h-1;i+=low?5:3.3){
     f.b(0,i,.081,W,1.88,.18,ink)
     for(const j of sides)f.b(j*W*.247,i,.162,W*.444,1.52,.092,j*side===1&&i===6?0xa5809e:blue)
    }
   }
   const g=front(x+k*w*.5,z,k*pi/2)
   g.b(0,1.72,.075,d-1,2.64,.15,blue)
   if(!low)for(let j=-1;j<2;j++)g.b(0,1.7+.61*j,.174,d-1.5,.07,.08,steel)
   if(h>6){
    g.b(0,5.84,.06,d-.7,1.32,.19,ink)
    g.t(0,5.84,.17,d*.6,.98,name,c)
    if(h>=9)for(let j=-1;j<2;j++)g.b(j*d*.3,8.05,.05,d*.22,1.54,.18,j?blue:0x8c7196)
   }
   // Lit display cases sit flush against the side of each shop.
   if(w>8){
    const u=d*.28
    g.b(u,1.52,.17,1.78,2.77,.15,dark)
    g.l(u,2.72,.252,1.62,.21,.08,c)
    g.b(u,1.86,.24,1.38,1.35,.055,steel)
    g.b(u,.62,.26,1.29,.42,.056,ink)
    g.l(u+.54,.97,.266,.21,.12,.048,cyan)
    for(let i=0;i<2;i++){
     if(low)g.l(u,1.6+i*.54,.28,1.13,.32,.073,i===0?peach:ice)
     else for(let j=0;j<4;j++)g.l(u+.3*(j-1.5),1.6+i*.54,.28,.16,.33,.06,[c,peach,ice,red][(i+j)%4])
    }
    g.b(-u,1.87,.18,2.52,1.72,.19,ink)
    g.t(-u,2.03,.29,2.24,1.01,style%2?'FM 03':'OPEN',c)
    g.l(-u,1.32,.28,2.07,.116,.065,white)
   }
   if(h>9&&k*x<0){
    // Projecting illuminated blade above the walkable edge.
    const u=d*.3
    g.b(u,6.96,.6,.35,5.4,1.64,ink)
    g.l(u,7,1.4,.37,4.77,.16,c)
    for(let j=0;j<3;j++)for(const dir of sides){
     const y=8.6-j*1.54
     const f2=front(x+k*(w*.5+.75),z-u*k+.2*dir,dir===1?0:pi)
     const blade=({RAMEN:'EAT',PIXEL:'FUN',RADIO:'AIR',SUSHI:'EAT',ROBOT:'BOT'})[name]||name
     f2.t(0,y,.006,1.13,1.28,blade[j],white)
    }
   }
  }
 }
 function stall(x,z,w,d,c,name){
  solid(x,z,w,d,3.8,ink)
  box(x,1.05,z,w+.14,.22,d+.14,steel)
  box(x,3.15,z,w+.25,1.25,d+.25,c)
  lit(x,2.52,z,w+.44,.18,d+.44,white)
  box(x,3.8,z,w+.48,.24,d+.48,dark)
  for(const k of sides){
   const f=front(x,z+k*d*.5,k===1?0:pi)
   f.t(0,3.18,.16,w*.82,.9,name,ink)
   f.b(0,1.78,.044,w-.75,1.25,.114,0x965070)
   f.b(0,1.17,.145,w-.72,.14,.29,orange)
   if(!low)for(let j=-1;j<2;j++)f.l(j*(w-.94)*.31,1.91,.127,.64,.73,.11,j===0?peach:gold)
  }
 }
 function barrier(x,z,w,d,c){
  const h=1.16
  solid(x,z,w,d,h,steel)
  box(x,.66,z,w+.06,.74,d+.06,ink)
  lit(x,.98,z,w+.08,.087,d+.08,c)
  if(w>d){
   for(const k of sides)box(x+k*(w*.5-.46),.59,z,.31,.98,d+.13,c)
  }else{
   for(const k of sides)box(x,.59,z+k*(d*.5-.46),w+.13,.98,.31,c)
  }
 }
 // The buses screen the central spawn approaches, with gaps at both ends.
 function bus(x,z,c,route){
  wall(x,z,9,3,3.12)
  box(x,.28,z,8.35,.56,2.8,dark)
  box(x,1.72,z,9,2.63,3,c)
  box(x,2.99,z,8.97,.27,2.98,white)
  box(x,3.2,z,4.7,.28,2.23,steel)
  for(const s of sides){
   const f=front(x,z+s*1.5,s===1?0:pi)
   f.b(0,2.1,.02,8.85,1.23,.052,dark)
   f.b(0,1.14,.02,9,.24,.065,white)
   for(let i=0;i<5;i++)f.b(i*1.72-3.44,2.1,.056,1.55,1.06,.06,0x375681)
   f.l(-.84,2.47,.112,6.32,.075,.05,ice)
   for(let j=0;j<4;j++){
    f.b(j*1.72-3.63,1.8,.098,.62,.45,.04,blue)
    if(!low)f.line(j*1.72-3.82,1.7,j*1.72-3.37,2.39,.14,.14,0x5276a5)
   }
   f.b(3.21,1.53,.1,1.48,2.41,.06,dark)
   for(const j of sides)f.b(3.21+.344*j,1.65,.14,.55,1.96,.07,0x375681)
   f.t(-.21,.82,.055,2.77,.5,'NIGHT BUS',white)
   f.b(-3.42,2.4,.15,1.58,.5,.105,dark)
   f.t(-3.42,2.4,.22,1.43,.44,'M03',gold)
   const g=front(x+s*4.5,z,s*pi/2)
   g.b(0,1.94,.04,2.87,1.66,.08,dark)
   g.b(0,1.74,.092,2.63,1.06,.052,0x365482)
   g.t(0,2.53,.09,2.42,.42,route,gold)
   for(const k of sides){
    g.l(k*.98,.75,.054,.65,.26,.073,k===s?white:pink)
    cyl(x+k*2.55,.51,z+s*1.61,.5,.5,.23,10,dark,{x:.70710678,y:0,z:0,w:.70710678})
    cyl(x+k*2.55,.51,z+s*1.73,.28,.28,.073,8,steel,{x:.70710678,y:0,z:0,w:.70710678})
   }
  }
 }
 // Landmark on each approach to the crossing, a lit map of the loop.
 function kiosk(x,z,c){
  solid(x,z,3,3,5.6,ink)
  box(x,5.5,z,3.26,.24,3.26,blue)
  lit(x,5.31,z,3.16,.22,3.16,c)
  for(let i=0;i<4;i++){
   const yaw=i*pi*.5,f=front(x+1.5*Math.sin(yaw),z+1.5*Math.cos(yaw),yaw)
   f.l(0,3.83,.012,2.7,2.53,.07,c)
   f.t(0,3.86,.064,2.6,2.44,'M',ink)
   f.t(0,2.12,.025,2.6,.47,'EAST LOOP',c)
   f.b(0,1.12,.038,2.73,1.18,.08,steel)
   if(!low)for(let j=-1;j<2;j++)f.l(.17*j,1.12+j*.29,.09,1.96,.076,.064,[gold,pink,cyan][j+1])
  }
 }
 function lanterns(x1,y1,z1,x2,y2,z2,count,tint){
  const h=Math.min(y1,y2)-1.22,x=(x1+x2)*.5,z=(z1+z2)*.5
  beam(x1,y1,z1,x,h,z,.064,.064,ink)
  beam(x2,y2,z2,x,h,z,.064,.064,ink)
  for(let j=1;j<=count;j++){
   const t=j/(count+1),cx=x1+(x2-x1)*t,cz=z1+(z2-z1)*t
   const cy=h+(t<.5?y1-h:y2-h)*Math.abs(t*2-1)
   box(cx,cy-.46,cz,.43,1.17,.43,ink)
   glow(true)
   cyl(cx,cy-.5,cz,.39,.39,.84,low?5:8,j%2?tint:gold,pi*.125)
   if(!low)cyl(cx,cy-.5,cz,.404,.404,.16,8,white,pi*.125)
   glow(false)
  }
 }
 // Shop rows open to three broad crossings and staggered back alleys.
 for(const s of sides){
  const a=s===1,c=a?cyan:pink
  shop(-16*s,31*s,11,9.5,11,s,a?'RAMEN':'SUSHI',a?peach:purple,a?1:2)
  shop(16*s,30*s,11,11,10,s,a?'RADIO':'ROBOT',a?purple:peach,a?2:1)
  shop(-31*s,29*s,8,12,8,s,a?'JUICE':'HOTEL',a?lime:pink,0)
  shop(31*s,33*s,8,8,9,s,a?'PHOTO':'WAVE',a?pink:cyan,1)
  shop(-12*s,10*s,9,11,13.3,s,a?'PIXEL':'RAMEN',a?pink:peach,3,a?1:2)
  shop(13*s,15*s,8,12,12.6,s,a?'RAMEN':'PIXEL',a?gold:cyan,2,a?2:1)
  stall(-23*s,14*s,5.8,5,a?peach:cyan,a?'DUMPLINGS':'RECORDS')
  shop(26*s,8*s,9,6,6,s,a?'NIGHT MARKET':'BOWLING',a?pink:gold,2)
  stall(36*s,23*s,9,4,c,a?'FLOWERS':'BUBBLE TEA')
  stall(-37*s,18*s,6,4,a?gold:peach,a?'BENTO':'COFFEE')
  bus(-3*s,30*s,a?0x2868b0:0xc52c68,a?'M1  EAST':'M2  WEST')
  kiosk(3*s,12*s,c)
  for(const [x,z,w,d] of [[-4,8,4.2,1.3],[4,23,4,1.3],[-21,23,4,1.2],[21,16,4,1.2],
                          [-27,7,4.2,1.3],[32,15,1.4,4.5],[-39,36,4.5,1.3],[38.5,8,4.5,1.3]]){
   barrier(x*s,z*s,w,d,c)
  }
  lanterns(-11*s,8.4,26.83*s,11*s,8.4,26.83*s,11,peach)
  lanterns(-8*s,8.6,11*s,3*s,5.61,12*s,7,pink)
  lanterns(-32*s,7,24*s,-15*s,7,27*s,7,peach)
  lanterns(27*s,6,10*s,42*s,6,10*s,7,peach)
  // Suspended gateway bracketed by the two blocks at the entrance.
  const gate=front(0,31.89*s,a?0:pi)
  gate.b(0,8.46,0,24,.38,.55,ink)
  for(const k of sides){
   gate.b(k*6,7.53,0,.14,1.79,.16,steel)
   gate.b(k*11.54,8.5,0,.38,.8,1.4,steel)
  }
  gate.b(0,6.74,0,14.4,2.39,.51,ink)
  for(const k of sides){
   gate.l(k*6.86,6.74,.3,.2,2,.07,c)
   gate.l(0,6.74+k*1.05,.29,13.86,.124,.08,c)
   for(let j=0;j<3;j++){
    const u=k*(5.42+j*.41)
    glow(true)
    gate.line(u,7.16,u-k*.24,6.74,.33,.13,c)
    gate.line(u,6.32,u-k*.24,6.74,.33,.13,c)
    glow(false)
   }
  }
  gate.t(0,6.74,.28,11.31,1.51,'NEON DISTRICT',white)
  // Reverse of gateway faces back toward the terminal.
  sign(0,6.74,31.59*s,12,1.4,a?'ALPHA  /  01':'BRAVO  /  02',c,null,a?pi:0)
 }
 // Elevated, non-interactive railway. The supports are full-height obstacles.
 for(const x of [-39,-24,-9,9,24,39]){
  solid(x,0,2.8,2.8,7.6,0x6d7995)
  box(x,.7,0,2.96,1.4,2.96,ink)
  box(x,7.35,0,5.6,.86,4.8,steel)
  lit(x,1.23,0,3.03,.15,3.03,cyan)
  for(const s of sides){
   beam(x,5.4,0,x+s*2.6,7.3,0,.85,1.94,steel)
   const g=front(x+s*1.4,0,s*pi/2)
   g.b(0,3.8,.04,2.18,3.25,.13,ink)
   g.t(0,4.36,.124,1.9,1.5,'03',white)
   g.l(0,3.27,.14,1.69,.13,.09,pink)
   g.t(0,2.8,.12,1.63,.67,'LOOP',pink)
   const f=front(x,1.42*s,s>0?0:pi)
   f.b(0,3.95,.067,2.52,3.3,.14,blue)
   f.t(0,4.39,.15,2.24,2.07,'M',cyan)
   f.t(0,3.02,.16,2.12,.46,'LOOP  03',white)
  }
 }
 box(0,7.95,0,119,.7,5.2,ink)
 for(const s of sides){
  box(0,8.34,s*1.32,119,.24,.26,steel)
  box(0,8.12,s*2.58,119,.86,.31,steel)
  lit(0,7.76,s*2.76,119,.14,.064,pink)
  for(let x=-42;x<42;x+=low?6:3){
   beam(x,7.9,s*2.78,x+.77,8.47,s*2.78,.12,.12,ink)
   if(!low)beam(x+1.54,7.9,s*2.78,x+.77,8.47,s*2.78,.12,.12,ink)
  }
  for(const x of [-31,-16,0,16,31])lit(x,7.53,s*1.7,5.6,.14,.54,white)
  // An information board to either side of the crossing.
  const f=front(0,s*2.53,s>0?0:pi)
  f.b(0,6.64,0,12,1.7,.4,ink)
  f.l(-4.72,6.62,.222,2.24,1.56,.075,s>0?pink:cyan)
  f.t(-4.72,6.62,.27,2.14,1.49,'03',dark)
  f.t(.81,6.66,.223,8.6,1.14,'EAST LOOP',ice)
 }
 // Three connected cars, each with a lit window band and split doors.
 for(let i=0;i<3;i++){
  const x=(i-1)*15.9+3.75
  box(x,8.69,0,13,.74,2.76,dark)
  box(x,10.45,0,15.59,3.18,3.84,0x8fa0c0)
  box(x,12.05,0,15.05,.42,3.39,steel)
  box(x,12.33,0,8.6,.4,2.65,blue)
  if(i)box(x-7.95,10.26,0,1.2,2.75,3.12,ink)
  for(const s of sides){
   const f=front(x,s*1.92,s===1?0:pi)
   f.b(0,10.85,.022,15.51,1.64,.062,ink)
   f.l(0,9.66,.03,15.54,.36,.076,pink)
   f.l(0,9.31,.03,15.54,.17,.076,peach)
   for(let j=0;j<8;j++){
    const u=(j-3.5)*1.89
    if(j===1||j===6){
     f.b(u,10.43,.114,1.82,2.97,.1,dark)
     f.b(u,10.43,.18,1.66,2.89,.054,steel)
     f.l(u,10.77,.21,1.36,1.24,.04,peach)
     f.b(u,10.43,.24,.079,2.89,.052,ink)
    }else{
     f.l(u,10.88,.07,1.57,1.26,.05,j%3?gold:peach)
     if(!low)f.b(u+.32,10.55,.09,.55,.65,.05,ink)
    }
   }
  }
 }
 for(const s of sides){
  const f=front(s*23.695+3.75,0,s*pi/2)
  f.b(0,10.88,.08,3.62,1.84,.22,ink)
  f.t(0,11.34,.213,2.76,.54,'LOOP   03',gold)
  for(const k of sides)f.l(k*1.15,9.47,.09,.73,.42,.18,white)
 }
 for(const s of sides)kiosk(16.5*s,0,s===1?pink:cyan)
 const home=[[0,41],[-10,42],[9,42],[-21,41],[22,41],[-36,42],[36,42],[-3.4,36.8],[5.8,36.1]]
 const zones=[[0,0],[25.6,22],[-11.5,20.8],[-31,0],[-25.6,-22],[11.5,-20.8],[31,0]]
 const patrol=[[0,3],[-18.6,5],[12,5],[-31,4],[33,4]]
 return finish(home,zones,patrol)
}
