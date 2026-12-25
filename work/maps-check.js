// Run with node maps-check.js. Add --full to play both modes to completion.
import {maps} from './map-info.js'
import assert from 'node:assert/strict'
import {Raycaster,Scene,Vector3} from 'three'
import {inside,dist,R,prep} from './navigation.js'

// Keep map generation and simulated matches independent of test order.
let seed=0x5ca7a
const originalRandom=Math.random
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
const {Session,modes,clearView}=await import('./sim.js')
const {createMatch}=await import('./arena.js')
Math.random=originalRandom
const {buildMap}=await import('./maps.js')
const full=process.argv.includes('--full')
const players=[0,5].map(id=>({id,name:'Player'+id,slot:0,secondary:4}))
const idle={right:0,forward:0}
const dt=1/120
const transport=p=>JSON.parse(JSON.stringify(p))
const names=new Set()

function free(map,p,radius=R-1e-6){
 return Math.abs(p.x)<=map.bounds.x-radius&&Math.abs(p.z)<=map.bounds.z-radius&&
  !map.walls.some(w=>(p.y||0)+.015001<w.h&&inside(w,p.x,p.z,radius))
}

function checkRoute(map,from,to){
 // Follow the same corner graph as bots, checking the actual body width.
 let point=from
 const visited=new Set()
 while(dist(point,to)>.01){
  const next=map.next(point,to)
  assert(next&&!visited.has(next),'No route from '+JSON.stringify(from)+' to '+JSON.stringify(to))
  visited.add(next)
  const steps=Math.ceil(dist(point,next)*8)
  for(let i=1;i<=steps;i++){
   const x=point.x+(next.x-point.x)*i/steps,z=point.z+(next.z-point.z)*i/steps
   assert(free(map,{x,z}),'Obstructed route at '+[x,z])
  }
  point=next
 }
}

function checkedMap(id,low){
 const scene=new Scene()
 const map=buildMap(scene,low,id)
 // All three frontier layouts have an open perimeter lane. Test the actual
 // meshes too, since distant scenery can cross the fence without a hitbox.
 if(id>=4&&id<=6){
  scene.updateMatrixWorld()
  const x=map.bounds.x-R,z=map.bounds.z-R
  for(const s of [-1,1])for(const y of [1.14,1.65]){
   const origin=new Vector3(s*x,y,s*z)
   for(const [dir,range] of [[new Vector3(-s,0,0),2*x],[new Vector3(0,0,-s),2*z]]){
    const hits=new Raycaster(origin,dir,0,range).intersectObjects(scene.children)
    assert.equal(hits.length,0,map.name+' scenery blocks the perimeter at '+hits[0]?.point.toArray())
   }
  }
 }
 return map
}

function checkLayout(id){
 const map=checkedMap(id,false)
 assert.equal(map.id,id)
 assert(map.name&&!names.has(map.name))
 names.add(map.name)
 const alternate=checkedMap(id,true)
 for(const field of ['id','name','bounds','edge','walls','zones','patrol','spawns']){
  assert.deepEqual(map[field],alternate[field],map.name+' differs between graphics settings on '+field)
 }
 prep(map)
 assert(map.lanes.length>0,map.name+' has no vault lanes')
 if(id>=4)assert(map.bounds.x>46&&map.bounds.z>50)
 if(id)assert(map.bounds.x*map.bounds.z>28*31,map.name+' is smaller than Pier 7')
 const g=new Session(map,{mode:1,level:3})
 const home=g.zones[0]
 assert(g.zones.length>=2)
 for(const side of map.spawns)assert(side.length>=5)
 const targets=[...map.spawns.flat(),...g.zones,...g.opening.flat()]
 for(const p of targets){
  assert(free(map,p,.45),map.name+' invalid spawn or target '+JSON.stringify(p))
  checkRoute(map,p,home)
  checkRoute(map,home,p)
 }
 for(const a of g.actors)for(const b of g.actors){
  if(a!==b)assert(dist(a,b)>2*R,map.name+' spawn overlap')
 }
 for(const a of map.spawns[0])for(const b of map.spawns[1]){
  assert(!clearView(map.walls,{...a,y:1.65},{...b,y:0},1.65),map.name+' exposed spawn')
 }
 if(id)for(const z of g.zones)for(const w of map.walls){
  const dx=Math.max(0,Math.abs(w.x-z.x)-w.w/2),dz=Math.max(0,Math.abs(w.z-z.z)-w.d/2)
  assert(Math.hypot(dx,dz)>=3.8,map.name+' blocked objective')
 }
 for(let i=0;i<=g.zones.length;i++){
  g.time=i*30+.01
  g.objective(0)
  assert.equal(g.zone,g.zones[i%g.zones.length])
  for(const a of g.actors)a.hp=0
  Object.assign(g.me,g.zone,{hp:100})
  const before=g.score[0]
  g.objective(1)
  assert.equal(g.score[0],before+1)
 }
 console.log(map.name,2*map.bounds.x+' × '+2*map.bounds.z,map.walls.length+' obstacles,',map.lanes.length+' vault lanes,',g.zones.length+' hardpoints')
 return map
}

