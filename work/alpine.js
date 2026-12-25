import {Quaternion, Vector3} from 'three'
import {world} from './world.js'

// Alpine Relay. The two teams start at opposite ends of a high-altitude
// cableway. The dish and skybridge frame the plaza at the junction of
// the upper and lower lift stations. All positions are in world metres.
export function buildAlpine(scene, low=false){
 const {box,wall,solid,beam,cyl,label,far,finish}=world(scene,low,{
  x:38,z:44,ground:0xbad2e2,sky:0x267aca,horizon:0xffe6bc,
  sun:0xffe4b7,fog:0xc2daed,light:[-53,60,-27]
 })
 const {PI, sin, cos, hypot}=Math
 const X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1)
 const rot=(axis,a)=>new Quaternion().setFromAxisAngle(axis,a)
 const white=0xf5f3e5,snow=0xeaf8ff,ice=0x9ebed5,steel=0x496580,
   iron=0x294059,ink=0x13263c,red=0xe1392d,coral=0xff4b2d,
   blue=0x148dbd,turq=0x28c6bc,amber=0xffab1a,cream=0xffdf94,
   wood=0x905738,cedar=0xd38c53,glass=0x23547a,shine=0x529aba
 const pair=[-1,1]
 let seed=7193
 function noise(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  return seed/4294967296
 }

 // A facade is positioned at +depth/2. All the wall details are drawn
 // from a common local coordinate system regardless of the face's normal.
 function facade(x,z,w,d,a,draw){
  const u=cos(a),v=sin(a)
  const span=Math.abs(u)>.5?w:d
  const side=Math.abs(u)>.5?d:w
  function panel(t,y,width,height,depth,color,off=0){
   const b=side*.5+off+depth*.5
   box(x+u*t+v*b,y,z-v*t+u*b,width,height,depth,color,a)
  }
  function mark(t,y,width,height,str,color=white,bg=null,off=.025){
   const b=side*.5+off
   label(x+u*t+v*b,y,z-v*t+u*b,width,height,str,color,bg,a)
  }
  draw(panel,mark,span)
 }

 // Recessed maintenance doors, enamel siding, broad painted route bands
 // and illuminated upper galleries distinguish each station.
 function station(x,z,w,d,h,paint,code,gallery=true){
  wall(x,z,w,d,h)
  box(x,h*.5-.125,z,w,h-.25,d,paint)
  box(x,1.12,z,w+.02,2.24,d+.02,steel)
  box(x,.24,z,w+.07,.48,d+.07,iron)
  box(x,2.26,z,w+.075,.23,d+.075,white)
  box(x,h-.24,z,w+.24,.25,d+.24,ink)
  box(x,h-.07,z,w+.31,.14,d+.31,snow)
  for(const a of [0,PI,PI*.5,-PI*.5]){
   facade(x,z,w,d,a,(panel,mark,span)=>{
    const wide=span>=5
    panel(-span*.5+.115,h*.5-.16,.215,h-.32,.095,iron)
    panel(span*.5-.115,h*.5-.16,.215,h-.32,.095,iron)
    if(gallery){
     const y=h-.44-.72
     panel(0,y,span-.42,1.51,.06,ink)
     panel(0,y+.045,span-.7,1.12,.08,glass)
     panel(0,y+.445,span-.7,.32,.091,shine)
     for(let i=1,n=Math.ceil(span/2.3);i<n;i++)
      panel((i/n-.5)*span,y,.115,1.35,.105,iron)
    }
    if(wide&&a!==-PI*.5){
     const u=-span*.172,dw=span*.43
     panel(u,1.34,dw+.3,2.68,.125,ink)
     panel(u,1.24,dw,2.48,.15,ice)
     panel(u,2.63,dw-.3,.115,.18,cream)
     if(!low)for(let k=1;k<=5;k++)panel(u,k*.395,dw,.045,.165,steel)
     panel(u,.19,dw,.23,.17,iron)
     const end=span*.268
     if(gallery){
      mark(end,1.33,Math.min(span*.26,1.27),1.02,code,white)
      if(h>=5.96)mark(0,3.38,span*.63,.72,code==='01'?'RELAY':code==='02'?'LIFT':code==='A'?'NORTH':'SOUTH')
     }else{
      panel(end,1.32,span*.265,1.63,.085,iron)
      mark(end,1.36,span*.18,.77,code,white,null,.10)
      if(!low)panel(end,.716,span*.18,.075,.105,amber)
     }
    }else{
     panel(0,1.33,span*.7,1.31,.04,ink)
     for(let k=0;k<(low?3:6);k++)panel(0,.82+k*(low?.51:.205),span*.68,.095,.105,iron)
     if(!low)panel(0,.57,span*.72,.055,.11,ice)
    }
   })
  }
 }

 // Timber chalets mark the quieter outer runs. Wide eaves, layers of snow
 // and the triangular trusses are visible from the plaza and both spawns.
 function lodge(x,z,w,d,paint){
  const h=4.35,rise=.29*w,slant=Math.atan(.58),span=hypot(w*.5,rise)
  solid(x,z,w,d,h,wood)
  box(x,.31,z,w+.06,.62,d+.06,iron)
  box(x,3.54,z,w+.125,1.6,d+.125,paint)
  box(x,2.76,z,w+.15,.125,d+.15,white)
  for(let i=0;i<6;i++)box(x,h+rise*(i+.48)/6,z,w*(1-(i+.55)/6),rise/6+.04,d,wood)
  for(const s of pair){
   const angle=rot(Z,-s*slant)
   box(x+s*w/4,h+rise*.5,z,span+.89,.37,d+1.04,iron,angle)
   box(x+s*w/4,h+rise*.5+.25,z,span+.89,.285,d+1.14,snow,angle)
   box(x+s*w*.496,h*.5,z,.21,h,d+.115,cedar)
   box(x,3.91,z+s*(d*.5+.13),w,.22,.21,cedar)
   box(x,4.52+rise*.27,z+s*(d*.5+.07),.19,rise*1.14,.2,cedar)
   if(!low)for(const v of pair)
    beam(x+v*w*.265,3.97,z+s*(d*.5+.085),x+v*w*.108,4.1+rise*.77,z+s*(d*.5+.085),.15,.18,cedar)
   facade(x,z,w,d,s>0?0:PI,(panel,mark)=>{
    panel(0,1.36,1.69,2.72,.085,cedar)
    panel(0,1.28,1.42,2.56,.105,ink)
    panel(0,1.7,.96,.98,.12,cream)
    panel(-.48,.98,.115,.24,.135,amber)
    mark(0,3.34,3.12,.615,'SUMMIT',white,null,.09)
   })
  }
  for(const a of [0,PI,-PI*.5,PI*.5]){
   facade(x,z,w,d,a,(panel,_,b)=>{
    if(!low){
     for(let i=0;i<5;i++)panel(0,.82+i*.39,b,.029,.012,0x714734)
     panel(0,3.98,b,.14,.124,cedar)
    }
    for(const s of pair){
     const u=b*s*(a===0||a===PI?.302:.236),wide=b*.262
     panel(u,1.8,wide,1.41,.07,ink)
     panel(u,1.84,wide-.28,1.15,.09,s>0||a===0?cream:shine)
     panel(u,1.83,.112,1.3,.104,wood)
     panel(u,1.98,wide-.16,.096,.105,wood)
     panel(u,1.09,wide+.19,.12,.166,snow)
    }
   })
  }
  box(x+w*.29,h+rise*.71,z-d*.265,.8,rise*1.53,.81,iron)
  box(x+w*.29,h+rise*1.48,z-d*.265,1.07,.16,1.08,snow)
 }

 // Low painted snow fences are vaultable. The colored bands are visible
 // from either approach, including on the shortest turns by the lodges.
 function barrier(x,z,w,d,color){
  const a=w>d?0:PI*.5,l=Math.max(w,d),m=Math.min(w,d)
  wall(x,z,w,d,1.12)
  box(x,.18,z,l,.36,m,iron,a)
  box(x,.685,z,l-.05,.78,m*.69,color,a)
  box(x,.56,z,l-.035,.15,m*.72,white,a)
  box(x,1.065,z,l,.11,m*.81,snow,a)
  for(const k of pair){
   const u=k*(l*.5-.36)
   box(x+u*cos(a),.73,z-u*sin(a),.25,.59,m*.748,iron,a)
   box(x+u*cos(a),.87,z-u*sin(a),.186,.16,m*.78,amber,a)
  }
 }
 function cache(x,z,w,d,n=2){
  const h=1.18
  wall(x,z,w,d,h*n)
  for(let i=0;i<n;i++){
   const y=i*h
   box(x,y+.58,z,w-.08,1.12,d-.08,i?0xd2833a:0xbf7438)
   for(const s of pair){
    const t=s*(w*.5-.176)
    box(x+t,y+.58,z,.18,1.11,d,iron)
    box(x,y+.58,z+s*(d*.5-.177),w,1.11,.18,iron)
    box(x,y+.59+s*.48,z,w,.16,d,cedar)
    if(!low)label(x,y+.61,z+s*(d*.5-.025),.72,.37,'R-07',ink,cream,s>0?0:PI)
   }
  }
  box(x,n*h-.047,z,w+.025,.094,d+.03,snow)
 }

 // The bright tracked maintenance crawlers lead players from the loading
 // bays to the ski runs. Both ends are drivable cabs.
 function crawler(x,z,w,d,paint){
  wall(x,z,w,d,2.59)
  box(x,.59,z,w-.52,.81,d-.39,ink)
  box(x,1.24,z,w,.68,d,paint)
  box(x,1.02,z,w+.035,.145,d+.025,white)
  box(x,1.93,z,w-.21,.89,d-.21,glass)
  box(x,2.19,z,w-.2,.19,d-.2,shine)
  box(x,2.42,z,w,.21,d,paint)
  box(x,2.54,z,w-.18,.1,d-.09,snow)
  if(!low){
   box(x,2.591,z,1.58,.086,.36,ink)
   for(const s of pair)box(x+.578*s,2.678,z,.38,.16,.3,coral)
  }
  for(const s of pair){
   box(x,.477,z+s*(d*.5-.35),w-.22,.954,.69,ink)
   for(let j=0;j<(low?3:5);j++){
    const u=x+(j/(low?2:4)-.5)*(w-1.42)
    cyl(u,.46,z+s*(d*.5),.355,.355,.11,8,steel,rot(X,PI*.5))
    if(!low)cyl(u,.46,z+s*(d*.5+.075),.178,.178,.1,8,iron,rot(X,PI*.5))
   }
   for(const j of [-.47,-.25,0,.25,.47])box(x+j*w,1.94,z+s*(d*.5-.078),.155,.974,.17,iron)
   box(x+s*(w*.5-.042),1.98,z,.15,.84,.12,iron)
   box(x+s*(w*.5-.014),1.09,z,.14,.56,d*.5,ink)
   for(const j of pair)box(x+s*(w*.5+.034),1.25,z+j*(d*.5-.332),.105,.27,.39,cream)
   if(!low){
    for(const v of pair){
     box(x+w*.39*v,1.315,z+s*(d*.5+.024),.6,.176,.024,ink)
     box(x+w*.389*v,1.315,z+s*(d*.5+.049),.46,.092,.032,cream)
     box(x+w*.241*v,1.46,z+s*(d*.5+.022),.271,.071,.036,ink)
    }
   }
   label(x,1.355,z+s*(d*.5+.024),1.96,.29,'SNOWCAT',ink,null,s>0?0:PI)
   box(x,.003,z+s*(d*.5-.35),w+3.45,.006,.56,ice)
  }
 }

 // Arrays of slightly tilted reflector petals build the three parabolic
 // dishes. Each panel, rim and tripod shares the orientation of its mast.
 function dish(x,y,z,r,yaw){
  const origin=new Vector3(x,y+r*.958,z)
  const q=rot(Y,yaw).multiply(rot(X,-.72))
  const point=(u,v,t)=>new Vector3(u*r,v*r,t*r).applyQuaternion(q).add(origin)
  function local(u,v,t,w,h,d,c,rotation){
   const p=point(u,v,t)
   box(p.x,p.y,p.z,w*r,h*r,d*r,c,q.clone().multiply(rotation))
  }
  cyl(x,y+.13*r,z,.35*r,.445*r,r*.26,12,iron)
  cyl(x,y+.296*r,z,.36*r,.36*r,r*.094,12,amber)
  cyl(x,y+.61*r,z,.166*r,.25*r,.59*r,12,steel)
  const count=low?12:18
  for(let i=0;i<count;i++){
   const a=PI*2*i/count, cap=2*Math.tan(PI/count)
   const R=rot(Z,a)
   for(let j=low?1:0;j<2;j++){
    const u=j?(low?.49:.745):.282
    const l=low?1.07:j?.548:.566
    const m=j?(low?.174:.25):.054
    local(u*cos(a),u*sin(a),m,l,(j?1:.53)*cap,.047,j?(i%2?white:snow):ice,
     R.clone().multiply(rot(Y,j?(low?-.34:-.48):-.18)))
   }
   local(cos(a),sin(a),.366,.05,cap*1.03,.095,red,R)
   if(!low&&i%2===0){
    const p=point(.08*cos(a),.08*sin(a),-.075),mid=point(.48*cos(a),.48*sin(a),.016),end=point(cos(a),sin(a),.322)
    beam(...p,...mid,r*.028,r*.037,steel)
    beam(...mid,...end,r*.028,r*.037,steel)
   }
  }
  const axial=q.clone().multiply(rot(X,PI/2))
  cyl(...point(0,0,-.045),r*.28,r*.23,r*.23,12,iron,axial)
  for(let i=0;i<3;i++){
   const a=2*PI*i/3+.5
   beam(...point(.86*cos(a),.86*sin(a),.277),...point(0,0,.987),r*.025,r*.025,iron)
  }
  cyl(...point(0,0,.945),r*.084,r*.125,r*.20,10,iron,axial)
  cyl(...point(0,0,1.083),r*.086,r*.093,r*.088,10,coral,axial)
 }

 function cableway(s){
  const z=26*s,x=s*10.7
  // The roof-mounted wheels line up with the two suspended lift cables.
  box(x,8.5,z,1.8,5,2.4,iron)
  box(x,9.3,z,.94,3.8,2.53,red)
  box(x,11.1,z,4.2,1.42,5.95,iron)
  box(x,11.95,z,4.45,.38,6.17,snow)
  for(const t of pair){
   const v=z+t*2.15
   for(const u of pair){
    beam(x,7.57,z,x+u*1.65,10.6,v,.41,.42,steel)
    cyl(x+u*1.29,11.36,v+t*.45,.628,.628,1.13,10,amber,rot(X,PI*.5))
   }
   for(const offset of [0,.45])box(0,11.94+offset,v,.092,.093,138,ink,PI/2)
  }
  for(const [u,t] of [[-7,-1],[25,1],[-29,1],[52,-1]]){
   const cx=u*s,v=z+2.15*t*s,paint=t>0?amber:red
   box(cx,11.94,v,1.23,.29,.26,steel)
   beam(cx+.6,11.97,v,cx-.7,10.72,v,.17,.19,iron)
   beam(cx-.7,10.72,v,cx,10.14,v,.17,.19,iron)
   box(cx,8.54,v,3.63,3.2,2.82,paint)
   box(cx,7.01,v,3.42,.51,2.64,ink)
   box(cx,8.99,v,3.73,1.61,2.91,ink)
   box(cx,9.07,v,3.77,1.22,2.947,glass)
   box(cx,9.48,v,3.79,.335,2.954,shine)
   box(cx,10.16,v,3.75,.147,2.94,snow)
   for(const k of pair){
    box(cx+k*1.67,9.04,v,.17,1.44,2.98,paint)
    box(cx+k*1.845,9.04,v,.105,1.44,.14,ink)
    label(cx,7.69,v+k*1.43,1.7,.422,'ALPINE',t>0?ink:white,null,k>0?0:PI)
   }
   box(cx,9.04,v,.123,1.56,2.98,ink)
  }
 }

 // The two halls under the array form short, open-ended cross passages.
 for(const s of pair){
  const color=s>0?blue:red,side=s>0?'A':'B'
  station(10*s,1.8*s,8,7.6,6.93,color,side)
  lodge(23*s,0,8,8.5,s>0?blue:red)
  barrier(1.8*s,8.7*s,5,.9,color)
  cache(16.5*s,8*s,2,2,1)
  barrier(-16.5*s,7.8*s,1,3.8,amber)
  cache(-7.9*s,8.3*s,2.1,2.1)
  barrier(27.1*s,8.6*s,4,.9,red)
  station(34.8*s,11*s,3.8,7.8,3.2,amber,'04',false)
  cache(-33*s,9*s,3.7,2.5)
  station(-25.8*s,15.2*s,8.4,6.1,5.6,s>0?turq:amber,'08')
  lodge(24*s,18.3*s,9.5,7.4,red)
  barrier(16.55*s,18.3*s,1.2,5,red)
  cache(11*s,14*s,2.1,2.1)
  station(-.55*s,16.3*s,10.2,4,3.11,color,'03',false)
  barrier(6.1*s,15.5*s,3.1,1,amber)
  cache(-13.2*s,11.9*s,2,2,1)
  barrier(-23.4*s,22*s,6,1.3,amber)
  station(-13.2*s,25*s,7,6,6.12,red,'01')
  dish(-13.2*s,6.12,25*s,3.86,(s>0?0:PI)+.57)
  barrier(-34.6*s,25.3*s,5.1,1,red)
  station(10.7*s,26*s,6,8,6.21,color,'02')
  cableway(s)
  cache(-3.5*s,23*s,2,2,1)
  crawler(-1.6*s,29*s,6,2.8,amber)
  lodge(-25*s,31.8*s,10,5.6,color)
  crawler(23*s,30*s,7.5,3.1,turq)
  barrier(34.2*s,31.5*s,1,5,amber)
  barrier(-8.4*s,32.8*s,4.5,1.2,color)
 }

 // Spanning the central plaza, the relay is a landmark from every lane.
 box(0,7.74,0,21,2.24,3.14,iron)
 box(0,8.96,0,21.32,.19,3.22,snow)
 box(0,6.56,0,21.26,.19,3.24,ink)
 for(const s of pair){
  box(0,7.73,s*1.585,16.36,1.92,.1,red)
  label(0,7.72,s*1.65,11.11,1.57,'ALPINE  RELAY',white,null,s>0?0:PI)
  for(const v of pair){
   beam(v*6.11,4.09,s*1.11,v*3.4,6.56,s*1.11,.48,.53,iron)
   beam(v*6.11,4.39,s*1.14,v*3.4,6.85,s*1.14,.11,.576,amber)
   box(v*6.35,7.76,s*1.7,.3,1.38,.075,white)
   box(v*6.35,7.76,s*1.7,1.38,.3,.075,white)
  }
  box(s*2.5,6.41,0,2.15,.095,.46,cream)
 }
 dish(0,9.05,0,6.9,-.73)
 // Painted service markings, summit plaza ring and grooved track marks.
 cyl(0,.001,0,5.78,5.78,.008,24,steel)
 cyl(0,.005,0,5.46,5.46,.008,24,amber)
 cyl(0,.009,0,5.28,5.28,.008,24,iron)
 for(let i=0;i<12;i++){
  const a=i*PI/6
  box(4.72*sin(a),.014,4.72*cos(a),.18,.006,.56,white,a)
 }
 for(const s of pair){
  for(const x of [-30,-19,5,30])box(x*s,.002,26*s,.122,.004,31,ice)
  for(const x of [-4.6,4.6]){
   box(x,.004,35*s,.43,.005,17,ice)
   box(x+.37,.004,35*s,.11,.005,17,steel)
  }
  for(let t=-30;t<=30;t+=5)box(t,.005,s*37,2.1,.01,.16,amber)
  for(let i=0;i<3;i++){
   const z=s*(34.6+i*.88)
   for(const v of pair)box(v*.526,.005,z,1.35,.01,.224,steel,s*v*-.55)
  }
 }

 // Timber loading bays across the two ends of the cable station. Railings
 // line the sides so the cliffs and descending tree line remain visible.
 far(true)
 for(const s of pair){
  const z=s*48,paint=s>0?blue:red
  box(0,2.38,z,76,4.76,8,wood)
  box(0,3.8,z,76.1,1.58,8.07,paint)
  box(0,4.72,z,76.2,.35,8.11,snow)
  box(0,.35,z,76,.7,8.15,iron)
  for(let i=-4;i<=4;i++){
   const x=i*8
   box(x,1.57,s*43.91,4.71,3.14,.2,ink)
   box(x,1.42,s*43.79,4.21,2.84,.11,steel)
   box(x,2.961,s*43.77,3.21,.082,.165,cream)
   label(x,3.85,s*43.92,4.75,.95,i?'LIFT  '+(i+5):'BASE  '+(s>0?'A':'B'),white,null,s>0?PI:0)
  }
  box(s*38.3,.27,0,.61,.54,88,steel)
  for(const y of [.76,1.49])box(s*38.21,y,0,.22,.12,88,y>1?amber:iron)
  for(let i=-11;i<=11;i++){
   box(s*38.19,.8,4*i,.35,1.6,.24,iron)
   box(s*38.19,1.45,4*i,.37,.21,.26,coral)
  }
  for(const t of pair){
   const x=40*s,u=20*t
   for(const v of pair){
    const c=u+v*1.35
    beam(x,0,c,x,19,u+v*.63,.306,.306,red)
    for(let k=0;k<4;k++)
     beam(x,k*4,u+v*(1.3-.16*k),x,k*4+4,u-v*(1.16-.16*k),.16,.16,white)
   }
   for(let j=0;j<=4;j++)box(x,j*4+.1,u,.51,.28,2.92-j*.316,iron)
   box(x,18.75,u,.81,.41,2.24,white)
   box(x,20.36,u,.18,3,.18,iron)
   box(x,21.94,u,.32,.49,.32,coral)
  }
 }

 // Jagged concentric ridges, each formed from angular rock shoulders with
 // snow caps following the exact same slope as the underlying summit.
 function peak(x,z,r,h,i,bank){
  const cap=h*(.22+noise()*.35),a=noise()*PI
  const side=Math.atan2(x,z)
  const q=rot(Y,side).multiply(rot(Z,bank)).multiply(rot(Y,a))
  const center=new Vector3(x,h*.5-7,z)
  const summit=center.clone().add(new Vector3(0,(h-cap)*.5,0).applyQuaternion(q))
  cyl(...center,.23,r,h,6,i%2?0x7596b3:0x516c8e,q)
  cyl(...summit,.35,r*cap/h+.44,cap,6,i%3?snow:0xccdfef,q)
 }
 for(let i=0;i<30;i++){
  const a=i*PI/15,rad=108+noise()*16
  const x=cos(a)*rad,z=sin(a)*rad,h=41+noise()*47
  const bank=(noise()-.5)*.51
  peak(x,z,24+noise()*17,h,i,bank)
  peak(x+sin(a)*16,z-cos(a)*16,22,h*.74,i+1,-bank*.84)
 }
 for(let i=0;i<21;i++){
  const a=i*PI/10.5,rad=78+noise()*10
  peak(cos(a)*rad,sin(a)*rad,20,16+noise()*19,i,(noise()-.5)*.6)
 }
 for(const s of pair){
  box(0,-1.15,s*72,143,2.18,62,ice)
  box(s*67,-1.19,0,58,2.18,89,ice)
  const n=low?10:21
  for(let j=0;j<n;j++){
   for(const k of pair){
    const u=(j/n-.5)*99+noise()*3.5,v=s*((k<0?43:53)+noise()*12)
    const x=k<0?v:u,z=k<0?u:v,scale=.65+noise()*.94
    const a=noise()*PI,base=0x164758
    box(x,1.35,z,.615,3.27,.615,wood)
    for(let i=0;i<(low?2:3);i++){
     const y=(3.47+2.32*i)*scale,r=(2.21-.34*i)*scale
     cyl(x,y,z,.025,r,4.64*scale,6,i?0x19566a:base,a)
     cyl(x,y+.905*scale,z,.018,r*.86,3.96*scale,6,snow,a)
    }
   }
  }
 }
 far(false)
 const home=[[0,40],[-8,39],[10,39],[-16,39],[16,39],[24,38],[-26,38],[-3.8,34.5],[2.8,34.5]]
 const zones=[[0,0],[-13,17.5],[32,0],[13,-17.5],[-32,0]]
 const patrol=[[0,0],[-16,-1],[16,-1],[-31,-1],[31,-1]]
 return finish(home,zones,patrol)
}
