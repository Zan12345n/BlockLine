import * as THREE from 'three';
import {GRENADE_FUSE} from './sim.js';

// The arcade models live in a separate camera so they can be animated
// independently of the world FOV. Static parts are batched by finish.
const { sin, cos, PI, exp } = Math;
const edge = 0x111823, shadow = 0x0b111c, rubber = 0x192331, ink = 0x242f3f;
const slate = 0x374658, slateHi = 0x53637a, steel = 0x8293a3, alloy = 0xb9c9d1;
const ice = 0x67edff, plasma = 0xcaffff, orange = 0xff6515;
const red = 0xb4380b, white = 0xe7edf1, navy = 0x21395a;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;

export function makeViewmodel(software=false) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, 1, 1, 320);
  const rig = new THREE.Group();
  scene.add(rig);
  const paint = software ? new THREE.MeshLambertMaterial({vertexColors:true}) : new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.65, metalness:0.13});
  const light = new THREE.MeshBasicMaterial({vertexColors:true});
  const fill = new THREE.HemisphereLight(0xd5eaff,0xffdbb4,2.1);
  scene.add(fill);
  function sun(x,y,z,color,intensity) {
    const lamp = new THREE.DirectionalLight(color,intensity);
    lamp.position.set(x,y,z);
    scene.add(lamp);
  }
  sun(-5,9,-3,0xffe6c6,3.8);
  sun(3,3,-7,0xb8deff,2.6);
  sun(-3,1,6,0xc0dbff,1.25);
  const pulse = new THREE.PointLight(0x5cffff,0,85,1.6);
  rig.add(pulse);

  const matrix = new THREE.Matrix4(), rotation = new THREE.Euler();
  const tint = new THREE.Color();
  // Corner triplets for the flat faces of a chamfered cube. Each corner has
  // one vertex per axis. The corners and edges can then each be a single face.
  const beveled = [], plain = [];
  function face(target,a,b,c,d) {
    target.push(a,b,c);
    if (d!==undefined) target.push(c,d,a);
  }
  for (let a=0; a<3; a++) {
    const b=(a+1)%3, c=(a+2)%3;
    for (let i=0; i<2; i++) {
      const o=i<<a, v=(1<<b), u=(1<<c);
      const corners=i ? [o,o+v,o+u+v,o+u] : [o,o+u,o+u+v,o+v];
      face(plain,...corners);
      face(beveled,...corners.map(k=>3*k+a));
      for(let j=0; j<2; j++) {
        const k=3*(o+(j<<b)), l=k+3*u;
        if(i===j) face(beveled,k+a,k+b,l+b,l+a);
        else face(beveled,k+b,k+a,l+a,l+b);
      }
    }
  }
  for(let i=0; i<8; i++) {
    let v=i*3;
    if((i&1)^((i>>1)&1)^((i>>2)&1)) face(beveled,v,v+1,v+2);
    else face(beveled,v,v+2,v+1);
  }
  const corner=Array.from({length:24},()=>new THREE.Vector3());
  function batch(parent) {
    const group = new THREE.Group();
    parent.add(group);
    const buffers = [{p:[],c:[],mat:paint}, {p:[],c:[],mat:light}];
    function block(color,x,y,z,w,h,d,r=0,rx=0,ry=0,rz=0,glow=false) {
      const buf = buffers[glow ? 1:0];
      matrix.makeRotationFromEuler(rotation.set(rx,ry,rz,'YXZ'));
      matrix.setPosition(x,y,z);
      tint.setHex(color);
      r = Math.min(r,w*.49,h*.49,d*.49);
      for (let i=0; i<8; i++) {
        const sx=(i&1)?1:-1, sy=(i&2)?1:-1, sz=(i&4)?1:-1;
        if(!r) corner[i].set(sx*w/2,sy*h/2,sz*d/2).applyMatrix4(matrix);
        else {
          corner[i*3].set(sx*w/2,sy*(h/2-r),sz*(d/2-r)).applyMatrix4(matrix);
          corner[i*3+1].set(sx*(w/2-r),sy*h/2,sz*(d/2-r)).applyMatrix4(matrix);
          corner[i*3+2].set(sx*(w/2-r),sy*(h/2-r),sz*d/2).applyMatrix4(matrix);
        }
      }
      for(const idx of (r?beveled:plain)) {
        const point=corner[idx];
        buf.p.push(point.x,point.y,point.z);
        buf.c.push(tint.r,tint.g,tint.b);
      }
    }
    function glow(color,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
      const start=buffers[1].c.length/3;
      block(color,x,y,z,w,h,d,0,rx,ry,rz,true);
      return start;
    }
    function rim(color,x,y,z,r,w,d,count=8,first=0,last=count,lit=false) {
      const buf=buffers[lit ? 1:0];
      tint.setHex(color);
      for (let j=first; j<last; j++) {
        for(let i=0; i<8; i++) {
          const a=(j+((i&1)?.5:-.5))*2*PI/count;
          const dist=(r+((i&2)?w/2:-w/2))/cos(PI/count);
          corner[i].set(x+sin(a)*dist,y+cos(a)*dist,z+((i&4)?d/2:-d/2));
        }
        for(const idx of plain) {
          const point=corner[idx];
          buf.p.push(point.x,point.y,point.z);
          buf.c.push(tint.r,tint.g,tint.b);
        }
      }
    }
    function finish() {
      for (const {p,c,mat} of buffers) {
        if (!p.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
        geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
        if (mat===paint) geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo,mat);
        mesh.frustumCulled = false;
        group.add(mesh);
      }
      return group;
    }
    function facet(color,polygon,side,lit=false) {
      const buf=buffers[lit?1:0];
      tint.setHex(color);
      for(let i=1;i<polygon.length-1;i++){
        for(const n of (side>0?[0,i+1,i]:[0,i,i+1])){
          buf.p.push(...polygon[n]);
          buf.c.push(tint.r,tint.g,tint.b);
        }
      }
    }
    return {block,glow,rim,finish,facet};
  }

  function chassis(parent,model) {
    const {block:b,glow:g,rim,finish} = batch(parent);
    const compact=model===1, long=model===2;
    const c = long ? alloy : orange;
    const front = compact ? -56 : long ? -107 : -78;
    const span = compact ? 27:long ? 72:46;
    const center = front + span/2;
    const rail = long ? -29 : compact ? -20 : -25;
    // Layered shell and inset backlit side panels.
    b(rubber, 0,-1.7,-9,15,12,52,1.3);
    b(edge, 0,-1,-10,17,14,39,1.6);
    b(slate, 0,1.4,-12,17.4,11.1,33,1.3);
    b(ink,0,-.7,9,16.3,14,14,2);
    b(slate,0,4.7,6,14,4.8,11,1);
    b(edge,0,1.3,16,12,8,.75,.32);
    b(slate,0,1.3,16.3,11,7,1,.4);
    b(ink,0,1.3,16.8,9.3,5.25,.25,.1);
    for(let i=-1;i<=1;i++) b(orange,i*1.52,1.47,17,.8,2.4,.15,0,0,0,-.38);
    b(edge,0,0,11,17,13,1.8,.4);
    b(ink,0,5.25,-11,15.3,5,32,1);
    const bars=[], segments=long ? 4:6;
    if(compact) {
      b(shadow,0,7.45,-8,8.5,1.18,19.5,.4);
      for(let s of [-1,1]) {
        b(slate,2.2*s,8.2,-8,3.8,1.45,17.4,.52);
        b(ink,2.2*s,8.67,-8,2.9,.76,16,.22);
        for(let i=0;i<segments;i++)
          bars.push(g(ice,2.2*s,9.07,-14+i*2.39,1.2,.12,2.11));
        b(edge,2.2*s,8.92,-3,3.33,.68,.89,.16);
      }
    } else {
      b(shadow,0,7.8,-7,6.35,.42,19,.14);
      b(slateHi,0,8,-7,5.4,.28,17,.11);
      b(edge,0,8.2,-7,4.7,.3,16,.1);
      for(let i=0; i<segments; i++) {
        bars.push(g(i===0?plasma:ice,0,8.4,-14.5+(i+.5)*14/segments,3.3,.14,14/segments-.94));
      }
    }
    for (const s of [-1,1]) {
      b(compact?ink:c,6.5*s,4.7,-9,5.05,5.4,26,1);
      if (compact) {
        b(edge,9.05*s,4.78,-10,.8,4.17,11,.33);
        for(let j=0;j<4;j++) b(orange,9.66*s,4.78,-13.6+2.42*j,.99,3.62,1.46,.27,-.32);
        b(orange,6.1*s,7.34,-10,2.04,.6,13,.25);
      } else {
        for(let j=-1;j<=1;j++) b(long?slate:white,9.056*s,4.7,-9.62+2.26*j,.1,2.61,1.35,0,-.16);
        b(long?orange:steel,5.52*s,7.32,-6.8,2.48,.46,7.39,.16);
        b(edge,5.52*s,7.51,-6.8,1.64,.27,6.08,.12);
      }
      b(red,8.7*s,1.9,-8,.5,1.3,27);
      b(ink,8.6*s,-1.8,-10,1.2,6.4,25,.5);
      b(steel,8.9*s,4.6,-17,.45,3.1,2.9,.35);
      b(edge,9.2*s,4.6,-17,.41,1.6,1.5,.18);
      b(slate,6.5*s,5.5,.5,5.25,4.5,2,.38);
      b(ink,6.5*s,5.5,-1.7,5.25,4.5,1.12,.25);
      b(edge,4.05*s,7.25,-9,.45,.77,24);
      b(shadow,9.2*s,-1.2,-6.65,.42,4,11,.2);
      for(let i=0; i<3; i++)
        g(i===2 ? plasma:ice,9.46*s,-1.15,-3.3-i*3.1,.12,2.55,1.72,-.31);
      b(slateHi,8.7*s,-4.7,-17.5,1.5,2.5,8,.35);
      b(shadow,8.9*s,-1.6,-28,1.6,9,10,.4);
      b(slateHi,9.52*s,-1.5,-28,1.33,7.6,8,.43);
      b(slate,10.06*s,-1.5,-28,.6,6.1,6,.28);
      b(edge,10.3*s,-1.65,-28,.47,3.9,4.2,.22);
      b(orange,10.6*s,-1.65,-28,.24,2.45,2.54,.22);
      b(edge,s*5.7,1.8,-26,5.4,11.1,8,.7);
      b(slate,5.7*s,6.2,-26,5.5,3.2,5,.48);
    }

    // Distinct silhouettes: an orange wedge, split short emitter or pearl prism.
    b(edge,0,0,center,12,11.3,span+4,1.32);
    b(ink,0,-4,center,13.4,6.5,span,1.1);
    b(slate,0,3.7,center+1,13.55,5.65,span,1.22);
    b(shadow,0,6.2,center,6,1.55,span,.45);
    for (const s of [-1,1]) {
      b(c,5.92*s,.6,center+3,3,9.7,span-5,.74);
      b(edge,6.33*s,5.44,center+3,2.15,1.44,span-3,.29);
      b(edge,s*7.26,1,center+1.5,.65,3.55,span-14,.32);
      g(ice,s*7.65,1,center+.7,.15,.9,span-18);
      b(ink,6.7*s,-4.2,center+.6,1.9,3.65,span-10,.6);
      b(steel,7.32*s,-4.1,front+12,.8,2,2,.3);
      if(!compact) {
        for(let i=0;i<4;i++) b(slate,5.21*s,5.49,center+4+i*3,2.55,1.77,1.62,.31);
      }
      b(orange,s*7.05,-1.22,front+2.56,1.42,8,7,.4);
      b(edge,s*6.86,1.84,front+6.48,2,7.36,1.72,.34);
    }
    const marks=compact?3:long?10:6;
    for(let i=0; i<marks; i++)
      b(i<1?steel:slate,0,7.13,front+8+i*5.1,5.52,1.18,3,.2);
    b(ink,0,0,front,15,13,8,1.5);
    b(orange,0,3.8,front,14,6.5,4,1);
    b(slate,0,0,front-4,13.55,12.5,2,.44);
    const nose = long ? -142:compact?-75:-108;
    const gap = front-nose;
    b(rubber,0,0,nose+gap/2,7,7,gap,1.55);
    b(steel,0,0,nose+gap*.55,7.76,7.76,gap*.31,1.25);
    for(let s of [-1,1]) {
      b(edge,s*4.2,0,nose+gap*.5,2.6,8.6,gap-3,.55);
      g(ice,s*4.2,4.36,nose+gap*.5,1.34,.3,gap-6);
      if(long) {
        b(alloy,s*5.75,-1.25,nose+15,2.4,5.8,20,.65);
        b(orange,s*5.75,-1.25,nose+21,2.52,6,2.3,.2);
      }
    }
    b(edge,0,0,nose+2,12,11.8,8,2.1);
    b(compact?orange:slate,0,0,nose+3,12.5,12.2,3,1.6);
    b(orange,0,0,nose,11.65,11.4,1.2,1.4);
    g(ice,0,0,nose-2,9,8.8,.78);

    // Glass-free hologram corner brackets leave the HUD reticle unobstructed.
    const ey = long ? 16.8:compact ? 12.9:14.5;
    b(edge,0,6.4,rail,14,2.2,long?21:10,.33);
    b(slate,0,7.55,rail,11.6,2.44,long?18:8,.3);
    if(long) {
      rim(rubber,0,ey,rail,8.1,2.2,19,12);
      rim(slate,0,ey,rail-6,8.87,1.33,5,12);
      rim(orange,0,ey,rail-2,8.89,.71,2.4,12);
      rim(ink,0,ey,rail+8,8.84,1.9,3.6,12);
      rim(steel,0,ey,rail+10,8.23,.52,.65,12);
      rim(ice,0,ey,rail+9.77,7.1,.3,.2,12,0,12,true);
      for(let i=0; i<4;i++)
        g(plasma,6.47*sin(i*PI/2),ey+6.47*cos(i*PI/2),rail+10.2,.41,1.73,.26,0,0,-i*PI/2);
    } else {
      const first=compact?2:0, last=compact?7:8;
      rim(edge,0,ey,rail,5.96,1.75,6.8,8,first,last);
      rim(slateHi,0,ey,rail-1,6.56,.85,3.62,8,first,last);
      rim(ink,0,ey,rail+3,6.14,1.66,1.4,8,first,last);
      for(const s of [-1,1]) {
        b(edge,s*6.25,ey-2.95,rail,2.42,6.6,7.6,.41);
        b(compact?orange:slate,s*6.25,ey-2.95,rail+.51,2.58,4.77,7.25,.25);
        g(ice,s*6.12,ey,rail+4.24,1.42,.84,.33);
        b(steel,s*5.88,ey-3.77,rail+4.16,1.33,1.24,.39,.2);
      }
      if (!compact) {
        b(orange,0,ey+6.73,rail+.43,5.39,.97,4.73,.18);
        g(ice,0,ey-5.89,rail+3.99,.86,1.25,.38);
      }
    }
    const shell=finish();
    const leds=shell.children.find(m=>m.material===light).geometry.attributes.color;
    let lastLevel=-1;
    function setCharge(charge) {
      const level=Math.ceil(charge*segments);
      if (level===lastLevel) return;
      lastLevel=level;
      for(let i=0; i<bars.length; i++) {
        const pos=i%segments;
        tint.setHex(pos>=level ? 0x203444 : level===1 ? 0xff7621 : pos===0 ? plasma:ice);
        for(let j=bars[i]; j<bars[i]+plain.length; j++) leds.setXYZ(j,tint.r,tint.g,tint.b);
      }
      leds.needsUpdate=true;
    }
    return {ey,nose,setCharge};
  }

  // Light bars on the arcade shells match the current charge in the HUD.
  function gauge(shell, bars) {
    const colors=shell.children.find(m=>m.material===light).geometry.attributes.color;
    let last=-1;
    return fraction=>{
      const level=Math.ceil(bars.length*fraction);
      if(last===level)return;
      last=level;
      for(let i=0;i<bars.length;i++){
        tint.setHex(i>=level?0x203444:level===1?orange:i===0?plasma:ice);
        for(let j=bars[i];j<bars[i]+plain.length;j++)colors.setXYZ(j,tint.r,tint.g,tint.b);
      }
      colors.needsUpdate=true;
    };
  }

  function boom(parent) {
    const {block:b,glow:g,finish}=batch(parent);
    const cherry=0xd72c23, coral=0xff4b29, amber=0xffad26;
    // Wide shield, twin banks of luminous charges and open square brackets.
    b(ink,0,-1,-21,18,14,57,1.9);
    b(edge,0,1,-7,19,12,32,1.65);
    b(coral,0,4.2,-6.8,18,7.9,32,1.6);
    b(slate,0,.4,7,17,12,8,1.35);
    b(rubber,0,1.4,11,13,7.4,2,.61);
    for(let i=-1;i<=1;i++)b(amber,i*2.15,1.7,12.05,1.25,3.8,.29,0,0,0,-.32);
    b(edge,0,6.6,-7.2,10.6,4.1,26,.8);
    b(ink,0,8.35,-7.2,8.8,.91,18,.24);
    const bars=[];
    for(const s of [-1,1]){
      b(shadow,s*5.31,.1,-57,10.3,12.7,63,2.4);
      b(slate,s*5.31,1.1,-58,9.76,11,51,2);
      b(cherry,s*5.31,2.12,-61,9.58,9.34,32,1.33);
      b(coral,s*5.31,1.15,-47,10,11,5,1.28);
      b(edge,s*5.31,5.88,-55,5.54,2.52,49,.55);
      g(ice,s*5.31,7.2,-59,1.25,.25,35);
      b(orange,s*5.31,.3,-82,10.1,12.35,7,1.42);
      b(rubber,s*5.31,.3,-87,9.74,11.44,6,1.5);
      b(amber,s*5.31,6.1,-82,4.14,.91,2.6,.24);
      b(edge,s*9,1,-15,3.34,11.62,31,.85);
      b(cherry,s*9,1,-14,3.52,9.52,27,.64);
      b(edge,s*10.8,1.2,-15.6,.64,5.75,22,.27);
      for(let j=0;j<5;j++)b(j===0?amber:coral,s*11.37,1.35,-22.3+j*3.54,.88,4.5,2,.25,-.28);
      for(let j=0;j<3;j++)b(white,s*7,8,-11+j*2.7,2.5,.49,1.4,0,0,.25*s);
      b(slate,s*6.8,5.7,-23,6,5.4,6,.83);
      b(edge,s*7.3,10.8,-23,3.82,8.4,5.7,.58,0,0,-.22*s);
      b(coral,s*8,14.4,-23,3.53,4.5,5.32,.56);
      g(ice,s*8,14.8,-20.3,2.17,1.32,.2);
    }
    for(let i=0;i<6;i++)bars.push(g(ice,0,8.85,-14+i*2.68,6.5,.17,1.65));
    b(ink,0,-4.9,-51,20,7.3,24,1.65);
    b(slate,0,-6.3,-53,20.84,7.32,15,1.46);
    b(coral,0,-6.81,-47,21.5,7,4.22,1.32);
    b(edge,0,7.4,-79,4.8,2.39,7.8,.57);
    g(amber,0,9.02,-78,2.62,1.54,4);
    return {ey:14.8,nose:-90,setCharge:gauge(finish(),bars)};
  }

  function sidearm(parent,id){
    const {block:b,glow:g,rim,finish}=batch(parent);
    const heavy=id===5, speed=id===6;
    const accent=heavy?0xfcaf39:speed?0x8e61ff:0x1686e9;
    const trim=heavy?white:speed?0x47ffc4:ice;
    const shell=heavy?alloy:speed?ink:slate;
    const width=heavy?14.1:speed?12.4:11;
    const nose=heavy?-54:speed?-41:-36;
    const rear=-9, span=rear-nose, center=nose+span*.5, half=width*.5;
    b(rubber,0,-6,-16,width-2,18.55,13,1.5,-.17);
    b(edge,0,-1.7,center,width,10.9,span,1.42);
    b(shell,0,2.1,center,width+.2,8.86,span+.36,1.53);
    b(ink,0,-4.6,center,width+.5,4.48,span-2.6,.84);
    b(accent,0,2,nose+5,width+.66,9.54,6,1.5);
    b(slate,0,1.5,nose+1,width+.7,9.54,3,1.5);
    b(rubber,0,1.4,rear-.16,width+.2,9.6,3.4,1.15);
    b(ink,0,1.46,rear+1.48,width-1.6,7.4,.74,.34);
    b(edge,0,6.12,center,5.65,1.74,span-4,.44);
    const bars=[];
    for(let j=0;j<4;j++)bars.push(g(ice,-2.62+j*1.74,1.2,rear+1.87,1.2,2.64,.25));
    for(const s of [-1,1]){
      b(accent,s*(half-.42),3.7,center,2.52,5.58,span-7,.63);
      b(slate,s*(half-.65),1.2,-14,2.86,9.37,5.74,.65);
      for(let j=0;j<3;j++)b(edge,s*(half+.74),1.62,-15.8+j*1.58,.59,6.5,.69,.1,-.23);
      b(shadow,s*(half+.6),2.5,center-2,.73,3.4,span*.36,.29);
      g(trim,s*(half+1.04),2.62,center-2,.24,1.07,span*.31);
      b(edge,s*3.92,7.61,-12,3,3.4,4,.43);
      g(trim,s*3.92,7.97,-9.93,1.7,1.21,.38);
      if(heavy){
        b(accent,s*4.04,6.48,center,2.08,1.21,span-7,.42);
        for(let j=0;j<4;j++)b(ink,s*4.05,7.11,nose+12+j*4,2.19,.44,2.5,.14);
        b(ink,s*6.3,-4.1,nose+12,3.25,5.62,20,.78);
        b(accent,s*6.41,-4.4,nose+6.6,3.52,4.81,5.7,.45);
      }else if(speed){
        b(ink,s*6.42,-.8,center-3,3.82,7.72,13,.44);
        for(let j=0;j<3;j++)g(trim,s*8.46,-.61,center-7+j*3,.27,4.12,1.37,-.29);
      }else{
        b(steel,s*3.82,6.64,-21,1.9,.45,6.1,.19);
      }
    }
    if(speed){
      rim(edge,0,12.4,-18,5.63,1.55,4,8,2,7);
      rim(accent,0,12.4,-18,6.1,.96,2,8,2,7);
      for(let s of [-1,1])g(trim,s*5.55,12.4,-15.9,1.1,.89,.34);
    }
    b(edge,0,7.4,nose+4,3.75,2.71,4.54,.47);
    g(trim,0,8.94,nose+4.25,1.42,1.44,3.26);
    b(accent,0,7.07,-17,4.46,.47,1.25,.18);
    return {ey:speed?12.4:10.85,nose,setCharge:gauge(finish(),bars)};
  }

  function blade(parent){
    const {block:b,glow:g,facet,finish}=batch(parent);
    // Flat-cut faces share a luminous border. All coordinates are local
    // to the gloved hand so the slash rotates around the wrist.
    const tip=[2.5,46,0], p=[-5,10,0], q=[5,10,0], r=[-5,33,0], t=[5,37,0];
    for(const s of [-1,1]){
      const ridge=[-1.8,10,1.45*s],end=[-1.8,31,1.45*s];
      facet(alloy,[p,r,end,ridge],s);
      facet(steel,[ridge,end,t,q],s);
      facet(white,[end,r,tip],s);
      facet(slateHi,[t,end,tip],s);
      facet(ice,[[-5.25,10,0],[-5.25,33,0],[-4.18,32.8,s*.44],[-4.18,10,s*.44]],s,true);
      facet(plasma,[[-5.25,33,0],tip,[-4.18,32.8,s*.44]],s,true);
      b(ink,.55,20,s*1.27,2.88,17,.4,.15,0,-.18*s);
      g(ice,.35,22,s*1.59,1.14,11,.1);
      for(let j=0;j<3;j++)b(orange,2.93,14+j*2.8,s*.56,2.32,1.19,.39,0,0,-.18*s,-.22);
    }
    b(edge,0,.55,0,6.4,23.2,5.8,1.12);
    b(orange,0,-10.31,0,7.14,2.75,6.77,.59);
    b(ink,0,10,0,12.56,6.28,5.48,1.18);
    b(orange,0,8.25,0,16.9,2.47,6.18,.47);
    b(shadow,0,7.08,0,18.52,2.82,7.31,.94);
    g(ice,0,10.44,2.81,5.08,1.3,.51);
    finish();
    return {ey:0,nose:0,setCharge(){}};
  }
  function fist(b) {
    b(rubber,0,0,0,13.6,13,17,2);
    b(ink,-2,1,1,11,12.5,13,1.45);
    for (let i=0; i<4; i++) {
      b(i<2?slate:ink,-5.7,-.94,-6.22+3.72*i,5.8,9.73,3.46,.65,-.04,.02,.08);
      b(rubber,-6.32,-1,-6.22+3.72*i,4.9,5.65,3.5,.4);
    }
    b(slate,-4.92,5.2,.5,6.28,5.43,13,1.2,-.12,.12,-.12);
    b(ink,-5.43,5.7,2.3,6.67,5.5,7.3,1.25,-.11,.16,-.12);
    b(slate,-5.57,8.02,2.64,4.83,1.4,4.31,.32,-.11,.16,-.12);
    b(edge,-5.2,7.89,-1.76,3.81,.58,1.45,.22,-.11,.16,-.12);
  }
  function arm(parent,isLeft,closed=true) {
    const {block:b,glow:g,finish} = batch(parent);
    // Chunky padded fingers, wrist band and two-tone team sleeves.
    if(closed)fist(b);
    else {
      b(rubber,0,1.1,0,12.4,13.2,17.4,2);
      b(ink,0,5.43,.2,12.24,5.88,12.6,1.55);
      b(slate,0,8.35,1.1,8.21,1.36,8.28,.53);
    }
    b(edge,0,-.6,10,14.4,14.3,9,1.24);
    b(navy,0,-.6,36,17.2,17.2,45,1.63);
    b(ink,0,-.6,16,18.55,18.7,7.8,1.27);
    b(orange,0,-.6,18.2,18.86,19.1,2.3,.87);
    b(rubber,0,-.6,13.8,18.93,19.3,2,.81);
    b(slate,0,8.3,16,9,1.8,6.7,.46);
    b(shadow,0,9.02,16,7.92,.88,5.7,.33);
    for(let i=0;i<3;i++) g(ice,-2.16+2.16*i,9.52,16,1.22,.19,2.96);
    b(ink,-6.55,5.34,32,4.78,8.51,20,1.23);
    b(ink,0,-.6,36,18.65,18.91,6,.66);
    b(navy,0,-.6,58,18.25,18.68,41,1.63);
    if (isLeft) {
      b(steel,-6.59,9.42,31,2,.5,9,0,0,-.1);
      b(orange,-6.59,9.51,28,2.01,.5,1.8,0,0,-.1);
    }
    return finish();
  }
  const left=arm(rig,true), right=arm(rig,false);
  right.position.set(1,-12,-6);
  right.rotation.set(.37,.24,.35);
  function makeModel(i) {
    const parent = new THREE.Group();
    parent.visible = false;
    rig.add(parent);
    if(i===7)return {parent,...blade(parent),near:-20,capacity:1};
    const side=i>=4;
    const body=side?sidearm(parent,i):i===3?boom(parent):chassis(parent,i);
    const near=side?-17:i===1?-37:i===2?-58:i===3?-51:-52;
    const cell = batch(parent);
    if(side){
      cell.block(ink,0,-17.29,near+3,10,9,10,1.1);
      cell.block(slate,0,-21.6,near+3,11.5,2.5,11.5,.64);
      cell.glow(ice,0,-20,near+3,10.72,.8,10.72);
    }else{
      cell.block(rubber,0,-7.16,near,11,9,14,1.3);
      cell.block(slate,0,-9,near,12.3,5.1,15,.9);
      cell.glow(ice,0,-12.1,near,11.4,1.2,14.2);
      cell.block(ink,0,-15,near,11.3,5,14,.7);
    }
    return {parent,...body,near,capacity:[30,36,8,6,16,7,22][i],cell:cell.finish()};
  }
  const models=[0,1,2,3,4,5,6,7].map(makeModel);
  const flare = batch(rig);
  flare.glow(0xffffff,0,0,0,8,8,16);
  flare.glow(plasma,0,0,0,10,10,12,0,0,.62);
  for(let i=0;i<7;i++) {
    const a=2*PI*i/7;
    flare.glow(i%2?plasma:ice,10*sin(a),10*cos(a),0,1.5,i%2?13:9,2,0,0,-a);
    flare.glow(ice,19*sin(a),19*cos(a),0,.72,i%2?3:5,1,0,0,-a);
  }
  const burst = flare.finish();
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d');
  const gradient=ctx.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'rgba(230,255,255,.82)');
  gradient.addColorStop(.38,'rgba(93,220,255,.34)');
  gradient.addColorStop(1,'rgba(58,171,255,0)');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,64,64);
  const halo=new THREE.Sprite(new THREE.SpriteMaterial({
    map:new THREE.CanvasTexture(canvas),blending:THREE.AdditiveBlending,depthWrite:false,depthTest:false
  }));
  rig.add(halo);
  // The fuse cube has the same orange armour and bright waist as the world
  // projectile. Its five charge segments count down with the simulation.
  const frag=new THREE.Group();
  scene.add(frag);
  const shell=batch(frag), bars=[];
  shell.block(edge,0,0,0,14.2,14.8,14.2,3.2);
  for(const s of [-1,1]){
    shell.block(red,0,s*3.86,0,14.6,4.27,14.6,1.56);
    shell.block(orange,0,s*3.76,0,14.86,3.67,14.86,1.28);
    shell.block(slate,0,s*6.63,0,11.58,1.65,11.58,.65);
    shell.block(steel,s*4.04,3.8,7.44,.45,1.14,.2,.08);
  }
  shell.glow(0xffde77,0,0,0,14.32,.93,14.32);
  shell.block(rubber,0,3.75,7.44,6.64,2.38,.47,.23);
  for(let i=0;i<5;i++)bars.push(shell.glow(ice,1.16*(i-2),3.75,7.7,.84,1.49,.14));
  shell.block(ink,0,8.06,0,8.12,2.44,7.32,.83);
  shell.block(slateHi,1.47,9.33,0,9.04,.98,3.9,.37);
  shell.block(steel,6.43,6.6,0,1.25,7.3,3.72,.44,0,0,.33);
  shell.block(ink,-2,8.46,3.45,3.29,2.27,1.19,.41);
  shell.glow(0xffb133,-2,8.46,4.11,1.56,.63,.24);
  const grenade=shell.finish(),fuseGauge=gauge(grenade,bars);

  // The left glove hooks the ring. Both travel with the pin until the
  // off-hand drops out of frame. The right hand keeps its grip underneath.
  const pinParts=batch(frag);
  pinParts.rim(alloy,0,0,0,2.54,.56,.63,12);
  pinParts.block(steel,5.3,0,0,5.8,.59,.65,.17);
  pinParts.block(orange,2.84,0,0,1.41,1.47,1.26,.34);
  pinParts.block(slate,-4.76,.11,1.49,8.36,2.5,2.19,.71,0,.21);
  pinParts.block(ink,-1.61,.12,-.14,2.44,2.71,3.93,.74);
  const pin=pinParts.finish(),offHand=arm(pin,true);
  offHand.scale.setScalar(.71);
  offHand.position.set(-11,-3,1);
  offHand.rotation.set(.64,-1.03,-.2,'YXZ');
  const grip=arm(frag,false,false);
  grip.position.set(9,-6,-2);
  grip.rotation.set(.62,.67,.1,'YXZ');
  grip.scale.setScalar(.88);
  const palm=batch(frag);
  palm.block(ink,0,0,0,5.9,8.8,6.69,1.41,0,0,-.55);
  palm.block(slate,-1.58,2.1,2.29,5.56,3.91,3.85,.94,0,.12,-.44);
  palm.block(rubber,-3.89,3.23,2.58,3.6,3.41,3.52,.88,0,.15,-.43);
  const thumb=palm.finish();
  thumb.position.set(7.15,-3.56,5.63);
  const fingers=batch(frag);
  for(let i=0;i<4;i++)fingers.block(rubber,-5.45,4.5-3.1*i,0,14.18,2.99,3.12,.64);
  const knuckles=fingers.finish();
  const curled=batch(knuckles);
  for(let i=0;i<4;i++){
    const y=4.5-3.1*i;
    curled.block(i<2?slate:ink,-.68,y,2.59,3.49,2.92,6.24,.7,0,-.19);
    curled.block(rubber,-1.02,y,6.92-i*.35,3.25,2.82,4.38-i*.68,.61,0,.11);
  }
  const tips=curled.finish();
  knuckles.position.set(5,-3,-7.59);
  tips.position.x=-12;
  const throwDuration=.38;
  let raised=0, pull=0;
  let slash=0, throwTime=0;
  let active=0, flash=0, kick=0, roll=0, phase=0, step=0, run=0, draw=0;
  let wasGrounded=true, jump=0, land=0, model=models[0];
  model.parent.visible=true;
  function select(index) {
    model.parent.visible=false;
    active=index;
    model=models[index];
    model.parent.visible=true;
    clearActions();
    draw=1;
  }
  function clearActions() {kick=roll=flash=slash=throwTime=raised=pull=0;}
  function toss() {throwTime=throwDuration;}
  function fire() {
    if(active===7){slash=.41;return;}
    flash=1;
    kick=Math.min(1.38,kick*.5+[.9,.73,1.34,1.36,.71,1.23,.59][active]);
    roll=(Math.random()-.5)*.11;
    burst.rotation.z=Math.random()*PI;
  }
  function render(renderer,params) {
    const {dt,time,speed,sprint,reload,swayX,swayY,grounded}=params;
    const knife=active===7, pistol=active>=4&&!knife;
    const aim=knife?0:clamp(params.aim,0,1);
    const loose=1-aim;
    const {width,height}=renderer.domElement;
    const aspect=width/height;
    if(camera.aspect!==aspect) {
      camera.aspect=aspect;
      camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(.532*Math.max(1,Math.pow(1.2/aspect,.64))));
      camera.updateProjectionMatrix();
    }
    const settle = 1-exp(-dt*13);
    run=lerp(run,sprint?1:0,settle);
    step=lerp(step,grounded?clamp(speed/6,0,1):0,settle);
    jump=lerp(jump,grounded?0:1,settle);
    if(grounded&&!wasGrounded) land=1;
    wasGrounded=grounded;
    const bob=step*(1+1.33*run)*(1-.91*aim);
    phase=(phase+Math.min(.52,dt*(5+speed*.97)))%(2*PI);
    const bounce=sin(phase*2);
    const idle=sin(time*2.24)*.29*loose;
    const turn=clamp(.27+.73*aspect/1.48,.46,1.08);
    const lower=clamp((1.12-aspect)*16,0,13);
    const hold=sin(PI*clamp(reload,0,1));
    const swap=sin(PI*clamp((reload-.1)/.73,0,1));
    const snap=sin(PI*clamp((reload-.74)/.2,0,1));
    const lift=draw*draw;
    const jolt=kick*(1-.73*aim);
    const lean=run*loose;
    const aimScale=1-.90*aim;
    const handZ=model.near;
    rig.position.set(
      (22.4*turn+sin(phase)*.72*bob+idle*.4-lean*2.9)*loose-swayX*aimScale*1.12-2.45*hold+4.5*lift,
      lerp(-22.2-lower,-model.ey,aim)+idle-.58*bob*bounce-2.68*lean-jump*1.42-land*2.45-17*lift+hold*.66+snap*1.6+swayY*aimScale*.88,
      -35-3*aim+4.8*kick+hold*5.3-7*lean
    );
    rig.rotation.set(
      loose*(.065+.003*bob*bounce-.09*lean)-.27*lift+.052*jolt+.037*jump-.057*land+.174*hold-.057*snap-.013*swayY*aimScale,
      loose*(.041*turn+.45*lean)+roll*jolt*.53+.025*swayX*aimScale+.22*hold-.105*lift,
      loose*(-.102-.22*lean+.018*bob*cos(phase))-.77*hold-.32*lift+roll*jolt+.06*swayX*aimScale, 'YXZ'
    );
    // Keep movement feedback on the arms alone, fading out as the reticle aligns.
    const pose=loose*loose*(1-hold)*(1-lift);
    let brace=0;
    if(params.motion===1 && params.motionLeft>0) {
      const t=1-params.motionLeft/.58;
      const vault=pose*smooth(t,0,.29)*(1-smooth(t,.54,1));
      brace=pose*smooth(t,0,.34)*(1-smooth(t,.49,.95));
      rig.position.x+=2.4*vault;
      rig.position.y-=5.1*vault;
      rig.position.z-=1.4*vault;
      rig.rotation.x-=.087*vault;
      rig.rotation.y-=.084*vault;
      rig.rotation.z-=.16*vault;
    } else if(params.motion===2 && params.motionLeft>0 && params.shake) {
      const t=1-params.motionLeft/.34;
      const impulse=pose*smooth(t,0,.25)*(1-smooth(t,.25,1));
      const lag=impulse*clamp(params.lateralSpeed/9,-1,1);
      rig.position.x-=2.2*lag;
      rig.position.y-=1.55*impulse;
      rig.position.z-=1.25*impulse;
      rig.rotation.x-=.035*impulse;
      rig.rotation.z+=.105*lag;
    }
    const charge=knife?1:clamp((params.ammo??model.capacity)/model.capacity,0,1);
    model.setCharge(lerp(charge,1,clamp((reload-.78)/.18,0,1)));
    left.position.set(-5.55-swap*5.6-8*brace,-12.7-18.4*swap+1.6*brace,handZ+2+11*swap-8.5*brace);
    left.rotation.set(.55+.35*swap-.15*brace,-.71-.27*swap+.09*brace,.04+.62*swap-.19*brace,'YXZ');
    model.cell?.position.set(-5.6*swap,-18.4*swap,11*swap);
    right.position.set(1,-12,pistol?-16:-6);
    right.rotation.set(.37,.24,.35);
    if(active===3){
      rig.rotation.x-=.142*hold;
    }else if(pistol){
      rig.position.y+=2.72*loose;
      rig.position.z-=8.8*loose+3*aim;
      rig.position.x-=3.88*turn*loose;
      rig.rotation.x+=.057*kick;
      rig.rotation.z-=.046*loose;
      left.position.set(-7.3-7*swap,-13.7-17*swap,-19.8+9*swap);
      left.rotation.set(.5,-.56,.11+.48*swap,'YXZ');
    }else if(knife){
      const t=1-slash/.41;
      const wind=sin(PI*clamp(t/.28,0,1));
      const cut=smooth(t,.14,.53)*(1-smooth(t,.55,1));
      const thrust=sin(PI*smooth(t,.11,.72));
      const stride=sin(phase)*run;
      // Angle the blade away from the reticle even in a tall viewport.
      rig.position.x+=.85*lower-.8*turn;
      rig.position.y+=6.2+stride*1.8;
      rig.rotation.y-=.40*lean;
      rig.rotation.z+=.13*lean;
      right.position.set(.4+wind*5-27*turn*cut,-6+wind*6+5*thrust,-16+wind*6-15*thrust-6*stride);
      right.rotation.set(.48-.36*cut,.26-.68*cut,.33+.63*cut);
      model.parent.position.copy(right.position);
      model.parent.rotation.set(-.76-.35*cut,.19+.63*cut,.26-.62*wind+1.28*cut,'YXZ');
      left.position.set(-48*turn-3*cut,-17+stride*3,-25-5*stride);
      left.rotation.set(.5,-.39,.38,'YXZ');
    }
    const cooking=params.fuse>0;
    frag.visible=cooking||throwTime>0;
    if(frag.visible){
      // Do not defer the actual release until an animation frame. A tap
      // with no intervening render still plays the open-hand follow-through.
      const age=GRENADE_FUSE-params.fuse, elapsed=throwDuration-throwTime;
      if(cooking){
        raised=smooth(age,0,.16);
        pull=smooth(age,.17,.4);
      }
      const ready=cooking?raised:lerp(raised,1,smooth(elapsed,0,.09));
      const release=cooking?0:smooth(elapsed,0,.12);
      const cocked=pull*(1-release);
      const follow=cooking?0:smooth(elapsed,.13,throwDuration);
      const thrust=release*(1-follow);
      rig.position.y-=150*ready*(1-follow);
      frag.position.set(
        (21-9*thrust+4*cocked)*turn-swayX+.67*bob*sin(phase),
        -16+idle-bob*bounce*.56+(ready-1)*31+4*thrust-48*follow+1.25*cocked-jump+swayY,
        -60-23*thrust+8*follow
      );
      frag.rotation.set(.19-.22*thrust,.12-.25*thrust,.16+.04*cocked-.35*release,'YXZ');
      grenade.visible=cooking;
      pin.visible=cooking&&age<.46;
      pin.position.set(-9-31*pull,8.51+sin(PI*pull)*4-37*pull*pull,2.12+9*pull);
      pin.rotation.z=.87*pull;
      knuckles.rotation.set(.23*release,-1.05*release,-.4*release,'YXZ');
      tips.rotation.y=-1.31*release;
      thumb.rotation.y=-.83*release;
      if(cooking)fuseGauge(params.fuse/GRENADE_FUSE);
    }
    slash=Math.max(0,slash-dt);
    throwTime=Math.max(0,throwTime-dt);
    burst.position.set(0,1.6,model.nose-7);
    burst.visible=flash>.02;
    burst.scale.setScalar(flash*(pistol?.64:active===2||active===3?1.24:1)*(1-.32*aim));
    pulse.position.set(-6,13,model.nose-1);
    pulse.intensity=flash*2050;
    halo.position.copy(burst.position);
    halo.scale.setScalar((79-27*aim)*flash);
    halo.visible=burst.visible;
    halo.material.opacity=flash*(.62-.19*aim);
    renderer.render(scene,camera);
    flash=Math.max(0,flash-dt*18);
    kick*=exp(-dt*(active===2||active===3||active===5?13:22));
    land*=exp(-dt*13);
    draw=Math.max(0,draw-dt*3.3);
  }
  return {render,select,fire,prime:clearActions,toss};
}
