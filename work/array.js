import {Quaternion,Vector3} from 'three'
import {world} from './world.js'

// The planet stays fixed to the sky as the player moves. Project into the
// planet's local plane to draw the near and far halves of the rings in order.
const orbitSky=`
 varying vec3 v;
 uniform vec3 topColor,edge,lightColor,sunDir;

 float stars(vec3 p){
  vec3 cell=fract(floor(p)*vec3(.1031,.1030,.0973));
  cell+=dot(cell,cell.yxz+33.33);
  float intensity=fract((cell.x+cell.y)*cell.z);
  float d=length(fract(p)-.5);
  return smoothstep(.96,1.,intensity)*(1.-smoothstep(.0,.27,d));
 }

 void main(){
  vec3 n=normalize(v);
  vec3 c=mix(edge,topColor,smoothstep(.0,.70,sqrt(max(n.y,0.))));
  float sun=max(0.,dot(n,sunDir));
  c+=lightColor*(.18*pow(sun,36.)+.75*pow(sun,800.)+smoothstep(.9994,.9996,sun));
  c+=smoothstep(.04,.3,n.y)*(.7*stars(n*94.)+.4*stars(n*163.));
  vec3 pole=normalize(vec3(.44,.456,-1.));
  if(dot(n,pole)>.79){
   vec3 right=normalize(cross(pole,vec3(0.,1.,0.)));
   vec3 up=cross(right,pole);
   vec2 p=mat2(.94,-.342,.342,.94)*vec2(dot(n,right),dot(n,up))/.245;
   float r=length(p);
   float ring=length(vec2(p.x,p.y*4.6));
   c+=vec3(.032,.13,.42)*exp(-9.*abs(1.-r));
   if(r<1.){
    float z=sqrt(1.-r*r);
    float y=p.y+.17*z+.012*sin(9.*p.x+sin(22.*p.y));
    float bands=.37+.29*sin(15.*y)+.14*sin(37.*y)+.05*sin(92.*y);
    vec3 surface=mix(vec3(.028,.07,.45),vec3(.15,.83,1.),bands);
    float l=clamp(dot(vec3(p,z),vec3(-.72,.62,.34)),0.,1.);
    c=surface*(.13+.92*l)+vec3(.027,.01,.067);
    c+=vec3(.18,.67,1.)*pow(1.-z,3.);
   }
   if((r>=1.||p.y<0.)&&ring>1.18&&ring<2.08){
    float dust=ring<1.64?.69:ring<1.73?.05:ring<1.97?.45:.15;
    c=mix(c,vec3(.68,.6,1.),dust+.042*sin(55.*ring));
   }
  }
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`

