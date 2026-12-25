import {Quaternion,Vector3} from 'three'
import {world} from './world.js'

// Gale Ridge is a hill farm converted into a wind station. The service road
// winds between the old barns and the two turbine substations.
export function ridgeArt(scene,low,site){
 const {x:X,z:Z}=site
 const {box,beam,solid,cyl,label,far,finish}=world(scene,low,{
  ...site,surface,ground:0xf9fcf0,sky:0x1489d4,horizon:0xfff2d2,
  light:[-45,68,-32],sun:0xffe7be,fog:0xc2dedf
 })
 const {PI,cos,sin,abs}=Math,pair=[-1,1]
 const axisX=new Vector3(1,0,0),axisY=new Vector3(0,1,0),axisZ=new Vector3(0,0,1)
 const rot=(axis,a)=>new Quaternion().setFromAxisAngle(axis,a)
 const cream=0xfff3cf,white=0xfafff7,teal=0x117d77,spruce=0x135353,amber=0xffab1c,
  ink=0x1c3040,steel=0x4a6267,concrete=0xc6beb0,glass=0x175576,sky=0x64becd,
  cedar=0x99512f,oak=0xd98b47,timber=0x5c3830,barn=0xb43929,red=0xf64e2a
 let state=871
 function noise(){
  state=(Math.imul(state,1664525)+1013904223)>>>0
  return state/4294967296
 }

 function surface(c){
  // Mown strips, patches of clover and little groups of field flowers.
  c.fillStyle='#92b554';c.fillRect(-X-1,-Z-1,2*X+2,2*Z+2)
  c.save()
  c.rotate(.42)
  for(let i=-80;i<80;i+=6){
   c.fillStyle='#bed85b4d';c.fillRect(i,-90,3,180)
  }
  c.restore()
  for(let i=0;i<1300;i++){
   const x=(noise()-.5)*2*X,z=(noise()-.5)*2*Z
   c.fillStyle=i%2?'#386f4319':'#e4d65025'
   c.beginPath();c.ellipse(x,z,.3+noise()*3,.2+noise()*1.8,-.4,0,2*PI);c.fill()
   for(let j=0;j<8;j++){
    c.fillStyle=j%3?'#3e883150':i%4?'#e7eb8299':'#fffad3dd'
    c.fillRect(x+noise()*2,z+noise(),.07+noise()*.13,.09)
   }
  }
  function track(points,width){
   c.beginPath();c.lineJoin='round';c.lineCap='round'
   c.moveTo(...points[0])
   for(let i=1;i<points.length-1;i++){
    const [x,z]=points[i],[u,v]=points[i+1]
    c.quadraticCurveTo(x,z,(x+u)/2,(z+v)/2)
   }
   c.lineTo(...points.at(-1))
   for(const [extra,color] of [[1.8,'#c2af655c'],[.7,'#cbaa6ba6'],[0,'#e1bd80']]){
    c.strokeStyle=color;c.lineWidth=width+extra;c.stroke()
   }
   c.strokeStyle='#a2724852';c.lineWidth=1.94;c.stroke()
   c.strokeStyle='#e2bc84';c.lineWidth=1.17;c.stroke()
   c.strokeStyle='#fff0c04a';c.lineWidth=.21
   c.setLineDash([.4,.4]);c.stroke();c.setLineDash([])
  }
  for(const s of pair){
   c.save();c.scale(s,s)
   track([[10,50],[10,39],[15,26],[15,12],[23,1],[37,-11],[51,-11]],4.1)
   track([[-10,51],[-10,32],[-6,21],[-12,10],[-21,6],[-34,-3],[-37,-18],[-28,-24],[-15,-26]],3.2)
   track([[0,0],[0,13],[4,23],[12,31],[26,36],[44,41],[54,41]],3.6)
   c.fillStyle='#c9c4a8';c.fillRect(-22,42,44,14.4)
   c.fillStyle='#423f373d'
   for(let x=-22;x<22;x+=4)c.fillRect(x,42,.059,14.4)
   for(let z=42;z<57;z+=3.5)c.fillRect(-22,z,44,.059)
   c.fillStyle='#fff9df'
   for(const v of pair){
    for(let i=0;i<3;i++){
     c.save();c.translate(v*10.4,49+i*1.1);c.rotate(.55)
     c.fillRect(-1.3,0,1.46,.24);c.rotate(-1.1);c.fillRect(-.14,0,1.46,.24)
     c.restore()
    }
   }
   for(const [x,z,w,d,h] of site.blocks)if(h>=3){
    c.fillStyle=h===4?'#ae8b5a':'#abafa3'
    c.fillRect(x-w/2-1,z-d/2-1,w+2,d+2)
   }
   c.restore()
  }
  for(let i=0;i<16000;i++){
   c.fillStyle=i%2?'#62492523':'#ffedb335'
   c.fillRect((noise()-.5)*X*2,(noise()-.5)*Z*2,noise()*.28,.12)
  }
  // Survey compass inset in the circular central apron.
  for(const [r,color] of [[6.2,'#ac9470'],[5.9,'#667579'],[5.59,'#ffb62b'],[5.37,'#a2aca6'],[3.1,'#697f79']]){
   c.fillStyle=color;c.beginPath();c.arc(0,0,r,0,2*PI);c.fill()
  }
  for(let i=0;i<32;i++){
   c.fillStyle=i%4?'#e5e9d8':'#445661'
   c.fillRect(-.1,4.55,.2,i%4?.32:.74);c.rotate(PI/16)
  }
  for(let i=0;i<8;i++){
   c.fillStyle=i%2?'#c3d9d5':'#fff3c4'
   c.beginPath();c.moveTo(-.45,0);c.lineTo(0,i%2?2.16:3.98);c.lineTo(.45,0);c.fill()
   c.rotate(PI/4)
  }
 }

 // Work in metres along a wall, measured from its centre, facing outwards.
 function facade(x,z,w,d,yaw,build){
  const u=cos(yaw),v=sin(yaw),width=abs(u)>.5?w:d,edge=(abs(u)>.5?d:w)*.5
  const panel=(t,y,l,h,color,out=.04)=>box(x+t*u+v*(edge+out/2),y,z-t*v+u*(edge+out/2),l,h,out,color,yaw)
  const mark=(t,y,l,h,text,ink,paper,out=.105)=>label(x+t*u+v*(edge+out),y,z-t*v+u*(edge+out),l,h,text,ink,paper,yaw)
  build(panel,mark,width)
 }

 function shutter(panel,x,width){
  panel(x,1.3,width+.25,2.6,ink,.085)
  panel(x,1.21,width,2.42,concrete,.095)
  panel(x,2.56,width+.42,.18,steel,.14)
  panel(x,2.56,width*.63,.08,cream,.155)
  panel(x,.18,width,.19,steel,.116)
  if(!low)for(let y=.4;y<2.4;y+=.28)panel(x,y,width,.025,steel,.105)
  for(let i=-1;i<=1;i++)panel(x+i*width*.29,1.57,width*.21,.37,glass,.125)
 }

 // Each base has a numbered vehicle depot. The coloured bands point
 // toward the two narrow exits through the long wall of garages.
 function depot(x,z,w,d,h,colour){
  const hub=x===0,team=z>0?0x1482b1:0xcf4026
  solid(x,z,w,d,h,hub?colour:teal)
  box(x,.34,z,w+.065,.68,d+.065,steel)
  box(x,h-.16,z,w+.24,.32,d+.24,ink)
  box(x,h-.02,z,w+.25,.08,d+.25,cream)
  for(const s of pair){
   facade(x,z,w,d,s>0?0:PI,(p,mark)=>{
    if(hub){
     p(0,1.46,7,2.89,steel,.052)
     p(0,1.54,6.8,2.51,cream,.065)
     mark(0,1.81,4.31,.74,'GALE RIDGE',ink)
     mark(0,1.02,3.35,.35,'WIND STATION',spruce)
     p(0,.52,6.42,.09,team,.092)
     for(const v of pair){
      p(v*2.85,1.58,.85,.1,team,.089)
      p(v*2.39,3,1.15,.22,ink,.23)
      p(v*2.39,2.96,.97,.072,cream,.245)
      if(!low)for(const j of pair)p(v*3.2,1.68+j*.88,.06,.06,steel,.089)
      shutter(p,v*5.61,3.55)
      mark(v*8.46,1.78,1.18,1.45,z>0?'A':'B',white)
      p(v*8.46,.71,1.22,.11,amber,.1)
      if(!low)for(let j=0;j<4;j++)p(v*(4.05+j),3.29,.88,.48,glass,.075)
     }
    }else{
     shutter(p,0,3.44)
     for(const v of pair){
      p(v*3.4,1.44,2.45,2.44,steel,.073)
      p(v*3.4,1.68,2.25,1.32,ink,.08)
      for(let j=-1;j<2;j++)p(v*3.4+j*.72,1.68,.64,1.1,glass,.09)
      p(v*3.4,2.09,2.12,.15,sky,.1)
      p(v*3.4,.74,2.25,.25,team,.1)
     }
    }
   })
   facade(x,z,w,d,s*PI/2,p=>{
    p(0,1.5,2.9,1.9,team)
    for(const v of pair)p(v*1.2,1.4,.17,2.8,amber,.08)
    p(0,1.6,1.6,.92,ink,.085)
    for(let j=0;j<4;j++)p(0,1.27+j*.21,1.38,.092,steel,.112)
   })
  }
 }

 // Bales of straw bound with green straps and cedar shipping pallets.
 // All tops are flush at one metre for unobstructed vaults.
 function lowCover(x,z,w,d,h){
  const straw=abs(x)>20,angle=w>d?0:PI*.5,l=Math.max(w,d),m=Math.min(w,d)
  const piece=(t,y,b,u,v,q,c)=>box(x+t*cos(angle)+b*sin(angle),y,z-t*sin(angle)+b*cos(angle),u,v,q,c,angle)
  solid(x,z,w,d,h,straw?0xe5ab42:oak)
  const n=Math.ceil(l/2)
  for(let i=0;i<n;i++){
   const t=l*((i+.5)/n-.5)
   for(const s of pair){
    const u=t+s*l/n*.32
    piece(u,.49,0,.105,.995,m+.042,straw?spruce:steel)
    if(!low)piece(u,.56,0,.16,.18,m+.074,straw?teal:ink)
   }
   if(i)piece(t-l/n*.5,.49,0,.036,.99,m+.023,straw?0xb47c2b:cedar)
  }
  for(let i=0;i<(low?2:5);i++){
   const y=(i+.45)/(low?2:5)
   piece(0,y,0,l+.012,straw?.037:.067,m+.012,straw?0xf9cf63:cedar)
  }
  if(!straw)for(const s of pair)piece(0,.15+s*.079,0,l+.025,.07,m+.019,timber)
 }

 function store(x,z,w,d,h,colour){
  solid(x,z,w,d,h,colour)
  box(x,.24,z,w+.055,.48,d+.055,timber)
  const rise=w*.31,slant=Math.atan(.62)
  // Enclose the gable beneath two sloped sheets and a capping ridge.
  for(let i=0;i<8;i++)box(x,h+rise*(i+.48)/8,z,w*(1-(i+.55)/8),rise/8+.02,d,colour)
  box(x,h+rise+.12,z,.31,.16,d+.37,cream)
  if(h===5){
   // A vented timber cupola on the old mills.
   const y=h+rise
   box(x,y+.44,z,1.31,1.35,1.31,cream)
   box(x,y+.68,z,1.35,.63,1.35,timber)
   if(!low)for(const v of pair)box(x,y+.68+.13*v,z,1.39,.075,1.39,cedar)
   cyl(x,y+1.57,z,.06,1.36,1.13,4,teal,PI/4)
   box(x,y+2.17,z,.066,.73,.066,ink)
   box(x+.25,y+2.42,z,.64,.34,.06,amber)
  }
  for(const s of pair){
   const angle=rot(axisZ,-s*slant)
   box(x+s*w/4,h+rise*.5,z,w*.59+.33,.23,d+.36,spruce,angle)
   if(!low)for(let k=-3;k<=3;k++)box(x+s*w/4,h+rise*.5+.115,z+k*d*.14,w*.59+.3,.07,.07,teal,angle)
   const end=z+s*(d/2+.065)
   for(const v of pair){
    box(x+v*(w/2-.07),h/2,end,.19,h,.155,cream)
    box(x+v*w/4,h+rise*.5,end+s*.13,w*.59+.32,.21,.115,cream,rot(axisZ,-v*slant))
    beam(x+v*1.35,.2,end+s*.07,x-v*1.35,2.77,end+s*.07,.118,.089,cream)
   }
   facade(x,z,w,d,s>0?0:PI,(p,mark)=>{
    p(0,1.48,3.18,2.96,cream,.055)
    p(0,1.43,2.88,2.86,timber,.075)
    for(const v of pair)p(.72*v,1.45,1.37,2.71,oak,.102)
    p(0,h,w,.19,cream,.14)
    p(0,h+rise*.4,.14,rise*.89,cream,.165)
    if(h===5)mark(0,3.57,2.86,.69,'MILL',cream)
   })
   facade(x,z,w,d,s*PI/2,p=>{
    p(0,h-.17,d,.19,cream,.08)
    if(!low)for(let i=1;i<d*2;i++)p(i*.5-d/2,h/2,.055,h-.1,cedar,.022)
    for(let i=-1;i<=1;i++){
     const t=i*d*.312
     p(t,1.83,1.7,1.69,cream,.056)
     p(t,1.83,1.45,1.48,glass,.066)
     p(t,2.24,1.45,.37,sky,.074)
     p(t,1.83,.08,1.65,cream,.085)
     p(t,1.86,1.62,.08,cream,.087)
     if(!low)p(t,1,1.83,.17,timber,.13)
    }
   })
  }
 }

 // The two observation galleries overlook the surveying pad. A pair of
 // windsocks always point the same way, even on opposite sides of the site.
 function sock(x,y,z){
  cyl(x,y+2.55,z,.054,.084,5.1,7,steel)
  cyl(x,y+5.1,z,.116,.116,.19,8,amber)
  for(const s of pair)beam(x,y+4.9,z,x+.69,y+4.9+s*.33,z,.037,.036,ink)
  const tilt=rot(axisZ,-1.72)
  for(let i=0;i<6;i++)cyl(x+.88+i*.39,y+4.86-i*.058,z,.3-i*.027,.327-i*.027,.401,10,i%2?white:red,tilt)
 }

 function station(x,z,w,d,h){
  const rotor=h===6,colour=rotor?teal:amber
  solid(x,z,w,d,h,colour)
  box(x,.35,z,w+.05,.7,d+.05,steel)
  box(x,h-.16,z,w+.19,.28,d+.19,ink)
  box(x,h-.035,z,w+.28,.116,d+.28,cream)
  box(x,h-2.03,z,w+.12,.14,d+.12,ink)
  for(const yaw of [0,PI,PI/2,-PI/2])facade(x,z,w,d,yaw,(p,mark,l)=>{
   p(0,h-1.11,l-.23,1.37,ink,.05)
   p(0,h-1.11,l-.44,1.13,glass,.056)
   p(0,h-.84,l-.44,.36,sky,.062)
   if(!low)p(0,h-1.51,l-.44,.073,teal,.068)
   for(let i=1,n=Math.ceil(l/1.53);i<n;i++)p(l*(i/n-.5),h-1.11,.115,1.23,ink,.085)
   for(const v of pair)p(v*(l*.5-.109),h*.5,.204,h-.16,steel,.091)
   if(rotor||l>6){
    shutter(p,-l*.181,2.91)
    const t=l*.265
    p(t,1.38,1.98,1.62,spruce,.055)
    mark(t,1.38,1.69,1.01,rotor?(x>0?'T2':'T1'):(x>0?'E':'W'),cream)
    if(rotor)mark(0,3.31,l*.6,.54,'SUBSTATION',white)
   }else{
    p(0,1.57,4.52,1.74,ink,.055)
    mark(0,1.65,3.67,.67,'SURVEY',cream)
    p(0,1.02,3.86,.07,amber,.075)
    if(!low)for(const v of pair)p(v*2.62,1.44,.15,2.74,cream,.071)
   }
  })
  if(rotor){
   turbine(x,h,z,17,x*.044)
   cyl(x,h+.22,z,1.65,1.72,.44,12,steel)
   cyl(x,h+.46,z,1.68,1.68,.09,12,amber)
  }else sock(x,h,z)
  if(!low)for(const v of pair){
   const u=x+v*(w*.5-.24)
   box(u,h+.68,z,.06,.06,d-.34,steel)
   for(let i=-1;i<=1;i++)box(u,h+.35,z+i*(d*.5-.17),.073,.7,.073,steel)
  }
 }

 function utility(x,z,w,d,h){
  const colour=w===4?amber:w===7?barn:teal
  solid(x,z,w,d,h,colour)
  box(x,.24,z,w+.038,.48,d+.038,steel)
  box(x,h-.18,z,w+.165,.35,d+.165,ink)
  box(x,h-.035,z,w+.198,.12,d+.198,cream)
  // Solar collectors on the service buildings, outside jump height.
  if(w>5){
   const a=rot(axisX,.22)
   for(const v of pair){
    box(x+v*w*.252,h+.4,z,w*.426,.16,2.6,steel,a)
    box(x+v*w*.252,h+.49,z,w*.39,.06,2.4,glass,a)
    if(!low)for(const j of [-1,0,1])box(x+v*w*.252+j*w*.1,h+.533,z,.045,.03,2.39,sky,a)
   }
  }
  for(const yaw of [0,PI,PI/2,-PI/2])facade(x,z,w,d,yaw,(p,mark,l)=>{
   for(const v of pair)p(v*(l*.5-.16),1.42,.144,2.84,steel,.085)
   if(l>=6){
    shutter(p,-l*.168,2.93)
    mark(l*.263,1.86,1.95,.49,w===7?'DEPOT':'POWER',cream,ink)
    p(l*.263,1.14,1.98,.49,ink,.067)
    if(!low)for(let j=-1;j<=1;j++)p(l*.263,1.14+j*.12,1.79,.068,steel,.088)
   }else{
    p(0,1.54,l-.95,1.49,ink,.043)
    for(let i=0;i<(low?3:6);i++)p(0,1+i*(low?.53:.21),l-1.19,.12,steel,.073)
    p(0,2.32,l-.79,.12,cream,.109)
   }
  })
 }

 function module(x,z,w,d,h,colour){
  if(h===1)lowCover(x,z,w,d,h)
  else if(abs(z)===Z-11)depot(x,z,w,d,h,colour)
  else if(h===6||abs(x)===10)station(x,z,w,d,h)
  else if(h>=4)store(x,z,w,d,h,w===5?barn:cedar)
  else utility(x,z,w,d,h)
 }

 // Each rotor has a stepped taper, a slim leading edge, hazard bands and
 // a cowled hub. Keep the lowest tip well above all reachable surfaces.
 function turbine(x,y,z,h,phase){
  const r=h/17,top=y+h
  cyl(x,y+h/2,z,.49*r,1.03*r,h,12,white)
  cyl(x,y+1.5*r,z,1.035*r,1.12*r,3*r,12,teal)
  cyl(x,y+3.1*r,z,1.028*r,1.055*r,.35*r,12,amber)
  box(x,top,z-1.1*r,1.94*r,1.84*r,4.78*r,cream)
  box(x,top-.52*r,z-1.12*r,2*r,.42*r,4.82*r,spruce)
  box(x,top+1.05*r,z-2.66*r,.26*r,.35*r,.26*r,red)
  const axle=rot(axisX,PI/2)
  cyl(x,top,z+1.42*r,.91*r,1.05*r,1.04*r,12,steel,axle)
  cyl(x,top,z+2.14*r,.26*r,.92*r,.88*r,12,amber,axle)
  for(let i=0;i<3;i++){
   const a=phase+i*2*PI/3,q=rot(axisZ,a)
   function part(t,u,w,l,color){
    box(x+(u*cos(a)-t*sin(a))*r,top+(u*sin(a)+t*cos(a))*r,z+1.54*r,w*r,l*r,.289*r,color,q)
   }
   part(1.38,0,.49,1.47,concrete)
   part(3.21,.19,1.05,2.5,white)
   part(6.08,.054,.78,3.32,white)
   part(8.66,-.08,.51,1.9,cream)
   part(10.27,-.11,.45,1.39,red)
  }
 }

 function fence(x,z,yaw,length){
  const u=cos(yaw),v=sin(yaw)
  const rail=(t,y,width,height,depth,color)=>box(x+t*u,y,z-t*v,width,height,depth,color,yaw)
  rail(0,.39,length,.78,.28,steel)
  rail(0,.77,length,.14,.33,concrete)
  rail(0,1.21,length,.34,.15,cedar)
  rail(0,2.1,length,.31,.15,cedar)
  rail(0,2.88,length,.24,.21,oak)
  for(let t=-length/2;t<=length/2;t+=4){
   rail(t,1.5,.26,3,.26,timber)
   if(!low)rail(t,2.76,.31,.18,.3,amber)
  }
 }

 function grove(x,z,height,gold){
  const r=height*.24
  box(x,height*.32,z,.43,height*.7,.43,timber)
  if(gold){
   const yellow=x*z>0
   box(x,height*.64,z,r*1.72,r*1.53,r*1.61,yellow?0xcb7521:0x53862b,x)
   box(x,height*.82,z,r*1.47,r*1.2,r*1.45,yellow?0xffbc2c:0xa7c638,z)
   if(!low)for(let j=0;j<4;j++){
    const a=x+j*PI/2
    box(x+cos(a)*r*.79,height*(.57+j*.053),z+sin(a)*r*.79,r*.93,r*.97,r*.96,yellow?0xf9a629:0x88af2e,a+.39)
   }
  }else{
   cyl(x,height*.55,z,.11,r,height*.68,7,0x195d51,x)
   cyl(x,height*.77,z,0,r*.78,height*.58,7,0x2d8461,z)
  }
 }

 function hills(){
  box(0,-1.06,0,290,2,290,0x85a946)
  // Vary the strata and profile at the skyline. Even the nearest toes
  // of these ridges stop beyond the four sides of the playable field.
  for(let i=0;i<32;i++){
   const yaw=i*PI/16,rad=122+noise()*12
   const x=cos(yaw)*rad,z=sin(yaw)*rad,h=18+noise()*37
   const slope=rot(axisY,-yaw).multiply(rot(axisX,(noise()-.5)*.66))
   cyl(x,h*.5-2,z,.42,28,h,6,i%2?0x425d6a:0x627681,slope)
   const tip=new Vector3(0,h*.379,0).applyQuaternion(slope)
   cyl(x+tip.x,h*.5-2+tip.y,z+tip.z,.54,7.44,h*.244,6,i%3?0xb5c6c5:0x94a9b5,slope)
   if(!low){
    cyl(x+sin(yaw)*12,h*.31-3,z-cos(yaw)*12,2,23,h*.62,5,0x33564f,yaw)
    cyl(x-cos(yaw)*16,h*.16,z-sin(yaw)*16,3,18,h*.5,5,0x285e4a,yaw)
   }
   const d=95+noise()*6
   cyl(cos(yaw)*d,2,sin(yaw)*d,4,21,6+noise()*18,8,i%2?0x4c8a4c:0x76ad46,yaw)
  }
  for(const s of pair){
   for(const t of pair){
    const count=low?9:22
    for(let i=0;i<count;i++){
     const a=(i/count-.5)*132+noise()*2,b=(62+noise()*12)*s
     grove(t>0?a:b,t>0?b:a,5+noise()*9,i%4===0)
    }
   }
   for(let i=-1;i<=1;i++)turbine(i*39+9*s,0,81*s,21+3*i,i+.54)
   if(!low)for(const t of pair){
    const x=62*s,z=t*31
    for(let i=-3;i<=3;i++)box(x+i*.82,1,z,1.44,2,33,i%2?0xe5ac41:0xf0cd69)
    for(let i=-4;i<=4;i++)cyl(x-3*s,1.61,z+i*3.63,.65,1.73,3.8,6,0x759d39,i)
   }
  }
 }

 function perimeter(){
  for(const s of pair){
   fence(0,s*(Z+.17),0,2*X)
   fence(s*(X+.17),0,PI/2,2*Z)
  }
  far()
  hills()
  far(false)
 }
 return {module,perimeter,finish}
}
