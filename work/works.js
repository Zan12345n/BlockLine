import {world} from './world.js'

// A rail-served casting yard at sundown. The two furnace towers and the
// overhead ladle crane are visible from either end of the rolling mill.
export function worksArt(scene,low,site){
 const {x:X,z:Z}=site
 const {box,beam,cyl,solid,label,far,glow,finish}=world(scene,low,{
  ...site,night:true,surface,ground:0x9b9795,sky:0x3a416e,horizon:0xffae72,
  fog:0xe79878,sun:0xffbd83,light:[39,33,-51]
 })
 const {abs,PI}=Math,sides=[-1,1]
 const coal=0x202534,iron=0x374155,steel=0x566981,zinc=0x929fb0,concrete=0xa69b91
 const brick=0xab492e,rust=0x873c2b,red=0xe55027,amber=0xffac20,cream=0xffebbc
 const fire=0xff6023,hot=0xffb534,white=0xffefb3,glass=0x87e6f4
 const face=s=>s>0?0:PI

 // Expansion joints, tire marks and inset rails are baked into the concrete.
 // The two sidings run clear of every building along the outer flanks.
 function surface(c){
  let seed=324
  const hash=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  function patch(x,z,w,d,color){
   c.fillStyle=color;c.fillRect(x,z,w,d)
  }
  for(let x=-X;x<X;x+=4)for(let z=-Z;z<Z;z+=4){
   patch(x,z,4,4,'rgba(29,22,32,'+(.03+hash()*.135)+')')
   patch(x,z,4,.09,'#2019294d');patch(x,z,.09,4,'#2019294d')
  }
  for(let i=0;i<1800;i++){
   const x=hash()*X*2-X,z=hash()*Z*2-Z
   patch(x,z,.15+hash()*.88,.04+hash()*.16,i%3?'#120f241c':'#fee4c826')
  }
  for(const s of sides){
   c.save();c.scale(s,s)
   patch(48,-Z,7,2*Z,'#31293399')
   for(let z=-Z;z<Z;z+=1.2)patch(49.5,z,4,.34,'#32262ce6')
   for(const i of sides){
    const x=51.5+i*1.12
    patch(x-.23,-Z,.46,2*Z,'#212033');patch(x-.09,-Z,.18,2*Z,'#dad9d7')
    // Exit markings line up with the narrow gates at each base.
    patch(i*10.25-.82,44,1.64,14,'#41384370')
    for(let n=0;n<3;n++){
     c.beginPath()
     c.moveTo(i*10.25-.7,53+n*1.8);c.lineTo(i*10.25,52.4+n*1.8);c.lineTo(i*10.25+.7,53+n*1.8)
     c.strokeStyle='#ffcb53';c.lineWidth=.25;c.stroke()
    }
    for(const delta of [-.47,.47]){
     c.beginPath();c.moveTo(i*9+delta,59);c.bezierCurveTo(i*9+delta,36,i*41+delta,44,i*41+delta,10)
     c.strokeStyle='#281e2d33';c.lineWidth=.26;c.stroke()
    }
   }
   for(let z=-Z;z<Z;z+=3)patch(47.6,z,.24,2.1,'#ffb241')
   // The crane's transfer path has a recessed grate and painted safe line.
   patch(-X,2.35,X*2,.24,'#fbd287')
   patch(-X,2.82,X*2,.61,'#2c303c')
   for(let x=-X;x<X;x+=.36)patch(x,2.82,.16,.61,'#747681')
   for(let i=-5;i<5;i++){
    patch(i,8,.64,.2,'#eeaa47')
    patch(10.5,i,.2,.64,'#eeaa47')
   }
   // Keep the transfer apron clear under the crane. Short yellow chevrons
   // lead away from the casting line in both directions.
   for(let j=0;j<2;j++){
    const x=13+j*23
    patch(x,3.8,9,.93,'#392c2bdd')
    for(let n=0;n<9;n++){
     c.beginPath();c.moveTo(x+n+.22,3.88);c.lineTo(x+n+.76,4.65)
     c.lineWidth=.39;c.strokeStyle='#ffbb41';c.stroke()
    }
   }
   for(const x of [-10.5,10.5]){
    patch(x-.11,6,.22,14,'#efe5cdbb')
    patch(x+Math.sign(x)*2.6-.11,6,.22,14,'#efe5cdbb')
   }
   // Amber light bouncing from the furnace doors.
   for(const [x,z,r] of [[8,6,9],[27,33,10],[0,0,6],[33,4,9]]){
    const g=c.createRadialGradient(x,z,0,x,z,r)
    g.addColorStop(0,'#ff7321d0');g.addColorStop(1,'#ff602300')
    patch(x-r,z-r,2*r,2*r,g)
   }
   c.restore()
  }
 }

 // Place trim on either axis of a facade; positive u runs to the viewer's right.
 function facade(x,z,depth,alongZ,s){
  const pos=(u,y,v)=>alongZ?[x+s*(depth/2+v),y,z-s*u]:[x+s*u,y,z+s*(depth/2+v)]
  const panel=(u,y,w,h,col,v=.045,t=.06)=>box(...pos(u,y,v),alongZ?t:w,h,alongZ?w:t,col)
  const mark=(u,y,w,h,word,ink=cream,bg=coal,v=.1)=>label(...pos(u,y,v),w,h,word,ink,bg,alongZ?s*PI/2:face(s))
  return {pos,panel,mark}
 }
 // Wire-banded billets of steel, with hot edges on freshly cast stock.
 function billets(x,z,w,d,h){
  const long=d>w,L=long?d:w,b=long?w:d
  const hotSteel=L>=9
  solid(x,z,w,d,h,hotSteel?brick:steel)
  for(const y of [.14,.48,.8])box(x,y,z,w+.035,.075,d+.035,coal)
  for(const s of sides){
   const f=facade(x,z,b,long,s)
   glow(hotSteel)
   f.panel(0,.64,L-.2,.17,hotSteel?fire:amber)
   glow(false)
   if(!low){
    const end=facade(x,z,L,!long,s)
    for(let i=1;i<Math.round(b*2);i++)end.panel(i*.5-b/2,.51,.04,.89,coal)
   }
   const u=s*L*.34
   box(x+(long?0:u),.505,z+(long?u:0),long?w+.19:.24,1.02,long?.24:d+.19,iron)
  }
  if(!low)for(let i=1;i<b*2;i++){
   const v=i*.5-b/2
   box(x+(long?v:0),1,z+(long?0:v),long?.045:w,.012,long?d:.045,iron)
  }
 }

 // Freight boxes have flush roofs for a clean parkour silhouette.
 function freight(x,z,w,d,h){
  const long=d>w,L=long?d:w,b=long?w:d
  const paint=w===10?(x*z>0?0x286b78:red):amber
  solid(x,z,w,d,h,paint)
  for(const y of [.12,h-.10])box(x,y,z,w+.08,.24,d+.08,iron)
  if(!low)for(let i=1;i<L*2;i++){
   const u=i*.5-L*.5
   box(x+(long?0:u),h+.024,z+(long?u:0),long?w-.38:.18,.034,long?.18:d-.38,steel)
  }
  for(const s of sides){
   const {panel,mark}=facade(x,z,b,long,s)
   for(const j of sides){
    panel(j*(L/2-.13),1.5,.27,3,steel)
    if(!low)for(let i=0;i<4;i++)panel(j*(L/2-.6-.37*i),1.5,.145,2.72,iron)
   }
   mark(0,1.5,L*.44,.97,'IW   /   '+(x*z>0?'42':'18'),cream,iron)
   const end=facade(x,z,L,!long,s)
   end.panel(0,1.5,.07,2.52,coal)
   for(const j of sides){
    end.panel(j*b*.29,1.5,.105,2.6,zinc)
    if(!low)end.panel(j*b*.22,1.24,.44,.12,coal,.079)
   }
  }
 }

 function dispatch(x,z,w,d,h,colour){
  solid(x,z,w,d,h,colour)
  box(x,.49,z,w+.055,.98,d+.055,concrete)
  box(x,h-.14,z,w+.17,.32,d+.18,coal)
  const team=z>0?'ALPHA':'BRAVO'
  for(const s of sides){
   const {panel,mark}=facade(x,z,d,false,s)
   panel(0,1.96,9,3.56,iron)
   panel(0,2.1,8.52,2.52,colour,.08)
   mark(0,2.1,5.75,1.38,team,0xffffff,null,.12)
   for(const i of sides){
    panel(6.7*i,1.58,3.58,3.16,coal)
    panel(6.7*i,1.54,3.22,3.08,steel,.078)
    if(!low)for(let n=1;n<9;n++)panel(6.7*i,n*.33,3.18,.047,iron,.12)
    panel(6.7*i,3.24,3.73,.19,amber,.088)
    glow();panel(6.7*i,3.45,2.26,.12,white);glow(false)
    for(let n=0;n<3;n++){
     const u=(3.3+n*.28)*i
     panel(u,2.1,.13,.86,cream,.113)
    }
    panel(9.1*i,1.87,.39,3.74,coal)
    if(!low)for(let n=0;n<7;n++)panel(9.1*i,.31+n*.51,.39,.19,amber,.08)
   }
   const side=facade(x,z,w,true,s)
   side.panel(0,1.87,2.83,1.35,iron)
   side.mark(0,1.87,1.66,.94,team[0])
   panel(0,.37,8.27,.15,amber,.093)
   glow();panel(0,3.5,8.3,.09,z>0?glass:fire,.09);glow(false)
  }
 }

 function hall(x,z,w,d,h){
  const long=d>w,L=long?d:w,b=long?w:d
  const mill=h>=7||abs(x)===33
  const cold=abs(x)===22||abs(x)===43||abs(x)===19
  solid(x,z,w,d,h,mill?rust:cold?0x39657c:brick)
  box(x,.33,z,w+.05,.66,d+.05,concrete)
  box(x,h-.11,z,w+.22,.26,d+.22,iron)
  const name=mill?(h===8?'BLAST':h===7?'CASTING':'ROLLING'):cold?'COOLING':abs(x)===15?'KILN':'MILL'
  for(const s of sides){
   const {panel,mark,pos}=facade(x,z,b,long,s)
   const n=Math.max(2,Math.round(L/4)),span=(L-.35)/n
   // Glazed high bays with iron trusses and hot furnace mouths below.
   if(h>=5){
    panel(0,h-1.42,L-.25,1.99,iron)
    glow()
    panel(0,h-1.47,L-.63,1.49,cold?glass:mill?hot:fire,.079)
    if(!low&&!cold)panel(0,h-1.95,L-.66,.49,white,.11)
    glow(false)
    panel(0,h-1.56,L-.5,.094,iron,.13)
    for(let i=0;i<(low?n:n*4);i++){
     const u=(i+.5)*(L-.35)/(low?n:n*4)-(L-.35)/2
     panel(u,h-1.45,.09,1.59,iron,.126)
    }
   }
   const roof=h>=5?h-2.51:h-.4
   for(let i=0;i<=n;i++){
    const u=i*span-(L-.35)*.5
    panel(u,h*.5,.34,h,iron,.09,.19)
    if(!low)panel(u,h*.5,.12,h-.36,steel,.19)
    if(i===n)continue
    const a=u+span*.5
    if(mill&&i%2===0){
     panel(a,roof*.48,span-.49,roof*.9,coal)
     glow();panel(a,roof*.45,span-.87,roof*.57,fire,.079)
     panel(a,roof*.32,span-.88,roof*.29,hot,.112)
     glow(false)
     for(let k=1;k<=4;k++)panel(a,roof*(.18+k*.14),span-.66,.16,iron,.15)
    }else if(cold||i%2){
     panel(a,roof*.57,span-.53,roof*.69,steel)
     beam(...pos(u+.2,.43,.09),...pos(u+span-.2,roof-.18,.09),.15,.15,iron)
     if(!low)beam(...pos(u+.2,roof-.18,.09),...pos(u+span-.2,.43,.09),.15,.15,iron)
    }else{
     panel(a,roof*.5,span-.4,roof,iron)
     panel(a,roof*.46,span-.72,roof*.92,steel,.08)
     if(!low)for(let k=1;k<7;k++)panel(a,k*roof*.127,span-.72,.054,coal,.12)
    }
   }
   if(L>7)mark(0,roof-.57,Math.min(4.5,L*.52),.92,name,cream,coal,.255)
   const end=facade(x,z,L,!long,s)
   const y=h-.88
   end.panel(0,1.34,b*.74,2.68,coal)
   end.panel(0,1.29,b*.68,2.58,steel,.08)
   if(!low)for(let j=1;j<=6;j++)end.panel(0,j*.36,b*.68,.05,iron,.114)
   end.panel(0,2.72,b*.81,.18,amber,.088)
   end.mark(0,y,b*.88,1.02,name)
   if(h>5)end.mark(0,y-1.69,1.47,1.6,(x>0?'0':'1')+h,cream,null)
   if(!low){
    for(const i of sides){
     end.panel(i*b*.43,1.37,.19,2.74,coal)
     for(let k=0;k<4;k++)end.panel(i*b*.43,.33+k*.58,.2,.23,amber,.09)
    }
    glow();end.panel(0,2.81,b*.41,.085,white,.08);glow(false)
   }
  }
  if(h===8)furnace(x,h,z)
  else if(h===5||abs(x)===15){
   box(x,h+.56,z,w-.78,1.12,d-.9,steel)
   box(x,h+1.16,z,w-.48,.18,d-.62,zinc)
   for(const j of sides){
    const {panel}=facade(x,z,b-.78,long,j)
    panel(0,h+.53,L-1.42,.82,coal)
    if(!low)for(let i=0;i<4;i++)panel(0,h+.2+i*.19,L-1.43,.071,zinc,.083)
   }
  }
 }

 function module(x,z,w,d,h,colour){
  if(h===1)billets(x,z,w,d,h)
  else if(h===3)freight(x,z,w,d,h)
  else if(x===0)dispatch(x,z,w,d,h,colour)
  else hall(x,z,w,d,h)
 }

 // Blast furnace with an angular top, bustle pipes and two service decks.
 function furnace(x,y,z){
  const n=low?8:12
  cyl(x,y+3,z,3.3,2.4,6,n,iron)
  cyl(x,y+8,z,1.35,3.3,4,n,brick)
  cyl(x,y+11,z,1.38,1.38,2,n,coal)
  for(const h of [2.4,5.7,10]){
   const r=h===10?1.5:3.37
   cyl(x,y+h,z,r,r,.41,n,coal)
   glow();cyl(x,y+h+.28,z,r,r,.19,n,fire);glow(false)
  }
  for(const s of sides){
   const f=z+s*4
   cyl(x,y+6.32,f,.8,.82,12.64,n,steel)
   cyl(x,y+11.7,f,.86,.86,.64,n,amber)
   beam(x,y+12.65,f,x,y+12,z,.95,.95,steel)
   for(const i of sides){
    const u=x+i*3.13
    box(u,y+5,f,.28,10,.28,iron)
    if(!low)beam(u,y+1,f,u,y+9.87,z-s*4,.23,.23,amber)
   }
  }
  for(const h of [1,9.3]){
   box(x,y+h,z,7.27,.3,10.4,steel)
   for(const s of sides){
    box(x+s*3.52,y+h+.88,z,.09,.13,10.4,amber)
    box(x,y+h+.88,z+s*5.13,7.1,.13,.09,amber)
    for(let i=-2;i<=2;i++)box(x+s*3.52,y+h+.42,z+i*2.56,.092,.89,.092,amber)
   }
  }
  for(const s of sides){
   box(x,y+5,z+s*4.83,6.53,1.83,.24,iron)
   label(x,y+5,z+4.98*s,4,1.4,x>0?'BF 01':'BF 02',cream,coal,face(s))
  }
 }

 // The crane rests on the long bays at x = ±8 and ±33. Its lowest
 // suspended piece clears seven metres above the objective.
 function crane(){
  for(const x of [-33,-8,8,33]){
   const y=abs(x)===33?6:7
   box(x,10.1,0,3.9,.45,3.72,coal)
   for(const s of sides)for(const i of sides){
    const a=x+s*1.52,z=i*1.44
    box(a,(10+y)/2,z,.33,10-y,.33,amber)
    if(!low)beam(a,y,z,x-s*1.52,10,z,.19,.19,iron)
   }
  }
  for(const s of sides){
   const z=s*1.3
   box(0,10.72,z,70,.84,.56,amber)
   box(0,11.16,z,70,.12,.74,iron)
   box(0,13.43,z,70,.45,.43,amber)
   for(let i=-17;i<17;i++){
    const a=i%2?11.2:13.3,b=i%2?13.3:11.2
    beam(i*2,a,z,i*2+2,b,z,.25,.25,amber)
   }
   for(let i=-32;i<=32;i+=8){
    box(i,12.2,z,.33,2.43,.36,amber)
    glow();box(i,10.25,z,2.2,.12,.4,white);glow(false)
   }
   box(0,12.25,s*1.61,11.96,2.5,.25,coal)
   label(0,12.25,s*1.75,11.52,2.25,'IRON  WORKS',amber,coal,face(s))
   for(const i of sides){
    box(6.6*i,12.25,s*1.61,1.1,2.5,.25,red)
    if(!low)label(6.6*i,12.25,s*1.75,1,1.61,'///',cream,red,face(s))
   }
   // Lit control cab and the traversing trolley.
   const x=s*19
   box(x,10.35,0,4,.83,3,steel)
   box(x,8.52,0,2.91,2.97,2.58,amber)
   glow();box(x,8.77,0,2.98,1.38,2.63,glass);glow(false)
   box(x,7.19,0,3.16,.33,2.86,iron)
   for(const i of sides){
    for(const j of sides)box(x+1.41*i,8.77,j*1.27,.18,1.62,.18,iron)
    box(x,8.77,i*1.32,.13,1.66,.08,iron)
    if(!low)label(x,7.71,i*1.31,1.98,.49,'///',coal,amber,face(i))
   }
  }
  box(0,10.74,0,5,.5,2.5,coal)
  for(const s of sides)box(2.07*s,9.63,0,.24,2.23,.29,steel)
  cyl(0,8.3,0,1.97,1.44,2.32,12,rust)
  cyl(0,7.37,0,1.59,1.56,.31,12,iron)
  cyl(0,8.43,0,2.22,2.22,.42,12,iron)
  glow()
  cyl(0,9.46,0,2.02,2.02,.29,12,fire)
  cyl(0,9.64,0,1.78,1.86,.13,12,white)
  for(const s of sides){
   box(0,9,s*1.99,.53,.95,.15,hot)
   box(.17,8.06,s*2.24,.19,1.48,.08,fire)
   if(!low)for(let i=0;i<9;i++){
    const u=Math.sin(i*7+s)
    box(u*.55,6.84+u*.36+i*.13,s*(2.44+u*.14),.054,.16,.054,hot)
   }
  }
  glow(false)
 }

 function stack(x,z,y,h){
  const n=low?7:10
  cyl(x,y+h*.5,z,1.13,2.35,h,n,brick)
  for(const k of [.61,.83]){
   const r=2.35-1.22*k
   cyl(x,y+h*k,z,r-.05,r+.15,h*.114,n,cream)
  }
  cyl(x,y+h,z,1.36,1.36,.74,n,coal)
  glow();cyl(x,y+h+.47,z,1.25,1.25,.25,n,fire);glow(false)
 }
 function perimeter(){
  crane()
  far(true)
  for(const s of sides){
   for(const alongZ of [false,true]){
    const L=alongZ?Z:X
    const {panel,mark}=facade(alongZ?X*s:0,alongZ?0:Z*s,0,alongZ,-s)
    // An unbroken three-metre fence fronts the distant factory buildings.
    panel(0,1.5,L*2,3,steel,-.22,.44)
    panel(0,.52,L*2,1.04,concrete,0)
    panel(0,2.86,L*2,.28,iron,0)
    panel(0,1.19,L*2,.1,amber,0)
    for(let i=-L;i<=L;i+=4){
     panel(i,1.5,.24,3,iron,.04,.16)
     if(!low&&i%8===0){
      glow();panel(i,2.65,.8,.17,hot,.13);glow(false)
     }
    }
    for(const i of [-34,2,34])mark(i,2.07,3,.78,alongZ?'RAIL YARD':'KEEP CLEAR')
   }
   for(let i=-2;i<=2;i++){
    const x=i*24,z=72*s,h=10+((i+2+s+6)%3)*3
    box(x,h/2,z,23,h,18,i%2?iron:rust)
    box(x,h,z,23.5,.68,19,steel)
    glow()
    box(x,h-2.7,z-s*9,21,2.35,.2,i%2?fire:hot)
    glow(false)
    for(let n=-4;n<=4;n++)box(x+n*2.3,h-2.7,z-s*9.17,.23,2.5,.2,iron)
    if(i===s||i===-2*s)stack(x,z,h,i===s?23:16)
    else box(x,h+1.3,z,20,2.6,8,iron)
    if(i===0)label(x,h-6.8,z-s*9.13,13,2.64,'IRON  WORKS',cream,coal,face(-s))
   }
   // Cooling towers and rows of staggered tanks behind the outer sidings.
   const x=s*68
   for(const z of [-35*s,9*s,41*s]){
    const h=z*s===9?19:13
    cyl(x,h*.32,z,4.7,9,h*.64,12,concrete)
    cyl(x,h*.82,z,6,4.7,h*.36,12,concrete)
    cyl(x,h,z,6.22,6.22,.52,12,brick)
    if(!low)cyl(x,h*.48,z,6.11,7,1.45,12,brick)
   }
   for(const z of [-52,-14,24,55]){
    box(x,5,z*s,15,10,16,iron)
    for(const i of sides){
     const u=(z+i*3.64)*s
     cyl(x,15,u,3.46,3.46,10,10,steel)
     cyl(x,17,u,3.5,3.5,2.02,10,amber)
     cyl(x,20.72,u,.32,3.5,1.5,10,iron)
    }
   }
   box(s*58,6,0,1.64,1.64,121,rust)
   box(s*58,8,0,1.26,1.26,121,steel)
   for(let j=-54;j<=54;j+=12){
    box(s*58,4.55,j,1.91,9.1,.46,iron)
    glow();box(s*56.96,8.8,j,.18,.23,1.27,white);glow(false)
   }
   if(!low)for(let i=-5;i<=5;i++){
    const h=14+abs((i*7)%17)
    box(i*17,h/2,104*s,17,h,24,coal)
    box(99*s,h/2,i*17,22,h,17,iron)
    if(i%3===0)stack(96*s,i*17,h,h*.85)
   }
  }
  far(false)
 }
 return {module,perimeter,finish}
}
