import * as THREE from 'three';

// Pier 7. Positive Z is blue's end. All game-space coordinates are in metres.
export function buildPort(scene,low=false) {
  const bounds = {x: 28, z: 31};
  const walls = [];
  const home = [[0,27],[-7,26],[8,26],[-16,27],[16.5,26],[23,28],[-24,27],[-3,22],[2.55,21.7]];
  const spawns = [1,-1].map(s=>home.map(([x,z])=>({x:x*s,z:z*s})));
  const pi = Math.PI, sin = Math.sin, cos = Math.cos;
  let seed = 3759507;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const pick = arr => arr[Math.floor(rand()*arr.length)];
  const steel = 0x465964, graphite = 0x243747, ivory = 0xf7edd6, rail = 0xffc33a;
  const vermilion = 0xd95134, blue = 0x2373a6, cyan = 0x149a9a, gold = 0xf2a125;
  const orange = 0xff7425, orangeDark = 0xc8441a, glass = 0x286080;

  const key = new THREE.DirectionalLight(0xffd69a, 3.35);
  key.position.set(-48,42,-25);
  key.castShadow = !low;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera, {left:-47,right:47,top:48,bottom:-45,near:1,far:132});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.045;
  key.shadow.bias = -0.00015;
  key.shadow.radius = 1.65;
  const ambient = new THREE.HemisphereLight(0xc8dfff,0xc1adc2,1.31);
  scene.add(key, ambient);
  const bounce = new THREE.DirectionalLight(0xffd9ba,0.64);
  bounce.position.set(0.37,0.25,1);
  scene.add(bounce);
  scene.background = new THREE.Color(0xbde2f1);
  scene.fog = new THREE.FogExp2(0xf5e2d9,0.0105);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(1,32,12), new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    uniforms:{sun:{value:key.position.clone().normalize()}},
    vertexShader:`
      varying vec3 vRay;
      void main(){
        vRay=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }
    `,
    fragmentShader:`
      varying vec3 vRay;
      uniform vec3 sun;
      void main(){
        vec3 ray=normalize(vRay);
        float h=pow(max(0.,ray.y),.6);
        vec3 col=mix(vec3(.99,.88,.79),vec3(.026,.33,.62),min(1.,h*1.34));
        col=mix(col,vec3(.035,.21,.56),max(0.,h-.57));
        float a=max(0.,dot(ray,sun));
        col+=vec3(1.,.51,.15)*pow(a,9.)+vec3(.88,.81,.48)*pow(a,90.);
        col=mix(col, vec3(1.,.992,.905), smoothstep(.9981,.9986,a));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }
    `
  }));
  sky.frustumCulled=false;
  sky.renderOrder=10;
  scene.add(sky);

  // Static geometry is emitted directly into buffers. Per-face colors let
  // thousands of details share a single draw call and a baked shadow map.
  const buffer = () => ({p:[], n:[], c:[], i:[],uv:[]});
  const port = buffer(), far=buffer(), signs=buffer(), clouds=buffer();
  let batch = port;
  const unit=new THREE.BoxGeometry(1,1,1);
  const coords=unit.attributes.position.array, normals=unit.attributes.normal.array;

  const quat=new THREE.Quaternion(), matrix=new THREE.Matrix4(), up=new THREE.Vector3(0,1,0);
  const col=new THREE.Color();
  function box(x,y,z,w,h,d,color,angle=0,light=1) {
    if(typeof angle==='number') quat.setFromAxisAngle(up,angle);
    else quat.copy(angle);
    const m=matrix.makeRotationFromQuaternion(quat).elements;
    col.set(color).multiplyScalar(light);
    for(let f=0;f<6;f++){
      const i0=f*12;
      const nx=normals[i0], ny=normals[i0+1], nz=normals[i0+2];
      const Nx=m[0]*nx+m[4]*ny+m[8]*nz;
      const Ny=m[1]*nx+m[5]*ny+m[9]*nz;
      const Nz=m[2]*nx+m[6]*ny+m[10]*nz;
      // Software paths need fewer tiny details. Cull faces that can't be seen
      // from playable positions and narrow, edge-on bevels.
      if(low){
        const area=nx?h*d:ny?w*d:w*h;
        const epsilon=batch===far ? .4 : batch===port ? .062 : 0;
        if(area<epsilon) continue;
        if((Ny>.999&&y+h/2>6.25)||(Ny<-.999&&y-h/2<.77)) continue;
        if((Nx>.999&&x>28)||(Nx<-.999&&x< -28)||(Nz>.999&&z>31)||(Nz<-.999&&z< -31)) continue;
      }
      const start=batch.p.length/3;
      for(let i=i0;i<i0+12;i+=3) {
        const px=coords[i]*w, py=coords[i+1]*h, pz=coords[i+2]*d;
        const Y = m[1]*px+m[5]*py+m[9]*pz+y;
        batch.p.push(m[0]*px+m[4]*py+m[8]*pz+x,Y,m[2]*px+m[6]*py+m[10]*pz+z);
        batch.n.push(Nx,Ny,Nz);
        if(batch===clouds){
          const shade=ny<0 ? .65 : ny>0 ? 1.12 : px<0 ? .99 : .84;
          const warm=Math.pow(Math.max(0,(-.839*x-.54*z)/Math.hypot(x,z)),5);
          batch.c.push(col.r*shade+warm*.24,col.g*shade+warm*.085,col.b*shade+.085);
        }else{
          const shade=batch===port ? (Y<0.24 ? .77 : 1)*(ny<0 ? .85 : py<0 ? .91 : 1) : 1;
          batch.c.push(col.r*shade,col.g*shade,col.b*shade);
        }
      }
      batch.i.push(start,start+2,start+1,start+2,start+3,start+1);
    }
  }
  const along = new THREE.Vector3();
  function beam(x,y,z,xx,yy,zz,w,d,color) {
    along.set(xx-x,yy-y,zz-z);
    const length=along.length();
    quat.setFromUnitVectors(up,along.normalize());
    box((x+xx)/2,(y+yy)/2,(z+zz)/2,w,length,d,color,quat);
  }
  const wall = (x,z,w,d,h) => walls.push({x,z,w,d,h});

  // Reusable atlas of printed logos, hazard bands and shipping labels.
  const atlas=typeof document!=='undefined'?document.createElement('canvas'):null;
  const ctx=atlas?.getContext('2d');
  const labels=['PACIFIC','HARBOR','NOVA','PIER 7','07','A','B','HAZARD','CODE','ID','SEA','CARGO','ARROWS','PORT','LINE','LIMIT'];
  if(ctx){
    atlas.width=2048;atlas.height=1024;
    labels.forEach((s,i)=>{
      const c=ctx;
      c.save(); c.translate((i%4)*512,Math.floor(i/4)*256);
      c.beginPath();c.rect(1,1,510,254);c.clip();
      const text=(str,x,y,w,h,ink='#fff9e6',italic=false)=>{
        c.font=(italic?'italic ':'')+'900 128px Arial, sans-serif';
        c.fillStyle=ink;
        c.save();c.translate(x,y);
        const t=c.measureText(str);
        c.scale(w/(t.width+3),h/Math.max(1,t.actualBoundingBoxAscent||95));
        c.fillText(str,0,0);
        c.restore();
      };
      c.fillStyle='#ffbe16';
      if(s==='HAZARD'){
        c.fillRect(0,0,512,256);c.fillStyle='#1b2832';
        c.transform(1,0,-.196,1,0,0);
        for(let x=0;x<600;x+=102.4)c.fillRect(x,0,51.2,256);
      }else if(s==='CODE'){
        text('N V H U   2 4 5 5 1 4',8,65,480,49);
        text('2 2 G 1',8,125,232,42);
        text('MAX. GR.   30 480 KG',8,186,416,37);
        text('TARE            2 200 KG',8,237,416,37);
      }else if(s==='ID'){
        c.fillStyle='#f6edd6';c.fillRect(0,0,512,256);
        text('P7   004810',23,72,434,49,'#292d37');
        c.fillStyle='#20262b';
        for(let x=24;x<471;x+=6+rand()*12)c.fillRect(x,99,2+rand()*7,129);
      }else if(s==='ARROWS'){
        c.fillStyle='#3d291b';
        c.fillRect(33,221,446,19);
        for(let mid of [154,358]){
          c.fillRect(mid-23,65,46,130);
          c.beginPath();c.moveTo(mid-76,80);c.lineTo(mid,16);c.lineTo(mid+76,80);c.fill();
        }
      }else if(s==='PACIFIC'||s==='NOVA'||s==='HARBOR'){
        c.fillStyle='#fff9e6';
        for(let off of [0,32,64]){
          c.beginPath();c.moveTo(6+off,196);c.lineTo(59+off,53);c.lineTo(82+off,53);c.lineTo(29+off,196);c.fill();
        }
        text(s,138,196,355,142,'#fff9e6',true);
      }else if (s==='LIMIT'){
        c.fillStyle='#f9b50f';c.fillRect(0,0,512,256);
        text('MAX',24,91,460,71,'#24292c');
        text('40 T',24,226,460,106,'#24292c');
      }else if (s==='LINE'){
        c.fillStyle='#eeeedd';
        for(let off=0;off<5;off++){
          c.beginPath();c.moveTo(32+off*92,238);c.lineTo(208+off*92,26);c.lineTo(146+off*92,26);
          c.lineTo(-30+off*92,238);c.fill();
        }
      }else {
        text(s,10,223,490,190,'#fff9ee');
      }
      c.restore();
    });
  }
  function mark(label,x,y,z,w,h,angle=0,tint=0xffffff){
    if(!ctx)return;
    const i=labels.indexOf(label);
    const left=0.25*(i%4),bottom=0.75-0.25*Math.floor(i/4);
    const dx=cos(angle), dz=-sin(angle), base=signs.p.length/3;
    col.set(tint);
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      signs.p.push(x+(u-.5)*w*dx,y+(v-.5)*h,z+(u-.5)*w*dz);
      signs.n.push(-dz,0,dx);
      signs.c.push(col.r,col.g,col.b);
      signs.uv.push(left+.002+u*.246,bottom+.003+v*.244);
    }
    signs.i.push(base,base+1,base+2,base,base+2,base+3);
  }

  // A local X axis follows the long side of each shipping container.
  function cargo(x,z,axis,color,tiers=1,length=8.4,baseY=0){
    const W=length,D=3,H=2.95;
    const a=axis*pi/2, c=cos(a), s=sin(a);
    if(!baseY)wall(x,z,axis?D:W,axis?W:D,tiers*H);
    for(let tier=0;tier<tiers;tier++){
      const y=baseY+tier*H;
      const paint=tier===0?color:pick([blue,cyan,vermilion,gold]);
      const part=(u,v,t,w,h,d,shade=1,ink=paint)=>box(x+c*u+s*t,y+v,z-s*u+c*t,w,h,d,ink,a,shade);
      const print=(id,u,v,t,w,h,b=0,tint)=>mark(id,x+c*u+s*t,y+v,z-s*u+c*t,w,h,a+b,tint);
      part(0,H/2,0,W-.17,H-.16,D-.18,.74);
      const logo=paint===cyan?'PACIFIC':paint===blue?'NOVA':paint===gold?'CARGO':'HARBOR';
      for(const side of [-1,1]){
        const face=side*D/2, end=side*W/2;
        for(let j=0;j<2;j++){
          part(0,j?H-.085:.085,face-.08*side,W,.17,.16,j?1.06:.86);
          part(end-.076*side,j?H-.085:.085,0,.15,.17,D,.89);
          part(end-.08*side,H/2,(D/2-.078)*(1-j*2),.16,H,.156,1.04);
          if(!low) for(let k=0;k<2;k++){
            part(end-.11*side,k?H-.102:.102,(D/2-.076)*(1-j*2),.22,.204,.16,.97,steel);
            part(end-.11*side,k?H-.102:.102,(D/2+.006)*(1-j*2),.112,.065,.016,1,graphite);
          }
        }
        const count=Math.floor((W-.35)/.31);
        for(let j=0;j<count;j++){
          const u=(-.5+(j+.5)/count)*(W-.46);
          if(low){
            const theta=a+(side<0?pi:0), center=face-.067*side;
            const start=port.p.length/3;
            col.set(paint);
            for(const [du,dv] of [[-.086*side,.28],[.086*side,.28],[.086*side,H-.28],[-.086*side,H-.28]]){
              port.p.push(x+c*(u+du)+s*center,y+dv,z-s*(u+du)+c*center);
              port.n.push(sin(theta),0,cos(theta));
              port.c.push(col.r,col.g,col.b);
            }
            port.i.push(start,start+1,start+2,start,start+2,start+3);
          }else part(u,H/2,face-.081*side,.17,H-.55,.094,1.04);
        }
        if(tier===0){
          print(logo,-side*W*.058,1.63,face-.019*side,Math.min(W*.58,4.11),.92,side<0?pi:0);
        }else{
          print('07',-side*W*.34,1.52,face-.019*side,1.61,1.33,side<0?pi:0);
          print('LINE',0,1.52,face-.019*side,3.54,.99,side<0?pi:0);
        }
        print('CODE',side*(W/2-.71),2.48,face-.021*side,.77,.31,side<0?pi:0);
        for(let k of [-1,1]){
          part(end-.073*side,1.47,k*.677,.105,H-.38,1.29,.94);
          if(!low)part(end-.055*side,1.47,k*1.323,.104,H-.36,.053,.51);
          for(const j of [0,1]){
            let offset=k*(.205+j*.847);
            part(end+.007*side,1.47,offset,.064,2.597,.071,1,0xb4bdba);
            part(end+.04*side,1.18,offset-k*.132,.047,.07,.29,1,0x829193);
          }
          for(let j=0;j<3;j++)
            part(end+.012*side,.47+j*1.01,k*1.23,.108,.103,.31,1,steel);
        }
        const angle=side*pi/2;
        print('CODE',end+.002*side,2.37,-.63*side,.69,.36,angle);
        print('HAZARD',end+.002*side,.46,.625*side,.65,.14,angle);
        print('ID',end+.002*side,1.61,.64*side,.45,.239,angle);
        print('LIMIT',end+.002*side,.78,-.63*side,.39,.39,angle);
      }
    }
  }

  function crate(x,z,n=1,w=1.88,d=w){
    const h=1.17;
    wall(x,z,w,d,h*n);
    for(let l=0;l<n;l++){
      let y=l*h;
      box(x,y+h/2,z,w-.1,h-.14,d-.1,0xb67c48);
      for(const side of [-1,1]){
        for(const v of [.081,h-.081]){
          box(x,y+v,z+side*(d-.08)/2,w,.15,.08,0xe3af71);
          box(x+side*(w-.08)/2,y+v,z,.08,.15,d-.16,0xd39b5d);
        }
        for(const j of [-1,1]){
          box(x+j*(w-.16)/2,y+h/2,z+side*(d-.08)/2,.145,h-.30,.08,0xd49d61);
          box(x+side*(w-.08)/2,y+h/2,z+j*(d-.3)/2,.08,h-.30,.145,0xe2af75);
        }
        for(const v of [-.238,.238]){
          if(side>0)box(x+w*v,y+h/2,z,.06,h+.005,d+.01,steel);
          box(x+side*(w-.088)/2,y+h/2,z+d*v,.095,h-.295,.048,steel);
        }
        for(const v of [-.235,0,.235]){
          box(x,y+h/2+v,z+side*(d/2-.048),w-.30,.011,.009,0x885637);
          box(x+side*(w/2-.048),y+h/2+v,z,.009,.011,d-.43,0x885637);
        }
        mark('ID',x,y+.695,z+side*(d/2-.037),.49,.239,side>0?0:pi);
        mark('ARROWS',x+side*(w/2-.037),y+.632,z,.38,.31,side*pi/2);
      }
    }
  }
  function divider(x,z,axis=0){
    const W=3.54, H=1.03, D=.76;
    wall(x,z,axis?D:W,axis?W:D,H);
    const a=axis*pi/2;
    box(x,.15,z,W,.30,D,0xadb3af,a);
    box(x,.57,z,W-.02,.72,.54,0xcac9be,a);
    box(x,.945,z,W-.06,.17,.51,0xe7d9bd,a);
    for(const t of [-1,1]){
      const b=a+(t<0?pi:0);
      mark('HAZARD',x+.273*sin(b),.677,z+.273*cos(b),W-.08,.222,b);
      for(const u of [-1.22,1.22])
        box(x+u*cos(a)+.258*sin(b),.962,z-u*sin(a)+.258*cos(b),.21,.082,.016,0xff6826,a);
    }
  }

  // Offset side lanes and a low cover route through the middle.
  cargo(0,0,0,cyan);
  for (const k of [1,-1]){
    cargo(-7*k,18.1*k,1,k>0?blue:vermilion,2);
    cargo(7.7*k,15.1*k,0,k>0?vermilion:blue,1);
    cargo(-16.65*k,20.35*k,0,cyan,1,7.7);
    cargo(16.95*k,21.8*k,0,gold,1,7.2);
    cargo(23.6*k,14.4*k,1,k>0?blue:vermilion,2,7.9);
    cargo(-17.7*k,10.2*k,0,k>0?vermilion:blue,1,7.4);
    cargo(-10.2*k,1.7*k,1,k>0?blue:vermilion,1,8.2);
    cargo(-24*k,1.7*k,1,k>0?gold:cyan,1,6.6);
    crate(5.1*k,22.95*k,2);
    crate(7.1*k,22.95*k);
    divider(-2.9*k,19.1*k);
    crate(-4.42*k,14.88*k);
    crate(-24.6*k,21.2*k,2);
    crate(-24.6*k,19.22*k);
    divider(-19.1*k,15.91*k,1);
    crate(14.86*k,11.9*k);
    crate(14.86*k,9.9*k,2);
    crate(-3.55*k,7.9*k,2,2.1);
    crate(-1.43*k,7.9*k);
    divider(5.9*k,7.31*k,1);
    crate(7.68*k,1.23*k);
    divider(23.2*k,5.51*k);
  }

  // The travelling gantry spans the whole central loading bay. The suspended
  // container is well above the highest reachable position.
  function gantry(){
    const a=16.95;
    for(const k of [-1,1]){
      const x=a*k;
      // One walkable base and two solid uprights prevent a jump from
      // intersecting the supports.
      wall(x,0,2.1,4.5,2.38);
      for(const s of [-1,1]) wall(x,s*3.55,2.1,2.6,6.9);
      box(x,.67,0,2.1,1.34,9.7,0x849397);
      box(x,1.76,0,2,1.22,9.65,orangeDark);
      box(x,2.31,0,2.06,.17,9.72,orange);
      box(x,.159,0,2.13,.318,9.71,steel);
      for(const s of [-1,1]){
        mark('HAZARD',x,1.55,4.84*s,1.93,.36,s<0?pi:0);
        mark('HAZARD',x+1.013*s,1.55,0,4.86,.46,s*pi/2);
        beam(x,2.28,3.8*s,x,13.43,1.22*s,1.41,1.41,orange);
        beam(x-.708*k,2.28,3.8*s,x-.708*k,13.43,1.22*s,.066,.83,orangeDark);
        box(x,2.64,3.72*s,1.65,.53,1.73,orange);
        mark(k===1?'B':'A',x,2.64,4.59*s,.47,.48,s<0?pi:0);
        if(s>0)box(x,8.7,0,1.62,.39,5.65,orangeDark);
        if(s>0)box(x,12.95,0,2.33,.79,5.72,orangeDark);
        if(s>0)box(x,13.36,0,2.46,.21,5.83,orange);
      }
      beam(x,5.48,-3.07,x,8.69,2.52,.38,.38,orange);
      beam(x,5.48,3.07,x,8.69,-2.52,.38,.38,orange);
      box(0,14.32,k*1.72,37,1.83,1.15,orange,0,1.44);
      box(0,13.49,k*1.72,37.12,.15,1.28,orangeDark);
      box(0,15.26,k*1.72,37.21,.17,1.4,orangeDark);
      box(0,15.46,k*1.72,36.65,.15,.25,steel);
      for(let i=-16;i<=16;i+=4) if (Math.abs(i)>4)
        box(i,14.34,2.32*k,.13,1.69,.13,orangeDark);
      mark('PIER 7',0,14.37,2.306*k,5.77,1.28,k<0?pi:0);
      mark('LIMIT',14.2*k,14.41,2.306*k,1.17,1.17,k<0?pi:0);
      box(0,15.63,2.44*k,36.8,.12,1.01,steel);
      box(0,16.56,2.91*k,36.8,.068,.068,rail);
      box(0,16.04,2.91*k,36.8,.043,.043,rail);
      for(let i=-18;i<=18;i+=2)
        box(i,16.13,2.91*k,.062,.97,.062,rail);
      for(let i of [-10.3,9.8]){
        box(i,13.19,k*1.69,1.67,.43,.89,steel);
        box(i,12.956,k*1.69,1.48,.06,.733,ivory);
      }
    }
    for(const s of [-1,1]){
      beam(-8,15.2,s*1.69,-5.7,22.94,s*1.69,.67,.67,orange);
      beam(-3.4,15.2,s*1.69,-5.7,22.94,s*1.69,.67,.67,orange);
      beam(-17.7,15.44,s*1.69,-5.7,22.94,s*1.69,.109,.109,steel);
      beam(-14.21,15.44,s*1.69,-5.7,22.94,s*1.69,.109,.109,steel);
      beam(16.95,15.41,s*1.69,-5.7,22.94,s*1.69,.143,.143,steel);
      beam(9.41,15.41,s*1.69,-5.7,22.94,s*1.69,.108,.108,steel);
    }
    box(-5.7,23.18,0,2.1,.83,4.49,orange);
    box(-5.7,23.63,0,2.22,.19,4.63,orangeDark);
    box(-5.7,23.91,0,.36,.44,.36,rail);
    const cx=3.7;
    box(cx,16,0,6.55,.88,4.84,orange);
    box(cx,17.45,-.35,3.66,2.25,2.68,ivory);
    box(cx,18.67,-.35,3.89,.23,2.89,steel);
    box(cx,17.69,-.35,3.81,.94,2.77,glass);
    for(let i=-1.85;i<=1.87;i+=.92) box(cx+i,17.68,-.35,.105,1.06,2.83,ivory);
    box(cx,16.88,1.67,5.3,.99,1.12,steel);
    for(let j=0;j<3;j++)
      box(cx-2+j*.25,16.88,2.27,.13,.61,.09,graphite);
    cargo(cx,0,0,gold,1,8.4,6.6);
    box(cx,9.73,0,8.11,.38,2.43,graphite);
    for (let k of [-1,1]){
      box(cx+3.89*k,9.91,0,.62,.65,2.91,orangeDark);
      box(cx+2.35*k,15.49,0,.66,.54,3.61,graphite);
      for(let s of [-1,1]){
        beam(cx+k*2.35,15.48,s*.89,cx+k*3.93,9.92,s*1.11,.066,.066,graphite);
        beam(cx+k*1.69,15.48,s*.89,cx+k*3.67,9.92,s*1.11,.066,.066,graphite);
      }
      mark('HAZARD',cx,9.746,1.23*k,5.9,.339,k<0?pi:0);
    }
    const cab=-12.25;
    box(cab,11.87,1.15,2.47,3.29,2.59,ivory);
    box(cab,11.93,1.15,2.55,1.84,2.67,glass);
    box(cab,10.31,1.15,2.68,.37,2.8,orange);
    for(let i of [-1,0,1])box(cab+i*1.24,11.95,1.15,.095,1.91,2.72,ivory);
  }
  gantry();

  // Northern and southern dispatch buildings. The tall front bays and colored
  // fascia can be read from either side lane.
  for(const k of [-1,1]){
    const accent=k===1?blue:vermilion, r=k===1?pi:0;
    box(0,3.54,35.86*k,57,7.28,8.64,0xd4d8cf);
    box(0,.84,31.54*k,57,1.78,.31,0x849093);
    box(0,6.02,31.49*k,57,1.56,.33,accent);
    box(0,7.21,35.36*k,58,.38,10.04,0x4d6370);
    box(0,7.46,35.32*k,58,.15,10.1,0xc6ceca);
    for(let u=-27;u<28;u+=9){
      box(u,3.5,31.37*k,.29,7.02,.58,0xb5c0bf);
      box(u,1.07,31.26*k,.36,2.12,.6,accent);
    }
    for(let x=-22.5;x<=23;x+=9){
      if(Math.abs(x)==13.5){
        box(x,3.27,31.51*k,6.95,1.71,.23,steel);
        box(x,3.27,31.37*k,6.56,1.39,.12,glass);
        for(let dx=-2.3;dx<=2.4;dx+=1.15)
          box(x+dx,3.27,31.28*k,.11,1.45,.12,0xa9b8b8);
        box(x,2.51,31.24*k,7.18,.13,.37,0x93a4a8);
        mark('LINE',x,6.03,31.31*k,6.5,1.07,r);
      }else{
        box(x,2.36,31.36*k,6.27,4.72,.24,graphite);
        box(x,2.18,31.21*k,5.71,4.36,.19,0x80939b);
        for(let j=0;j<13;j++)
          box(x,.34*j+.07,31.108*k,5.65,.043,.032,0x617680);
        box(x,4.75,31*k,6.63,.32,1.14,steel);
        box(x,4.565,30.85*k,1.7,.095,.34,ivory);
        for(const s of [-1,1])mark('HAZARD',x+s*3,1.05,31.22*k,.235,2,r);
        mark(Math.abs(x)>19?'07':'CARGO',x,6.04,31.31*k,Math.abs(x)>19?1.66:3.74,1.02,r);
      }
    }
    for(let i=0;i<4;i++){
      const x=(i-1.5)*12;
      box(x,8.27,36.26*k,6.16,1.47,3.4,0xbac8c7);
      box(x,8.31,34.49*k,5.73,.92,.17,steel);
      for(let j=0;j<4;j++)box(x,8.02+j*.19,34.392*k,5.82,.064,.057,0x85969a);
    }
    box(28.71*k,.598,0,.65,1.23,63,0xb8c0bc);
    box(28.71*k,1.21,0,.72,.13,63,0xd0cec2);
    box(28.7*k,.96,0,.68,.19,63,rail);
    for(let z=-30;z<=30;z+=3){
      box(28.51*k,1.39,z,.14,1.05,.14,steel);
      if(z%6===0){
        box(28.33*k,.62,z,.21,1.24,.51,steel);
        box(28.33*k,.96,z,.24,.21,.53,orange);
      }
    }
    for(let h of [1.5,1.86])box(28.5*k,h,0,.085,.085,63,steel);
  }

  // Background marine terminal. It doesn't participate in collisions or in
  // the shadow pass, letting the playable geometry stay inexpensive.
  batch=far;
  box(0,-2.14,0,350,.2,350,0x259dbc);
  for (const k of [-1,1]){
    for (let i=0;i<80;i++){
      const x=k*(34+rand()*55),z=(rand()-.5)*122;
      box(x,-2.018,z,.2+rand()*.41,.05,rand()*3.8+.28,pick([0x89d7dd,0x69bdd3,0x459eba]));
    }
    const shipX=k*52, shipZ=k*9;
    box(shipX,-.67,shipZ,13.2,2.24,57,0xb43e2d);
    box(shipX,1.97,shipZ,13.38,3.54,57.22,graphite);
    box(shipX,3.74,shipZ,13.55,.29,57.41,ivory);
    for(let i=0;i<6;i++){
      for(let j=0;j<3;j++){
        const count=1+Math.floor(rand()*3);
        for(let l=0;l<count;l++){
          box(shipX+(j-1)*3.58,5.29+2.85*l,shipZ+k*(i*7.57-15),3.49,2.79,7.44,pick([cyan,blue,gold,vermilion,ivory,steel]));
        }
      }
    }
    const bow=shipZ-22.71*k;
    box(shipX,8.85,bow,9,10,6.52,ivory);
    box(shipX,14,bow,11.02,2.12,6.59,glass);
    box(shipX,15.25,bow,11.37,.42,6.86,ivory);
    box(shipX,13,bow,11.19,.47,6.82,steel);
    box(shipX,18,bow,.31,5.77,.31,steel);
    box(shipX,19,bow,2.24,.39,.39,ivory);
    box(shipX,10,bow-3.74*k,4.2,12,2.11,orange);
    box(shipX,16,bow-3.74*k,4.2,1.26,2.11,graphite);
    for(let z=0;z<5;z++){
      box(shipX,14,bow+z*1.52-3.04,11.13,1.98,.11,ivory);
      box(shipX,10.64,bow+z*1.32-2.64,9.12,.64,.73,glass);
    }
    for(let x=-32;x<33;x+=8){
      const h=7+rand()*7;
      box(x,h/2,52*k,7.8,h,14,pick([0xb6b8b3,0xd4d8d2,0xaab5b6,0xc0caca]));
      box(x,h-.63,44.82*k,7.88,.41,.42,steel);
    }
    // A taller control tower with antennas stands behind each warehouse.
    const tx=0,tz=52*k;
    box(tx,8.6,tz,6.5,17.2,6.5,ivory);
    box(tx,13.68,tz,6.57,2.04,6.59,k>0?blue:vermilion);
    box(tx,17.01,tz,9.32,.59,9.32,steel);
    box(tx,18.19,tz,8.17,2.14,8.17,glass);
    box(tx,19.65,tz,9.28,.75,9.28,ivory);
    for(let i=-4;i<=4;i+=2){
      box(tx+i,18.19,tz,.146,2.19,8.26,ivory);
      box(tx,18.19,tz+i,8.28,2.199,.146,ivory);
    }
    box(tx-1.6,22.64,tz,.27,5.75,.27,graphite);
    box(tx-1.6,25.61,tz,.33,.41,.33,orange);
    box(tx-1.6,23.12,tz,1.63,.19,.3,steel);
    box(tx+1.9,21.32,tz,.21,2.86,.21,steel);
    box(tx+1.9,22.39,tz,1.42,.51,.51,ivory);
    for (const s of [-1,1]){
      const x=k*25.8,z=s*31.65;
      box(x,7.95,z,.24,16,.24,steel);
      box(x,16.3,z,3.52,1.46,.48,graphite);
      for(let i=-1;i<=1;i++)
        box(x+i*1.11,16.3,z-s*.26,.97,1.19,.11,ivory);
    }
    for (const [shift,radius] of [[-38,61],[32,65]]){
      const x=k*shift,z=k*radius;
      const paint=shift===32?0xf97326:0xeb5625;
      for(const s of [-1,1]){
        box(x+s*4.86,10,z,1.32,20,7.7,paint);
        beam(x+s*4.86,14,z,x-s*4.86,21,z,.79,.79,paint);
        beam(x,24,z+s*2.67,x-5*k,36,z+s*2.67,.88,.88,paint);
        beam(x-10*k,24,z+s*2.67,x-5*k,36,z+s*2.67,.88,.88,paint);
        beam(x-20*k,23.77,z+s*2.47,x-5*k,35.88,z+s*2.47,.23,.23,graphite);
        beam(x+20*k,23.77,z+s*2.47,x-5*k,35.88,z+s*2.47,.23,.23,graphite);
        beam(x+13*k,23.77,z+s*2.47,x-5*k,35.88,z+s*2.47,.15,.15,graphite);
        box(x+15.3*k,18,z+s*.82,.114,8.9,.114,graphite);
      }
      box(x,21,z,17.47,2.31,7.89,paint);
      box(x+2*k,23.23,z,47,1.92,5.85,paint);
      box(x-5*k,36.57,z,2.29,.91,6.47,paint);
      box(x-5*k,37.28,z,.44,.74,.44,ivory);
      box(x-16*k,21,z,7.15,4,6.09,ivory);
      box(x-16*k,19,z,7.18,.79,6.17,steel);
      box(x+3*k,24.38,z,13,.44,6.06,steel);
      box(x+15.3*k,13.46,z,1.26,.81,2.38,steel);
      for(let i=0;i<7;i++)
        box(x+k*(10+i*2.22),23.31,z,.24,1.9,6.01,orangeDark);
    }
  }
  // Faceted island silhouettes, with stepped industrial skylines in front.
  for(let i=0;i<44;i++){
    const a=2*pi*i/44,r=113+rand()*28;
    const h=25+14*sin(a*3+1)*sin(a*2)+11*rand();
    const mountain=pick([0x386483,0x486778,0x426577,0x3e6687]);
    const cx=sin(a)*r, cz=cos(a)*r;
    const peaks=[];
    for(let j=0;j<7;j++){
      const t=2*pi*j/7;
      peaks.push(new THREE.Vector3(cx+29*cos(t),-3,cz+24*sin(t)));
    }
    const top=new THREE.Vector3(cx+rand()*9-4.5,h,cz+rand()*9-4.5);
    for(let j=0;j<7;j++){
      const m=peaks[j],n=peaks[(j+1)%7],b=far.p.length/3;
      const normal=new THREE.Triangle(m,top,n).getNormal(new THREE.Vector3());
      col.set(mountain);
      for(let v of [m,top,n]){
        far.p.push(v.x,v.y,v.z);
        far.n.push(normal.x,normal.y,normal.z);
        far.c.push(col.r,col.g,col.b);
      }
      far.i.push(b,b+1,b+2);
    }
  }
  for(let i=0;i<76;i++){
    const a=i/76*2*pi,r=81+rand()*14;
    const x=sin(a)*r,z=cos(a)*r,h=6+rand()*13;
    box(x,h/2-2,z,7.24,h+2,7.24,pick([0x3f536b,0x4c5d6e,0x56768b]));
    if(i%3===0)box(x,h,z,3.6,2.84,3.57,0x708e9b);
  }
  batch=clouds;
  for(let i=0;i<23;i++){
    const a=2*pi*i/23;
    const r=123+rand()*26,x=sin(a)*r,z=cos(a)*r;
    const y=37+rand()*56;
    for(let j=0;j<5;j++){
      const dx=(j-2)*7.5, h=(3- Math.abs(j-2))*(3+rand()*2.9);
      box(x+dx*cos(a),y+h/2+.134*j,z-dx*sin(a),9+rand()*12,h,11+rand()*6,pick([0xfff1d8,0xfff0d7,0xfff4e3]),a);
    }
  }

  // Ground pass. Paint the road markings and contact occlusion once to avoid
  // both z fighting and per-prop blend passes.
  const groundMaterial = low ? new THREE.MeshBasicMaterial() : new THREE.MeshLambertMaterial({color:0x9ca5a8});
  if(ctx){
    const road=document.createElement('canvas');
    const size=2048, S=size/64;
    road.width=road.height=size;
    const c=road.getContext('2d');
    c.setTransform(S,0,0,S,size/2,size/2);
    const rect=(x,z,w,d,color)=>{c.fillStyle=color;c.fillRect(x-w/2,z-d/2,w,d);};
    rect(0,0,64,64,'#a2aab0');
    for(let i=-32;i<32;i+=4){
      for(let j=-32;j<32;j+=8){
        rect(i+2,j+4,4,8,`rgba(65,65,56,${.093*rand()})`);
        rect(i,j+4,.047,8,'#525e6880');
        rect(i+.041,j+4,.021,8,'#e1eaea99');
        rect(i+2,j,4,.049,'#525e6880');
        rect(i+2,j+.048,4,.028,'#dfede99e');
      }
    }
    const yellow='#ffbd30', white='#f9f8df';
    for(let k of [-1,1]){
      c.save(); if(k<0)c.rotate(pi);
      for(const x of [3.05,13.69,20.72,26.86]){
        rect(x,0,.131,64,yellow);
        if(x!==13.69) rect(x+.226,0,.052,64,yellow);
      }
      for(let z=1.5;z<31;z+=3) rect(0,z,.13,1.52,white);
      for(let j=-3;j<=3;j++){
        rect(0,28.64+j*.29,4.36,.119,white);
      }
      for(let z of [4.1,12.41,23.48]){
        rect(8.43,z,10.64,.123,yellow);
        rect(23.79,z,6.17,.123,yellow);
        for(let x of [4.8,11.86]){
          rect(x,z,.117,1.55,yellow);
        }
      }
      for(let z of [-20,-5.7,5.7,20]){
        rect(16.93,z,6.58,.22,white);
        rect(16.93,z+.26,6.58,.084,white);
      }
      for(let x of [16.17,17.73]){
        rect(x,0,.29,64,'#47505b');
        rect(x,0,.101,64,'#81878a');
      }
      for(let z of [6.9,-6.9]){
        for(let j=0;j<7;j++){
          c.save();
          c.translate(14.55+j*.808,z);
          c.transform(1,0,-.55,1,0,0);
          rect(0,0,.27,1.64,yellow);
          c.restore();
        }
      }
      for(let z of [25.37,10.3]){
        c.fillStyle=white;
        c.beginPath();c.moveTo(1.43,z-1.08);c.lineTo(2.1,z-.14);c.lineTo(.76,z-.14);c.fill();
        rect(1.43,z+.29,.46,1.07,white);
      }
      for(let z of [18.7,8,-9,-18]){
        rect(26.29,z,.63,1.41,'#747d7d');
        for(let j=0;j<12;j++)rect(26.29,z-.605+j*.11,.48,.073,'#263746');
      }
      for(let i=0;i<42;i++){
        c.save();c.translate(-27+54*rand(),31*rand());c.rotate(rand()*1.7-.85);
        for(let dx of [-.8,.8]){
          const len=2+5*rand();
          rect(dx,0,.24,len,'#3c475611');
          for(let j=0;j<3;j++)rect(dx+(.1-rand()*.2),0,.017,len,'#14182118');
        }
        c.restore();
      }
      c.restore();
    }
    for (const w of walls){
      for(let i=1;i<=16;i++){
        const d=(i/16)**2*(w.h>=2?.75:.39);
        rect(w.x,w.z,w.w+d*2,w.d+d*2,'#26262c10');
      }
    }
    for(let i=0;i<8700;i++){
      const n=rand()**3;
      rect(-29+58*rand(),-32+64*rand(),.105*n+.023,.064*n+.015,rand()<.52?'#3e465338':'#e2d9c84e');
    }
    const grain=document.createElement('canvas');
    grain.width=grain.height=512;
    const g=grain.getContext('2d');
    const pixels=g.createImageData(512,512);
    for(let i=0;i<pixels.data.length;i+=4){
      const offset=rand()*255;
      pixels.data[i]+=offset; pixels.data[i+1]+=offset; pixels.data[i+2]+=offset; pixels.data[i+3]=18;
    }
    g.putImageData(pixels,0,0);
    c.setTransform(1,0,0,1,0,0);
    c.fillStyle=c.createPattern(grain,'repeat'); c.fillRect(0,0,size,size);
    if(low){
      // A software renderer can use once-painted shadows. Project each
      // visible obstruction along the sun's direction onto a single path.
      c.setTransform(S,0,0,S,size/2,size/2);
      c.fillStyle='#ffae4918'; c.fillRect(-32,-32,64,64);
      c.beginPath();
      const cast=(x,z,w,d,h,bottom=0)=>{
        const dx=-key.position.x/key.position.y, dz=-key.position.z/key.position.y;
        const lx=x-w/2,rx=x+w/2,nz=z-d/2,fz=z+d/2;
        c.moveTo(lx+dx*bottom,nz+dz*bottom);
        c.lineTo(rx+dx*bottom,nz+dz*bottom);
        c.lineTo(rx+dx*h,nz+dz*h);
        c.lineTo(rx+dx*h,fz+dz*h);
        c.lineTo(lx+dx*h,fz+dz*h);
        c.lineTo(lx+dx*bottom,fz+dz*bottom);
        c.closePath();
      };
      for(const {x,z,w,d,h} of walls) cast(x,z,w,d,Math.min(h,5.9));
      for(const s of [-1,1]){
        cast(0,s*1.72,37,1.15,15.2,13.4);
        cast(16.95*s,0,1.46,4,13.2,2);
      }
      cast(3.7,0,8.4,3,9.55,6.6);
      cast(0,-35.5,58,8,7.44);
      cast(-28.7,0,.65,63,1.23);
      c.fillStyle='#0f224882'; c.fill();
    }
    const tex=new THREE.CanvasTexture(road);
    if(!low)tex.colorSpace=THREE.SRGBColorSpace;
    tex.anisotropy=low?2:4;
    groundMaterial.map=tex;
    groundMaterial.color.set(0xffffff);
  }
  // For software rasterizers, pre-convert colors to display space and
  // interpolate atmospheric perspective. Keep the fragment shader inexpensive.
  function bakedMaterial(map=null,ground=false){
    return new THREE.ShaderMaterial({
      vertexColors:!ground,
      uniforms:{sheet:{value:map}},
      defines:{HAS_SHEET:map?1:0,GROUND:ground?1:0},
      vertexShader:`
        varying vec3 tint;
        varying vec2 vUV;
        void main(){
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          vUV=uv;
          #if GROUND
            tint=vec3(1.);
          #else
            float z=max(0.,gl_Position.w)*.0106;
            float haze=min(1.,z*z/(.75+z*z));
            tint=mix(color,vec3(.959,.883,.848),haze);
          #endif
        }
      `,
      fragmentShader:`
        varying vec3 tint;
        varying vec2 vUV;
        uniform sampler2D sheet;
        void main(){
          #if HAS_SHEET
            vec4 texel=texture2D(sheet,vUV);
            #if !GROUND
              if(texel.a<.38) discard;
              texel.rgb/=texel.a;
            #endif
            gl_FragColor=vec4(texel.rgb*tint,1.);
          #else
            gl_FragColor=vec4(tint,1.);
          #endif
        }
      `
    });
  }
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(64,64),
    low && ctx?bakedMaterial(groundMaterial.map,true):groundMaterial);
  ground.rotation.x=-pi/2;
  ground.receiveShadow=true;
  scene.add(ground);

  const sunDir=key.position.clone().normalize(), fillDir=bounce.position.clone().normalize();
  const normal=new THREE.Vector3();
  function emit(b,mat,cast=false,receive=false){
    if (!b.p.length)return;
    if(low && b!==clouds){
      // The port doesn't move. Bake Lambert diffuse lighting once per vertex.
      const fill=ambient.groundColor.clone();
      for(let i=0;i<b.p.length;i+=3){
        normal.fromArray(b.n,i);
        const keyLight=Math.max(0,normal.dot(sunDir))*key.intensity;
        const edgeLight=Math.max(0,normal.dot(fillDir))*bounce.intensity;
        fill.copy(ambient.groundColor).lerp(ambient.color,.5+.5*normal.y).multiplyScalar(ambient.intensity);
        col.copy(key.color).multiplyScalar(keyLight).add(fill);
        col.add(fill.copy(bounce.color).multiplyScalar(edgeLight));
        col.multiplyScalar(1/pi).multiply(fill.fromArray(b.c,i)).convertLinearToSRGB().toArray(b.c,i);
      }
      mat=bakedMaterial(mat.map);
    }
    const geometry=new THREE.BufferGeometry();
    for(let [name,a,size] of [['position',b.p,3],['normal',b.n,3],['color',b.c,3],['uv',b.uv,2]]){
      if(a.length && !(low && name==='normal'))geometry.setAttribute(name,new THREE.Float32BufferAttribute(a,size));
    }
    geometry.setIndex(b.i);
    const mesh=new THREE.Mesh(geometry,mat);
    if(b===far)mesh.renderOrder=2;
    if(b===clouds)mesh.renderOrder=3;
    mesh.castShadow=cast&&!low;mesh.receiveShadow=receive&&!low;
    scene.add(mesh);
  }
  emit(port,new THREE.MeshLambertMaterial({vertexColors:true}),true,true);
  emit(far,new THREE.MeshLambertMaterial({vertexColors:true}));
  emit(clouds,new THREE.MeshBasicMaterial({vertexColors:true,fog:false}));
  if(ctx){
    const atlasTex=new THREE.CanvasTexture(atlas);
    if(!low)atlasTex.colorSpace=THREE.SRGBColorSpace;
    atlasTex.anisotropy=low?2:4;
    emit(signs,new THREE.MeshLambertMaterial({vertexColors:true,map:atlasTex,alphaTest:.47}),false,true);
  }
  unit.dispose();
  return {walls,spawns,bounds};
}