// Lunar Array is a research station built around a circular landing apron.
export function arrayArt(scene,low,site){
 const {x:X,z:Z}=site
 const {solid,box,beam,cyl,label,glow,far,finish}=world(scene,low,{
  ...site,night:true,surface,skyShader:orbitSky,sky:0x03051d,horizon:0x986bbd,ground:0xf2f2ff,
  sun:0xfff0d8,light:[-60,54,18],fog:0x6359a0
 })
 const {abs,sin,cos,PI}=Math,sides=[-1,1]
 const ink=0x141933,steel=0x343959,alloy=0x7787ae,ceramic=0xeaf0ff,ice=0xaccbe8
 const glass=0x0c456e,cyan=0x48f5ff,amber=0xffac20,red=0xff4747,blue=0x2965d0

 function surface(c){
  let seed=318
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const rect=(x,z,w,d,color)=>{c.fillStyle=color;c.fillRect(x-w/2,z-d/2,w,d)}
  const ring=(r,width,color)=>{
   c.strokeStyle=color;c.lineWidth=width
   c.beginPath();c.arc(0,0,r,0,2*PI);c.stroke()
  }
  // Regolith, pockmarks and short streaks of exposed rock off the pads.
  rect(0,0,2*X+2,2*Z+2,'#787995cf')
  for(let i=0;i<1400;i++){
   const x=(rand()-.5)*2*X,z=(rand()-.5)*2*Z,r=.08+rand()**5*1.6
   c.fillStyle='#41426c33'
   c.beginPath();c.arc(x,z,r,0,2*PI);c.fill()
   rect(x,z+r,r,.14,'#eeeeff46')
  }
  // Bolt strips along the expansion joints of each service lane.
  function lane(x,z,size,length){
   rect(x,z,size,length,'#444a67')
   for(let i=-length/2;i<length/2;i+=4){
    rect(x,z+i+2,size-.25,3.88,i%8?'#939bb5':'#9da6c1')
    for(const s of sides)rect(x+s*(size/2-.65),z+i+.45,.46,.17,'#5f6b8b')
   }
   for(const s of sides)rect(x+s*(size/2-1.2),z,.17,length,'#ffd470')
  }
  for(const s of sides){
   for(const [x,z,w,d,h] of site.blocks){
    if(h<3)continue
    rect(s*x,s*z,w+1.6,d+1.6,'#515570')
    rect(s*x,s*z,w+1.3,d+1.3,'#999eb9')
   }
   rect(0,s*58,46,16,'#505773')
   for(let i=-21;i<=21;i+=3)rect(i,s*58,2.88,15.8,'#929ab6')
  }
  lane(0,0,16,128)
  for(const s of sides)lane(40*s,0,9,124)
  c.save();c.rotate(PI/2);lane(0,0,12,120);c.restore()
  // A pair of recessed cable channels run out to the transmitter towers.
  for(const s of sides){
   c.save();c.scale(s,s)
   for(let i=12;i<53;i+=4){
    rect(5,i+2,.98,3.98,'#434661')
    for(let j=0;j<11;j++)rect(5,i+.25+j*.34,.78,.13,'#767f99')
    rect(5,i,.8,.24,'#e1e3ff')
   }
   rect(14,26,19,1,'#515378')
   rect(14,26,19,.29,'#7beafb')
   for(let j=6;j<23;j+=2)rect(j,26,.27,1.04,'#939bba')
   c.restore()
  }
  ring(31,1.3,'#45476c88')
  for(const r of [30.44,31.56])ring(r,.13,'#d3d5ec')
  c.setLineDash([1,1.7]);ring(31,.25,'#ffc252');c.setLineDash([])
  ring(5.8,11.6,'#616987')
  ring(11,.8,'#2d3855');ring(10.55,.18,'#efffff');ring(8.7,.3,'#ffb938')
  ring(6.6,.15,'#afccf0')
  for(let i=0;i<48;i++){
   c.rotate(PI/24)
   rect(0,9.6,i%6?.16:.65,i%6?.45:1.08,i%6?'#e1efff':'#ffc95c')
  }
  for(const s of sides){
   rect(2*s,0,1.15,6,'#bcc7de')
   rect(0,59*s,45,.22,s>0?'#64e5ff':'#ff7765')
   for(let i=-20;i<=20;i+=2)rect(i,58.4*s,1.2,.51,'#f1f3ff')
  }
  rect(0,0,4,1.1,'#bcc7de')
 }

 // Lay out panels in metres from the middle of a wall. Even the deepest
 // trim stays within a handspan of the corresponding collision surface.
 function faces(x,z,w,d,draw){
  for(const side of sides)for(const end of [false,true]){
   const a=end?side*PI/2:side<0?PI:0
   const span=end?d:w,offset=(end?w:d)/2
   const px=u=>x+u*cos(a)+offset*sin(a),pz=u=>z-u*sin(a)+offset*cos(a)
   const panel=(u,y,l,h,col,t=.055)=>box(px(u),y,pz(u),l,h,t*2,col,a)
   const text=(u,y,l,h,name,col,bg=null)=>label(px(u)+.115*sin(a),y,pz(u)+.115*cos(a),l,h,name,col,bg,a)
   draw(span,panel,text,end,side)
  }
 }

 // Vaultable battery banks. Keep their tops level and the charge bars
 // visible from both approaches, including in the performance preset.
 function battery(x,z,w,d){
  solid(x,z,w,d,1,steel)
  box(x,.14,z,w+.04,.28,d+.04,ink)
  box(x,.936,z,w+.04,.15,d+.04,ice)
  const long=w>=d,span=Math.max(w,d)
  const n=Math.floor(span/2)
  for(let i=0;i<=n;i++){
   const k=(i/n-.5)*(span-.42)
   box(x+(long?k:0),.55,z+(long?0:k),long?.21:w+.13,.95,long?d+.13:.21,ink)
  }
  for(const s of sides){
   glow()
   box(x+(long?0:s*w/2),.59,z+(long?s*d/2:0),long?w-.6:.05,.18,long?.05:d-.6,cyan)
   glow(false)
   if(!low)box(x+(long?s*w/2:0),.57,z+(long?0:s*d/2),long?.05:w-.65,.32,long?d-.65:.05,amber)
  }
 }

 function hatch(panel,u,width){
  panel(u,1.35,width+.36,2.7,ink)
  panel(u,1.21,width,2.42,alloy,.065)
  panel(u,1.21,.085,2.42,ink,.078)
  for(const s of sides){
   panel(u+s*width*.24,1.72,width*.33,.37,glass,.08)
   if(!low)panel(u+s*width*.4,.47,.12,.6,amber,.08)
  }
  glow();panel(u,2.55,width*.68,.09,cyan,.084);glow(false)
 }

 function windows(panel,u,y,w,h){
  panel(u,y,w,h,ink)
  panel(u,y,w-.24,h-.21,glass,.065)
  glow();panel(u,y+h*.16,w-.24,.08,cyan,.073);glow(false)
  const count=Math.ceil(w/2)
  for(let i=1;i<count;i++)panel(u+w*(i/count-.5),y,.13,h,steel,.086)
 }

 function vent(panel,u,y,w){
  panel(u,y,w,.84,ink)
  if(!low)for(let k=-1;k<=1;k++)panel(u,y+k*.2,w-.22,.085,alloy,.072)
 }

 function hangar(x,z,w,d,h,colour){
  solid(x,z,w,d,h,colour)
  box(x,.38,z,w+.06,.76,d+.06,steel)
  box(x,h-.14,z,w+.08,.34,d+.08,ceramic)
  const home=z>0,lamp=home?cyan:0xff7255
  faces(x,z,w,d,(l,panel,text,end)=>{
   if(end){vent(panel,0,1.4,l-.55);return}
   hatch(panel,0,3.8)
   text(0,3.12,4,.72,'AIRLOCK',ceramic,ink)
   for(const s of sides){
    const u=s*5.9
    windows(panel,u,3,6,.86)
    text(u,1.73,5.1,1.36,home?'ALPHA':'BRAVO',ceramic)
    glow();panel(u,.75,5.8,.105,lamp,.081);glow(false)
    panel(s*9.02,1.89,.38,3.78,ice,.09)
   }
  })
  for(const s of sides){
   box(s*8.5,h+.4,z,.64,.8,.64,ink)
   glow();box(s*8.5,h+.96,z,.45,.32,.45,lamp);glow(false)
  }
 }

 // Four numbered hubs around the landing pad, then laboratories and
 // service buildings along the outer loops.
 function module(x,z,w,d,h,colour){
  if(h===1){battery(x,z,w,d);return}
  if(colour!=null){hangar(x,z,w,d,h,colour);return}
  const hub=(x===0||z===0)&&abs(x)+abs(z)===12,station=h>=6,store=h===3
  const code=x===12?'01':z===12?'02':x===-12?'03':'04'
  const stripe=hub?(x?blue:0xea5d25):station?amber:h===4?0x137591:0x5244b3
  const name=station?(h===7?'UPLINK':'RADAR'):h===4?'OXYGEN':w>d?'LAB':'HAB'
  solid(x,z,w,d,h,store?0xec7f16:ceramic)
  box(x,.28,z,w+.04,.56,d+.04,steel)
  box(x,h-.2,z,w+.04,.4,d+.04,ink)
  box(x,h-.046,z,w+.07,.16,d+.07,ice)
  if(!store)box(x,h-1.09,z,w+.045,1.35,d+.045,stripe)
  for(const a of sides)for(const b of sides){
   box(x+a*(w/2-.115),h/2,z+b*(d/2-.115),.35,h,.35,steel)
  }
  faces(x,z,w,d,(l,panel,text,end,side)=>{
   const long=end?d>w:w>=d
   if(store){
    if(long){
     panel(0,1.47,l-.78,1.89,steel)
     if(!low)for(let i=1;i<l-1;i++)panel(i-l/2,1.47,.11,1.9,alloy,.078)
     text(0,1.5,3.25,.78,'CARGO',ceramic,ink)
    }else{
     panel(0,1.5,l-.84,1.95,ink)
     text(0,1.5,Math.min(1.7,l-1),1.2,'O₂',amber)
    }
   }else if(hub){
    if(long){
     panel(-2.31,2.42,2.47,4.2,stripe,.058)
     text(-2.31,2.5,2.18,2.32,code,ceramic)
     windows(panel,1.41,3.87,4.15,1.09)
     vent(panel,1.41,1.24,4.13)
     if(!low){
      for(const k of [-.88,3.65])panel(k,1.79,.084,2.53,alloy)
      for(let i=0;i<4;i++)panel(-.32+.25*i,2.6,.15,.29,steel)
      panel(1.41,2.07,4.14,.051,alloy)
      panel(-2.31,.64,1.76,.11,ice,.077)
     }
    }else{
     hatch(panel,0,2.25)
     text(0,3.88,4,.96,x?'RELAY':'ORBIT',ceramic)
     for(const s of sides)panel(s*2.15,1.86,.24,2.63,alloy)
    }
   }else if(station){
    // Separate service deck and observation gallery under each dish.
    windows(panel,0,h-1.11,l-.96,1.02)
    panel(0,h-1.98,l-.53,.19,steel)
    if(long){
     hatch(panel,-l*.19,2.27)
     text(l*.22,1.9,l*.36,.86,name,ink)
     if(!low)vent(panel,l*.22,.95,l*.34)
    }else{
     text(0,h-2.8,l*.69,1.02,name,ink)
     vent(panel,0,1.22,l-1.58)
    }
    for(const s of sides){
     panel(s*(l/2-.45),h/2,.27,h-.29,amber,.091)
     if(!low){
      panel(s*(l/2-.7),h/2,.15,h-.36,steel,.086)
      for(let k=0;k<4;k++)panel(s*(l/2-.45),.51+k*.36,.27,.15,ink,.1)
     }
    }
   }else if(long){
    windows(panel,0,h-1.13,l-.99,1.02)
    if(l>=7){
     hatch(panel,-l*.19,2.22)
     text(l*.22,1.78,l*.36,.88,name,ink)
    }else vent(panel,0,1.24,l-.92)
   }else{
    if(side===1&&h>=5)hatch(panel,0,2.2)
    else vent(panel,0,1.28,l-.95)
    text(0,h-1.1,Math.min(4.5,l-.76),.87,name,ceramic)
   }
  })
  if(h===4){
   // Paired oxygen tanks on top of the life support buildings.
   for(const s of sides){
    const u=x+(w>d?1.32*s:0),v=z+(w>d?0:1.32*s)
    cyl(u,h+1.12,v,.91,.91,2.2,10,alloy)
    cyl(u,h+2.35,v,.54,.91,.32,10,ice)
    cyl(u,h+1.44,v,.935,.935,.48,10,0x1380a4)
    if(!low){
     cyl(u,h+2.62,v,.21,.21,.26,8,amber)
     cyl(u,h+.44,v,.95,.95,.21,10,ink)
    }
   }
  }else if(station)dish(x,h,z,h===7?4.7:3.7)
  else if(hub||h===5){
   const mx=x+w*.29,mz=z-d*.28
   box(mx,h+.28,mz,1.48,.56,1.37,alloy)
   box(mx,h+1.63,mz,.21,2.7,.21,steel)
   box(mx,h+2.35,mz,1.31,.14,.15,ice)
   glow();box(mx,h+3.06,mz,.23,.26,.23,red);glow(false)
   if(!low)box(x-w*.15,h+.21,z,2.36,.42,1.7,steel)
  }
 }

 function dish(x,y,z,r){
  const seg=low?10:16,up=new Vector3(0,1,0)
  const tilt=new Quaternion().setFromUnitVectors(up,new Vector3(x>0?-.64:.64,1,z>0?-.45:.45).normalize())
  const point=(u,v,w)=>new Vector3(u*r,v*r,w*r).applyQuaternion(tilt).add(new Vector3(x,y+1.04*r,z))
  function disc(v,top,bottom,h,col){
   const p=point(0,v,0)
   cyl(p.x,p.y,p.z,top*r,bottom*r,h*r,seg,col,tilt)
  }
  cyl(x,y+.13*r,z,.44*r,.58*r,.26*r,8,ink)
  cyl(x,y+.6*r,z,.18*r,.36*r,.83*r,8,alloy)
  cyl(x,y+.47*r,z,.32*r,.35*r,.105*r,8,amber)
  disc(.06,.53,.26,.23,steel)
  disc(.25,1,.53,.22,ceramic)
  disc(.365,1.015,1.015,.065,ink)
  glow();disc(.404,1.02,1.02,.024,cyan);glow(false)
  disc(.42,.93,.93,.03,ice)
  const tip=point(0,1.04,0)
  for(let i=0;i<4;i++){
   const a=PI*(i/2+.25),p=point(.88*sin(a),.42,.88*cos(a))
   beam(p.x,p.y,p.z,tip.x,tip.y,tip.z,.032*r,.032*r,ink)
  }
  disc(1,.095,.095,.19,amber)
  disc(1.13,.07,.07,.07,ink)
 }

 function rocket(x,z){
  const pad=0x5d5775
  cyl(x,1.5,z,10,12,3,10,pad)
  cyl(x,14,z,3.4,3.4,21,12,ceramic)
  cyl(x,9,z,3.5,3.5,4,12,amber)
  cyl(x,23,z,3.46,3.46,2,12,ink)
  cyl(x,27,z,1.9,3.4,5,12,ceramic)
  cyl(x,32,z,.18,1.9,5,12,red)
  for(const s of sides){
   const bx=x+4.4*s
   cyl(bx,10,z,1.5,1.5,13,8,ice)
   cyl(bx,16,z,1.55,1.55,1,8,ink)
   cyl(bx,18,z,.12,1.5,3,8,amber)
   label(x,18,z+3.46*s,4.4,1.83,'LUNA',ink,null,s>0?0:PI)
  }
  const tower=x+9
  box(tower,14,z,3.7,28,4,steel)
  for(let i=0;i<5;i++){
   box(tower,6*i+3,z,4.6,.68,5,amber)
   if(!low)for(const s of sides)beam(tower-1.6,i*6+3,z+s*2,tower+1.6,i*6+9,z+s*2,.4,.4,alloy)
  }
  box(tower-4,25,z,7,1.4,2,amber)
  glow();box(tower,28,z,1.6,.9,1.6,red);glow(false)
 }

 function solar(x,z){
  const sign=Math.sign(x)
  box(x,4.8,z,.8,9.6,.8,alloy)
  box(x,9.6,z,.9,.9,16,steel)
  const tilt=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),sign*.85)
  box(x,10,z,13,.44,16,ice,tilt)
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
   box(x+sign*(i*2.83-.22),10.19+i*3.22,z+j*5.25,4.08,.18,5,0x263985,tilt)
  }
 }

 function perimeter(){
  // Pressure barrier. Posts, recessed lamps and the top rail sit outside
  // the playable rectangle on all four sides.
  faces(0,0,2*X,2*Z,(length,panel,text,end,s)=>{
   if(end)box(s*(X+.3),1.5,0,.6,3,length,steel)
   else box(0,1.5,s*(Z+.3),length,3,.6,steel)
   // The wall face is at the boundary, with the fittings just inside.
   panel(0,1.25,length,1.72,alloy,.02)
   panel(0,2.88,length,.24,ice,.07)
   for(let u=-length/2+6;u<length/2;u+=12){
    panel(u,1.5,.9,3,ink,.1)
    glow();panel(u,2.22,.42,.71,cyan,.12);glow(false)
    if(!low)for(const i of sides){
     panel(u+3*i,1.25,4.6,1.45,steel,.038)
     panel(u+3*i,1.61,4.3,.12,ink,.051)
    }
   }
  })

  far()
  for(const s of sides){
   rocket(-41*s,s*(Z+17))
   dish(23*s,5,s*(Z+19),10)
   box(23*s,2.5,s*(Z+19),20,5,16,steel)
   for(let i=-2;i<=2;i++){
    if(i===0){
     const x=s*(X+23)
     cyl(x,4,0,13,15,8,12,alloy)
     cyl(x,9,0,13,13,2,12,ink)
     glow();cyl(x,9,0,13.13,13.13,.53,12,cyan);glow(false)
     cyl(x,12,0,10,13,4,12,ice)
     cyl(x,15,0,5,10,2,12,ceramic)
    }else if(!low||abs(i)===1)solar(s*(X+12),i*23)
   }
  }
  // The inner crater rim must clear even the furthest playable corner.
  // Minimum radius is (133 - 7) * .86 - 17, just beyond hypot(X, Z).
  for(let i=0;i<40;i++){
   const angle=i*PI/20,r=133+7*cos(11*angle),h=19+9*sin(7*angle)+4*cos(15*angle)
   const x=r*sin(angle),z=r*cos(angle)
   cyl(x,h/2-2,z,6,25,h,6,i%2?0x483e76:0x575886,angle)
   if(!low)cyl(x*.86,h*.26-1,z*.86,7,17,h*.52,6,0x483c68,angle+.3)
  }
  far(false)
 }
 return {module,perimeter,finish}
}