function checkPackets(map){
 const room=id=>createMatch(map,{mode:1,level:3},null,players,id)
 const host=room(0),guest=room(5)
 const snap=host.snapshot(),{x,z}=map.bounds
 // Reject snapshots from a previous arena and positions outside this one.
 assert(!guest.apply({...snap,map:(map.id+1)%maps.length}))
 for(const [field,i,value] of [['clock',4,x+1],['clock',5,-z-1],['actors',0,-x-1],['actors',2,z+1]]){
  const bad=transport(snap)
  const row=field==='clock'?bad.clock:bad.actors[0]
  row[i]=value
  assert(!guest.apply(bad))
 }
 assert(guest.apply(snap))
 // At the far perimeter a valid trace can extend past the old arena's
 // network coordinate limit without damaging synchronization.
 const edge=host.snapshot()
 edge.actors[0][0]=x-R
 edge.actors[0][2]=z-R
 edge.traces[0]=[x-R,1.65,z-R+host.game.traceRange,0]
 assert(guest.apply(edge))
 for(const zone of host.game.zones){
  host.game.zone=zone
  assert(guest.apply(transport(host.snapshot())))
  assert.deepEqual(guest.game.zone,zone)
 }
}

function play(map,mode){
 seed=0x439de+map.id*32+mode
 const room=id=>createMatch(map,{mode,level:3},null,players,id)
 const host=room(0),guest=room(5),g=host.game
 const bots=g.actors.filter(a=>!a.human)
 const start=bots.map(a=>({...a}))
 const moved=new Set(),motion=new Set(),reached=new Set()
 for(let n=0;n<(full?g.length+1:42)*120&&!g.end;n++){
  if(n%6===0)assert(host.receive(5,guest.input()))
  host.step(dt,idle)
  guest.step(dt,idle)
  if(n%6!==5&&!g.end)continue
  const snap=transport(host.snapshot())
  assert(guest.apply(snap),map.name+' snapshot rejected at '+g.time+'s')
  assert.deepEqual(guest.game.score,[g.score[1],g.score[0]])
  assert.deepEqual(guest.game.zone,g.zone)
  for(const [i,a] of bots.entries()){
   assert(free(map,a),map.name+' actor '+a.id+' outside play at '+[a.x,a.y,a.z])
   if(dist(a,start[i])>5)moved.add(a.id)
   if(a.motion)motion.add(a.motion)
   if(mode&&a.hp&&dist(a,g.zone)<3.8)reached.add(g.zone)
  }
 }
 assert.equal(moved.size,bots.length,map.name+' bots stuck at spawn')
 assert(g.score[0]+g.score[1]>0,map.name+' no points scored in '+modes[mode])
 if(mode)assert(reached.size>0,map.name+' bots could not reach the objective')
 if(full)assert(g.end&&guest.game.end)
 console.log(' ',modes[mode],Math.round(g.time)+'s',g.score.join('–'),motion.has(1)?'vaults':'',motion.has(2)?'wall jumps':'',mode?reached.size+' zones reached':'')
 return motion
}

for(let id=0;id<maps.length;id++){
 const map=checkLayout(id)
 checkPackets(map)
 const motion=new Set([...play(map,0),...play(map,1)])
 assert(motion.has(1)&&motion.has(2),map.name+' missing bot movement')
}
