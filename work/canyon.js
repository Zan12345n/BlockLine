import {world} from './world.js'

// The Copper Line crosses a dry creek above the central capture point.
// The two mine camps face each other across the trestle. Their routes
// match under a half turn, but each camp has a different skyline.
export function buildCanyon(scene,low=false){
 const {box,wall,solid,beam,cyl,label,far,finish}=world(scene,low,{
  x:46,z:50,ground:0xe9aa6e,sky:0x168fd1,horizon:0xffe6c6,
  sun:0xffdca2,fog:0xffd8b8,light:[-52,69,-32],surface:sand
 })
 const {PI,sin,cos}=Math
 const sides=[-1,1]
 const iron=0x323545,shadow=0x422f32,rust=0xa5482b,copper=0xc76539,clay=0xd97542
 const wood=0x8e5037,oak=0xba7545,board=0xe6a765,wheat=0xffcb70,cream=0xffe7b5
 const glass=0x296373,teal=0x087d82,aqua=0x20c3bd,yellow=0xffab13,red=0xda462b
 const rock=[0xad452f,0xcd5634,0xb64c2e,0xe37241,0xe98a4a,0xd3653d,0xf6a456]
 let state=90527
 const rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
 const dir=s=>s>0?0:PI
 const home=[[0,45],[-11,45],[11,45],[-24,45],[26,45],[-38,45],[38,45],[-2.35,40],[3.3,40]]
 const zones=[[0,0],[30,16],[-20,0],[13,-21],[-30,-16],[20,0],[-13,21]]
 const patrol=[[0,3.5],[-10,3.5],[15.5,4],[-24,3],[36,3]]
 // The rock chips and wheel ruts are painted into the ground texture.
 // They do not add geometry or disturb the edges of the objective circle.
 function sand(c){
  let seed=942
  const hash=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  for(let i=0;i<1400;i++){
   const x=hash()*92-46,z=hash()*100-50
   c.fillStyle=i%3?'rgba(130,92,80,.11)':'rgba(128,74,45,.21)'
   c.fillRect(x,z,.1+hash()*.64,.048+hash()*.15)
   if(i%7===0)c.fillRect(x-.1,z+.23,.15,.13)
  }
  for(const s of sides){
   c.save()
   c.scale(s,s)
   for(const a of [-1,1]){
    c.strokeStyle='rgba(113,64,35,.23)'
    c.lineWidth=.2
    for(const n of [-1,1]){
     const x=a*.87+n*.16
     c.beginPath()
     c.moveTo(x,50)
     c.lineTo(x,40)
     c.bezierCurveTo(x,36,x+9,34,x+9,24)
     c.lineTo(x+9,16)
     c.stroke()
    }
   }
   c.fillStyle='rgba(110,75,29,.28)'
   c.fillRect(-29.62,6,2.7,44)
   for(let i=0;i<700;i++){
    const x=-29.97+hash()*3.4,z=6+hash()*44
    c.fillStyle=i%2?'rgba(120,72,37,.3)':'rgba(89,78,61,.38)'
    c.fillRect(x,z,.08+hash()*.23,.08+hash()*.15)
   }
   c.restore()
  }
 }
 function foot(x,z,w,d){
  box(x,.008,z,w+.58,.012,d+.58,0xb26442)
  box(x,.015,z,w+.29,.008,d+.29,0x915138)
 }
 function cactus(x,y,z,h){
  const c=rnd()>.5?0x47855b:0x437653
  const t=h*.153
  box(x,y+h*.5,z,t,h,t,c)
  for(const s of sides){
   const f=.28+.25*rnd()
   box(x+s*t*.92,y+h*f,z,t*1.86,t*.8,t*.8,c)
   box(x+s*t*1.48,y+h*(f+.104),z,t*.8,h*.29,t*.8,c)
  }
  if(!low)box(x+.035,y+h+.04,z,t*.52,.14,t*.52,0xff7963)
 }
 function rockPile(x,z,w,d,h,playable=false){
  if(playable){wall(x,z,w,d,h);foot(x,z,w,d)}
  let y=0
  for(let i=0;i<5;i++){
   const height=[.26,.11,.34,.21,.08][i]*h
   const inset=playable?0:(i>1?.09:0)
   const size=1-inset+.027*rnd()
   box(x,y+height/2,z,w*size,height,d*size,rock[i])
   y+=height
  }
  // Bright sandstone lips with vertical fractures.
  for(const s of sides){
   box(x+s*w*.23,h*.57,z+s*d*.48,w*.35,h*.68,.12*(playable?1:7),rock[5])
   if(!low||!playable)box(x+s*w*.49,h*.46,z-s*d*.24,playable?.24:1.55,h*.78,d*.22,rock[2])
  }
 }
 // Flat-topped mesas frame the skyline. Narrow spires break up the gaps.
 far(true)
 for(let i=0;i<21;i++){
  const a=i*PI*2/21, r=92+rnd()*23,w=19+rnd()*21,h=22+rnd()*35
  const x=cos(a)*r,z=sin(a)*r
  box(x,h*.3,z,w*1.52,h*.6,w*1.3,0xad4f38,a)
  box(x,h*.72,z,w,h*.32,w*.97,0xce5834,a)
  box(x,h*.89,z,w*.98,h*.045,w*.95,0xe28249,a)
  box(x,h*.945,z,w*1.05,h*.08,w*.94,0xb95334,a)
  box(x,h*.99,z,w*1.05,h*.02,w*.99,0xf7a351,a)
  for(let n=0;n<3;n++){
   const dx=x+(rnd()-.5)*w*1.28,dz=z+(rnd()-.5)*w*1.28,k=h*(.68+rnd()*.6)
   box(dx,k*.5,dz,6,k,7,rock[n+1],a)
   box(dx,k,dz,6.12,1,7.05,rock[6],a)
  }
 }
 for(const s of sides){
  // Fences mark the playable edges even between boulders.
  for(let k=0;k<2;k++){
   const end=k?50.26:46.26
   for(let j=0;j<3;j++){
    const y=[.55,1.66,2.38][j],h=j?.26:1.1
    box(k?0:end*s,y,k?end*s:0,k?92.6:.39,h,k?.39:100.6,j?wood:0x9e4732)
   }
   for(let i=-48;i<=48;i+=6)box(k?i:end*s,1.4,k?end*s:i,.44,2.8,.44,oak)
  }
  for(const [x,z,w,d,h] of [[55,39,14,28,12],[55,17,14,15,7],[56,-5,18,17,18],
    [54,-22,14,14,6],[59,-45,22,25,16],[-23,58,27,13,16],[19,61,24,16,10]]){
   rockPile(s*x,s*z,w,d,h)
  }
  for(const [x,z,h] of [[47,44,5.4],[47.6,13,5.8],[47.2,-37,6.1],[-32,51.25,4.7],[48,29,5],[49,8,7],[47,-13,4],[32,52,5],[-6,54,5],[-43,52,6]])cactus(s*x,0,s*z,h)
  // Abandoned mine portals beyond the spawn fences.
  box(0,4.7,s*58,17,9.4,9,copper)
  box(0,3.6,s*53.34,8,7.2,.36,shadow)
  box(0,7.4,s*53,11,.6,.75,oak)
  for(const j of sides)box(j*4.4,3.7,s*53,.61,7.4,.74,wood)
  label(0,8.35,s*53.44,6,1.22,s===1?'MINE 04':'MINE 08',cream,iron,dir(-s))
 }
 far(false)
 // Long broken streaks of ochre in the sand, charcoal ballast and
 // recessed ore-cart tracks down the center lane.
 for(let i=0;i<(low?68:155);i++){
  const x=rnd()*88-44,z=rnd()*98-49
  box(x,.002+rnd()*.001,z,.3+rnd()*3,.004,.09+rnd()*.37,i%2?0xdf985a:0xf2bc7d,(rnd()-.5)*.6)
 }
 for(const s of sides){
  for(const x of [-29.1,-27.45]){
   box(x*s,.017,28*s,.09,.019,43,0x6f5850)
  }
  for(let n=0;n<32;n++)box(-28.27*s,.01,(7.3+n*1.34)*s,2.32,.012,.19,0x90614b)
 }

 // The arches are solid throughout their supports. The crowns, cables,
 // rooftops and railway deck all clear the highest playable jump.
 function arch(s){
  const z=s*32
  rockPile(-36*s,z,6,8,10.5,true)
  rockPile(-22*s,z,7,8,12.2,true)
  box(-29*s,10.7,z,15.2,2.76,6.5,0xd56333)
  box(-30*s,12.48,z,18,1.08,7.4,0xf28d4c)
  box(-27*s,13.47,z,6.8,1,6.1,0xea6937)
  box(-27.6*s,14.06,z,7.1,.29,5.6,0xffb565)
  for(const j of sides){
   box((-29.25+3.44*j)*s,8.42,z,3.2,2.04,7.35,rock[3])
   box((-29.25+3.93*j)*s,6.91,z,1.77,1.03,7.2,rock[2])
  }
  cactus(-35*s,13,z,2.3)
  box(-29.25*s,6.63,z,5.4,1.16,.22,wood)
  label(-29.25*s,6.63,z+s*.12,5.19,.97,'ORE PASS',cream,null,dir(s))
  for(const i of [-1,1])box((-29.25+1.9*i)*s,8,z,.09,2.9,.09,iron)
 }

 // Sheds have a different facade and roof plant depending on their use.
 function mill(x,z,w,d,h,color,trim,name){
  foot(x,z,w,d)
  solid(x,z,w,d,h,color)
  box(x,.39,z,w+.12,.78,d+.12,wood)
  box(x,h+.12,z,w+.59,.28,d+.61,iron)
  box(x,h-.16,z,w+.24,.25,d+.22,trim)
  for(const s of sides){
   const face=z+s*d/2,f=x+s*w/2
   const door=Math.min(w*.61,4.35)
   box(x,1.78,face+s*.043,door+.34,3.56,.14,shadow)
   box(x,1.66,face+s*.112,door,3.32,.07,0x53616a)
   if(!low)for(let k=1;k<=7;k++)box(x,k*.44,face+s*.152,door,.055,.05,iron)
   box(x,3.64,face+s*.14,door+.83,.24,.68,trim)
   label(x,h-.85,face+s*.06,w*.72,1.04,name,cream,shadow,dir(s))
   box(f+s*.055,h*.60,z,.15,1.88,d*.74,cream)
   box(f+s*.14,h*.60,z,.055,1.58,d*.71,glass)
   for(let i=-1;i<=1;i++)box(f+s*.18,h*.60,z+d*.19*i,.075,1.59,.094,board)
   box(f+s*.18,h*.6,z,.055,.108,d*.71,cream)
   for(const j of sides){
    box(x+j*w*.49,h/2,z+s*d*.49,.29,h,.3,trim)
    if(!low)box(x+j*w*.394,h/2,face+s*.07,.123,h,.117,wood)
   }
  }
 }
 function tower(x,z){
  for(const i of sides)for(const j of sides){
   box(x+i*1.94,8.97,z+j*1.94,.39,7.8,.39,wood)
   beam(x+i*1.94,5.3,z+j*1.94,x-i*1.94,11.86,z+j*1.94,.2,.2,oak)
   beam(x+i*1.94,5.3,z+j*1.94,x+i*1.94,11.86,z-j*1.94,.2,.2,oak)
  }
  box(x,12.01,z,6.32,.48,6.32,shadow)
  cyl(x,14.76,z,2.74,2.74,5.3,12,aqua,PI/12)
  for(const y of [12.4,17.1])cyl(x,y,z,2.8,2.8,.25,12,iron,PI/12)
  cyl(x,14.78,z,2.79,2.79,1.71,12,teal,PI/12)
  cyl(x,18.16,z,.29,3.34,1.82,12,red,PI/12)
  box(x,19.5,z,.34,1.17,.34,cream)
  for(const i of sides)label(x,14.8,z+i*2.83,3.5,1.15,'WATER',cream,null,dir(i))
  box(x+2.6,9.5,z-2.1,.39,8.5,.39,teal)
 }
 function windmill(x,z){
  const cy=14.85,b=z-.8
  for(const i of sides)for(const j of sides){
   beam(x+2.7*i,5.1,z+2.7*j,x+.54*i,cy,z+.54*j,.32,.32,shadow)
   beam(x+2.7*i,5.1,z+2.7*j,x-1.6*i,10.1,z+1.6*j,.18,.18,oak)
   beam(x+2.7*i,5.1,z+2.7*j,x+1.6*i,10.1,z-1.6*j,.18,.18,oak)
  }
  box(x,10.1,z,3.5,.28,3.5,rust)
  box(x,cy,z,.88,.88,2.72,iron)
  for(let i=0;i<12;i++){
   const a=PI*i/6,t=a+PI/6
   const ray=r=>[x+cos(a)*r,cy+sin(a)*r,b-.42]
   beam(...ray(.38),...ray(4.6),.14,.14,shadow)
   beam(...ray(4.38),x+cos(t)*4.38,cy+sin(t)*4.38,b-.42,.13,.13,iron)
   beam(...ray(2.4),...ray(4.99),1.08,.16,i%3?cream:red)
  }
  box(x,cy,b-.58,1.3,1.3,.47,red)
 }
 function vents(x,z,h){
  for(const s of sides){
   const height=s===1?7:4.7
   cyl(x+2*s,h+height*.5,z-.8,.73,1.1,height,8,rust)
   cyl(x+2*s,h+height*.78,z-.8,.84,.9,.91,8,cream)
   cyl(x+2*s,h+height,z-.8,.88,.88,.47,8,iron)
  }
  box(x,h+.65,z+1.4,4.6,1.19,2.46,0x677074)
  box(x,h+1.31,z+1.4,4.94,.2,2.68,cream)
 }
 function barricade(x,z,w,d,h=1.14){
  foot(x,z,w,d)
  solid(x,z,w,d,h,oak)
  box(x,h*.5,z,w+.055,.24,d+.055,wheat)
  box(x,h-.07,z,w+.045,.14,d+.045,wood)
  for(const s of sides)box(x+s*w*.41*(w>d),h*.5,z+s*d*.41*(d>w),w>d?.18:w+.09,h,w>d?d+.09:.18,iron)
 }
 function freight(x,z,w,d,h,paint,sign){
  foot(x,z,w,d)
  solid(x,z,w,d,h,paint)
  for(const j of sides){
   box(x,j===1?h-.12:.12,z,w+.1,.24,d+.09,wood)
   for(const k of sides)box(x+j*(w/2-.08),h/2,z+k*(d/2-.08),.24,h,.24,board)
   if(w>=4)label(x,h*.55,z+j*(d/2+.033),w*.67,h*.31,sign,cream,shadow,dir(j))
   else beam(x-w*.45,.18,z+j*(d/2+.05),x+w*.45,h-.18,z+j*(d/2+.05),.19,.14,board)
   if(!low){
    for(let i=-1;i<=1;i++)box(x+j*w*.29,h+.03,z+i*d*.35,.18,.06,d*.3,board)
    box(x+j*w*.29,h*.5,z+d*.50,.18,h,.12,oak)
    box(x+j*w*.29,h*.5,z-d*.50,.18,h,.12,oak)
   }
   const a=x+j*(w/2+.04)
   beam(a,.22,z-d*.46,a,h-.22,z+d*.46,.15,.15,board)
   beam(a,.22,z+d*.46,a,h-.22,z-d*.46,.15,.15,board)
  }
 }
 for(const s of sides){
  const paint=s>0?teal:red
  // Small gatehouses frame a clear exit to either flank.
  for(const j of sides){
   const x=j*8,z=s*39
   foot(x,z,4,5)
   solid(x,z,4,5,4.2,paint)
   box(x,4.25,z,4.5,.3,5.5,cream)
   box(x,2.3,z,4.08,1.29,5.08,glass)
   for(const k of sides)box(x+k*1.96,2.14,z,.16,4.2,.13,board)
   for(const k of sides){
    const face=x+k*2.08
    box(face,2.86,z,.065,.13,5,cream)
    box(face,1.7,z,.08,.17,5,wood)
    for(const off of [-2.4,-1.15,1.15,2.4])box(face,2.31,z+off,.09,1.19,.12,board)
    label(face+k*.07,.95,z,3.8,1,s===1?'ALPHA':'BRAVO',cream,null,k*PI*.5)
    box(face,3.9,z,.11,.14,5,board)
   }
   box(x,5.07,z,.14,1.61,.14,iron)
   box(x+.62,5.48,z,1.27,.63,.1,paint)
   label(x,1.18,z+s*2.56,2.6,.79,s===1?'ALPHA':'BRAVO',cream,null,dir(s))
  }
  arch(s)
  barricade(-43*s,34*s,4.5,1.3)
  mill(28*s,34*s,11,8,5.33,s>0?red:teal,board,'DEPOT')
  vents(28*s,34*s,5.33)
  freight(40*s,36*s,4,5,2.46,copper,'ORE')
  barricade(17*s,32*s,6,1.3)
  freight(1.5*s,29*s,7,3.2,2.48,paint,'RED CANYON')
  barricade(-12*s,26*s,6,1.05)
  mill(-22*s,15*s,10,10,5.4,s>0?0xe7be77:0xdf5b39,wood,s>0?'PUMP HOUSE':'WIND FARM')
  if(s>0)tower(-22,15)
  else windmill(22,-15)
  mill(19*s,18.5*s,11,12,6.1,s>0?0xb0402b:wood,board,'COPPER MILL')
  vents(19*s,18.5*s,6.1)
  rockPile(-41*s,22.5*s,10,7,6.45,true)
  rockPile(40*s,21*s,9,10,8.65,true)
  cactus(-40*s,6.45,22*s,2.2)
  cactus(39*s,8.65,23*s,3.1)
  freight(-6.5*s,17*s,5,8,3.25,wood,'TIMBER')
  barricade(5.6*s,19*s,6.5,1.6)
  barricade(-30*s,23*s,2.2,5)
  barricade(31*s,23*s,1.6,6)
  barricade(-14*s,7*s,5,1.5)
  freight(11*s,7.6*s,4.5,4.5,3.6,paint,'C-17')
  mill(-33*s,11.5*s,6.5,6.5,5.33,wood,board,'TOOLS')
  barricade(33*s,10*s,7,1.75)
  barricade(-2.6*s,8*s,5.6,1.6)
  rockPile(44*s,0,6,10,9.45,true)
  barricade(21*s,5.5*s,5.5,1.2)
 }
 // Trestle pier bases are stone up to the timberwork at six metres.
 // The lower deck is a single unbroken landmark across the whole valley.
 for(const x of [-29,-8,8,29]){
  foot(x,0,4,4.6)
  solid(x,0,4,4.6,5.96,0x94503c)
  box(x,1.1,0,4.14,.34,4.71,0xe0a377)
  box(x,5.83,0,4.43,.34,4.98,0xcd8156)
  for(const j of sides){
   label(x,3.25,j*2.32,2.3,1.86,Math.abs(x)===8?'07':'09',cream,iron,dir(j))
   for(const i of sides){
    box(x+1.57*i,7.65,j*1.73,.46,3.6,.46,wood)
    beam(x+1.48*i,6.15,j*1.7,x+5.73*i,9.5,j*1.7,.41,.42,oak)
    beam(x+1.48*i,6.15,j*1.7,x-1.48*i,9.5,j*1.7,.27,.25,oak)
   }
  }
 }
 box(0,9.69,0,96,.68,4.8,shadow)
 for(const j of sides){
  box(0,9.73,j*2.38,96,.41,.14,rust)
  box(0,10.21,j,96,.29,.21,iron)
  box(0,10.97,j*2.14,96,.09,.12,yellow)
  for(let i=-46;i<=46;i+=4)box(i,10.52,j*2.14,.12,1.1,.12,wood)
  for(const x of [-37.5,-18.5,0,18.5,37.5]){
   const w=x===0?10:7.7
   box(x,9.29,2.5*j,w,1.32,.23,wood)
   label(x,9.3,j*2.64,w-.18,1.14,x===0?'COPPER LINE':'RED CANYON',cream,x===0?teal:rust,dir(j))
  }
 }
 // A stationary ore train, yellow engine on the highest span.
 for(const [x,paint,top] of [[-21,teal,3.1],[-9,rust,2.85],[3,yellow,2.58],[15,teal,2.85]]){
  box(x,11.03,0,11.96,.5,2.97,iron)
  box(x,11.27+top/2,0,10.9,top,2.92,paint)
  for(const j of sides){
   for(const t of [-4,-2.46,2.46,4])box(x+t,10.68,j*1.25,1.16,.7,.42,shadow)
   if(paint===yellow){
    box(x,12.48,j*1.47,11,.31,.05,red)
    label(x+1.5,13.16,j*1.49,3.46,.82,'RC  04',iron,null,dir(j))
    for(let i=0;i<6;i++)box(6+i*.3,13.15,j*1.49,.14,.82,.08,iron)
    for(const x0 of [-.69,1,2.69])box(x0,15.23,j*1.56,.16,1.08,.12,yellow)
    box(1,15.69,j*1.51,4,.09,.19,cream)
   }else{
    for(let i=-5;i<=5;i+=2)box(x+i,11.27+top/2,j*1.5,.15,top,.18,wood)
    label(x,11.27+top/2,j*1.62,3.36,1.6,'RC',cream,iron,dir(j))
    box(x,11.4,j*1.55,11.12,.13,.17,cream)
   }
  }
  if(paint!==yellow)box(x,11.29+top,0,11.16,.26,3.26,iron)
 }
 box(1,14.88,0,3.77,2.18,2.98,yellow)
 box(1,15.23,0,3.79,1.03,3.04,iron)
 box(1,16.01,0,4.27,.32,3.43,red)
 cyl(6.72,14.54,0,.47,.36,1.76,8,iron)
 cyl(6.72,15.46,0,.62,.62,.29,8,shadow)
 // Poles anchored on the pump house and ore pass meet the mine fence.
 for(const s of sides){
  const poles=[[-25,15,5.3,14],[-25,32,13.83,16.3],[-25,50.25,0,13]]
  for(let n=0;n<poles.length;n++){
   const [px,pz,base,top]=poles[n],x=px*s,z=pz*s
   box(x,(top+base)/2,z,.2,top-base,.2,wood)
   box(x,top-.27,z,2.55,.16,.17,oak)
   for(const i of sides){
    box(x+i*.93,top-.06,z,.14,.31,.14,aqua)
    if(!n)continue
    const [ox,oz,,oh]=poles[n-1]
    const midX=(x+ox*s)*.5+i*.93,midZ=(z+oz*s)*.5,midY=(top+oh)*.5-.95
    beam(x+i*.93,top,z,midX,midY,midZ,.052,.052,iron)
    beam(midX,midY,midZ,ox*s+i*.93,oh,oz*s,.052,.052,iron)
   }
  }
 }
 return finish(home,zones,patrol)
}
