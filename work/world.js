import * as T from 'three'

// Shared static scenery for Alpine Relay, Neon District and Red Canyon.
// Geometry and collision are authored together. All CPU/GPU tiers get the
// same walls, spawn points, shortcuts and objective positions.
export function world(scene,low,options){
 const {x:X,z:Z,ground,sky,horizon,sun=0xffecd4,fog=horizon,light=[-50,60,-24],night=false}=options
 const walls=[],bounds={x:X,z:Z}
 const radius=Math.ceil(Math.hypot(X,Z))+8
 const key=new T.DirectionalLight(sun,night?1.84:2.9)
 key.position.set(...light).setLength(radius+46)
 key.castShadow=!low
 key.shadow.mapSize.set(2048,2048)
 Object.assign(key.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius,near:1,far:2*radius+85})
 key.shadow.camera.updateProjectionMatrix()
 key.shadow.normalBias=.043;key.shadow.bias=-.00015
 const ambient=new T.HemisphereLight(night?0xcbd6ff:0xcfebff,night?0xaf8ec0:0xc2b7ad,night?2.16:1.55)
 const fill=new T.DirectionalLight(night?0xffabef:0xffe6cc,night?.77:.58)
 fill.position.set(-light[0],14,-light[2])
 scene.add(key,ambient,fill)
 scene.background=new T.Color(horizon)
 scene.fog=new T.FogExp2(fog,night?.0084:.0074)
 const sunDir=key.position.clone().normalize(),fillDir=fill.position.clone().normalize()
 const dome=new T.Mesh(new T.SphereGeometry(1,32,14),new T.ShaderMaterial({
  depthWrite:false,side:T.BackSide,
  uniforms:{topColor:{value:new T.Color(sky)},edge:{value:new T.Color(horizon)},lightColor:{value:key.color},sunDir:{value:sunDir}},
  vertexShader:`varying vec3 v;void main(){v=position;gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;}`,
  fragmentShader:`varying vec3 v;uniform vec3 topColor,edge,lightColor,sunDir;
   void main(){
    vec3 n=normalize(v);
    float h=max(n.y,0.);
    float a=max(0.,dot(n,sunDir));
    vec3 c=mix(edge,topColor,smoothstep(.0,.84,sqrt(h)));
    c+=lightColor*(.17*pow(a,9.)+.36*pow(a,140.)+.95*smoothstep(.9984,.9989,a));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
   }`
 }))
 dome.frustumCulled=false;dome.renderOrder=10;scene.add(dome)
 const batch=()=>({p:[],n:[],c:[],uv:[],i:[]})
 const near=batch(),back=batch(),neon=batch(),signs=batch()
 let distant=false,lit=false
 const far=(value=true)=>{distant=value}
 const glow=(value=true)=>{lit=value}
 const cube=new T.BoxGeometry(),cylinders=new Map(),paint=new T.Color(),tint=new T.Color(),normal=new T.Vector3(),p=new T.Vector3()
 const q=new T.Quaternion(),up=new T.Vector3(0,1,0),dir=new T.Vector3()
 function primitive(mesh,x,y,z,w,h,d,color,angle){
  const b=lit?neon:distant?back:near
  if(typeof angle==='number')q.setFromAxisAngle(up,angle)
  else q.copy(angle)
  const {position,normal:ns}=mesh.attributes,indices=mesh.index.array
  const base=b.p.length/3
  paint.set(color)
  for(let i=0;i<position.count;i++){
   p.fromBufferAttribute(position,i)
   p.set(p.x*w,p.y*h,p.z*d).applyQuaternion(q)
   p.x+=x;p.y+=y;p.z+=z
   b.p.push(p.x,p.y,p.z)
   normal.fromBufferAttribute(ns,i)
   if(mesh!==cube){normal.y/=h;normal.normalize()}
   normal.applyQuaternion(q)
   if(!low&&!lit)b.n.push(normal.x,normal.y,normal.z)
   let occlusion=lit?1:.79+.21*Math.min(1,Math.max(0,p.y*.82))
   if(low&&!lit){
    // Bake static light into the low-detail mesh, including our skylight
    // and a contact gradient at the base of walls.
    const diffuse=Math.max(0,normal.dot(sunDir))*key.intensity,edge=Math.max(0,normal.dot(fillDir))*fill.intensity
    tint.copy(ambient.groundColor).lerp(ambient.color,.5+.5*normal.y).multiplyScalar(ambient.intensity)
    tint.r+=keyVec.r*diffuse+fillVec.r*edge
    tint.g+=keyVec.g*diffuse+fillVec.g*edge
    tint.b+=keyVec.b*diffuse+fillVec.b*edge
    tint.multiply(paint).multiplyScalar(occlusion/Math.PI)
    b.c.push(tint.r,tint.g,tint.b)
   }else b.c.push(paint.r*occlusion,paint.g*occlusion,paint.b*occlusion)
  }
  for(let i=0;i<indices.length;i++)b.i.push(base+indices[i])
 }
 const keyVec=key.color,fillVec=fill.color
 function box(x,y,z,w,h,d,color,yaw=0){primitive(cube,x,y,z,w,h,d,color,yaw)}
 function wall(x,z,w,d,h){const obstacle={x,z,w,d,h};walls.push(obstacle);return obstacle}
 function solid(x,z,w,d,h,color){box(x,h/2,z,w,h,d,color);return wall(x,z,w,d,h)}
 function beam(x1,y1,z1,x2,y2,z2,width,depth,color){
  dir.set(x2-x1,y2-y1,z2-z1)
  const length=dir.length()
  if(length<.0001)return
  q.setFromUnitVectors(up,dir.normalize())
  box((x1+x2)/2,(y1+y2)/2,(z1+z2)/2,width,length,depth,color,q)
 }
 function cyl(x,y,z,top,bottom,h,sides,color,yaw=0){
  const key=top+','+bottom+','+sides
  if(!cylinders.has(key))cylinders.set(key,new T.CylinderGeometry(top,bottom,1,sides))
  primitive(cylinders.get(key),x,y,z,1,h,1,color,yaw)
 }
 const sheet=typeof document==='undefined'?null:document.createElement('canvas')
 const ctx=sheet?.getContext('2d'),words=new Map()
 const cell=low?176:256,rows=16,cols=8
 if(ctx){sheet.width=cell*cols;sheet.height=cell/2*rows}
 const css=c=>'#'+paint.set(c).getHexString()
 function label(x,y,z,width,height,text,ink=0xffffff,paper=null,yaw=0){
  if(!ctx)return
  const name=[text,ink,paper].join('|')
  if(!words.has(name)){
   const index=words.size
   if(index>=rows*cols)return
   words.set(name,index)
   ctx.save()
   ctx.translate(index%cols*cell,Math.floor(index/cols)*cell/2)
   ctx.scale(cell/256,cell/256)
   if(paper!=null){ctx.fillStyle=css(paper);ctx.fillRect(1,1,254,126)}
   ctx.fillStyle=css(ink);ctx.font='800 108px BC, Arial, sans-serif'
   const m=ctx.measureText(text)
   ctx.translate(128,64);ctx.scale(227/Math.max(1,m.width),92/Math.max(1,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent))
   ctx.fillText(text,-m.width/2,(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2)
   ctx.restore()
  }
  const i=words.get(name),base=signs.p.length/3
  for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
   signs.p.push(x+(u-.5)*width*Math.cos(yaw),y+(v-.5)*height,z-(u-.5)*width*Math.sin(yaw))
   signs.uv.push((i%cols+.013+u*.974)/cols,1-(Math.floor(i/cols)+.023+(1-v)*.954)/rows)
  }
  signs.i.push(base,base+1,base+2,base,base+2,base+3)
 }
 function emit(b,material,shadow=false){
  if(!b.i.length)return
  const geo=new T.BufferGeometry()
  for(const [name,list,stride] of [['position',b.p,3],['normal',b.n,3],['color',b.c,3],['uv',b.uv,2]]){
   if(list.length)geo.setAttribute(name,new T.Float32BufferAttribute(list,stride))
  }
  geo.setIndex(b.i)
  const part=new T.Mesh(geo,material)
  part.castShadow=part.receiveShadow=shadow&&!low
  if(b===back)part.renderOrder=2
  scene.add(part)
 }
 function floor(){
  // Fine, deterministic grain and edge softening also provide contact
  // shadows on machines where the shadow map is disabled.
  const spanX=2*(X+1),spanZ=2*(Z+1)
  const mat=low?new T.MeshBasicMaterial({color:ground}):new T.MeshLambertMaterial({color:ground})
  if(ctx){
   const tile=document.createElement('canvas')
   const res=low?768:1536
   tile.width=tile.height=res
   const c=tile.getContext('2d'),img=c.createImageData(res,res)
   let seed=X*31+Z
   for(let i=0;i<img.data.length;i+=4){
    seed=Math.imul(seed,1664525)+1013904223|0
    img.data[i]=img.data[i+1]=img.data[i+2]=240+(seed>>>28);img.data[i+3]=255
   }
   c.putImageData(img,0,0)
   c.translate(res/2,res/2);c.scale(res/spanX,res/spanZ)
   if(options.surface){c.save();options.surface(c);c.restore()}
   for(const w of walls){
    c.fillStyle='rgba(20,29,53,.037)'
    for(let d=.07;d<.94;d+=.135)c.fillRect(w.x-w.w/2-d,w.z-w.d/2-d,w.w+d*2,w.d+d*2)
   }
   mat.map=new T.CanvasTexture(tile);mat.map.colorSpace=T.SRGBColorSpace
   mat.map.anisotropy=low?2:4
  }
  const g=new T.Mesh(new T.PlaneGeometry(spanX,spanZ),mat)
  g.rotation.x=-Math.PI/2;g.receiveShadow=!low;scene.add(g)
 }
 function finish(home,zones,patrol=[]){
  floor()
  const main=low?new T.MeshBasicMaterial({vertexColors:true}):new T.MeshLambertMaterial({vertexColors:true})
  emit(near,main,true);emit(back,main);emit(neon,new T.MeshBasicMaterial({vertexColors:true}))
  if(ctx&&words.size){
   const tex=new T.CanvasTexture(sheet);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=low?2:4
   emit(signs,new T.MeshBasicMaterial({map:tex,alphaTest:.39,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
  }
  cube.dispose()
  for(const geo of cylinders.values())geo.dispose()
  const points=(pairs,side=1)=>pairs.map(([x,z])=>({x:x*side,y:0,z:z*side}))
  return {bounds,walls,spawns:[points(home),points(home,-1)],zones:points(zones),patrol:points(patrol)}
 }
 return {box,wall,solid,beam,cyl,label,far,glow,finish}
}
