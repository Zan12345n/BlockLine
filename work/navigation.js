// Navigation is shared by every bot on one map. Positions in this file are
// horizontal. Step-by-step collision and launch checks live in the simulation.
const {abs,min,max,hypot}=Math
export const R=.42
const vec=(x,z)=>({x,z,y:0})
export const dist=(a,b)=>hypot(a.x-b.x,a.z-b.z)
export function inside(w,x,z,r=R){return x>w.x0-r&&x<w.x1+r&&z>w.z0-r&&z<w.z1+r}
function canWalk(walls,a,b,skip=null,r=.434){
 const ix=1/(b.x-a.x||1e-9),iz=1/(b.z-a.z||1e-9)
 for (const w of walls){
  if(w===skip)continue
  const u=(w.x0-r-a.x)*ix,v=(w.x1+r-a.x)*ix,l=(w.z0-r-a.z)*iz,t=(w.z1+r-a.z)*iz
  if(max(0,min(u,v),min(l,t))<min(1,max(u,v),max(l,t)))return false
 }
 return true
}
// Cache shortest routes between corners, then connect moving actors to the graph.
function paths({walls,bounds}){
 const nodes=[]
 for(const w of walls)for(const x of [w.x0-.55,w.x1+.55])for(const z of [w.z0-.55,w.z1+.55]){
  if(abs(x)<bounds.x-R&&abs(z)<bounds.z-R&&!walls.some(q=>inside(q,x,z,.445)))nodes.push(vec(x,z))
 }
 const N=nodes.length, costs=new Float32Array(N*N).fill(Infinity)
 for(let i=0;i<N;i++){
  costs[i*N+i]=0
  for(let j=0;j<i;j++)if(canWalk(walls,nodes[i],nodes[j]))costs[i*N+j]=costs[j*N+i]=dist(nodes[i],nodes[j])
 }
 for(let k=0;k<N;k++)for(let i=0;i<N;i++)for(let j=0;j<N;j++)costs[i*N+j]=min(costs[i*N+j],costs[i*N+k]+costs[k*N+j])
 return function next(a,b){
  if(canWalk(walls,a,b,null,R-.0001))return b
  let best=Infinity,choice=null,near=Infinity,nearNode
  const ends=[]
  for(let j=0;j<N;j++){
   const d=dist(nodes[j],b)
   if(d<near){near=d;nearNode=j}
   if(canWalk(walls,b,nodes[j]))ends.push([j,d])
  }
  if(!ends.length)ends.push([nearNode,near])
  for(let i=0;i<N;i++){
   const c=nodes[i],start=dist(a,c)
   if(start<.18||start>=best||!canWalk(walls,a,c,null,R-.0001))continue
   for(const [j,end] of ends){
    const len=start+costs[i*N+j]+end
    if(len<best){best=len;choice=c}
   }
  }
  return choice||b
 }
}
export function prep(map){
 for(const w of map.walls)Object.assign(w,{x0:w.x-w.w/2,x1:w.x+w.w/2,z0:w.z-w.d/2,z1:w.z+w.d/2})
 map.lanes=vaultLanes(map)
 map.next=paths(map)
 return map
}

// Cache straight crossings over short obstacles. Leave room on the far
// side for momentum and for a small lateral error when lining up the jump.
function vaultLanes({walls,bounds}){
 const lanes=[]
 for(const w of walls){
  if(w.h>1.32)continue
  for(const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const half=(x?w.w:w.d)/2+R
   if(2*half>3.25)continue
   const width=x?w.d:w.w
   for(const offset of width>3?[-1,0,1]:[0]){
    const cx=w.x+offset*z,cz=w.z-offset*x
    const entry=vec(cx-x*(half+.70),cz-z*(half+.70))
    const exit=vec(cx+x*(half+1.94),cz+z*(half+1.94))
    if(abs(exit.x)>bounds.x-R||abs(exit.z)>bounds.z-R)continue
    if(!canWalk(walls,entry,exit,w,R+.13))continue
    lanes.push({x,z,entry,exit})
   }
  }
 }
 return lanes
}

// Accept a shortcut only when the goal is on the other side, the approach
// is clear, and the crossing makes progress. Don't commit across another
// bot's path if it is standing where we expect to land.
export function chooseLane(map,a,goal,level,actors){
 const radius=2.4+level*1.35,direct=dist(a,goal)
 let best=direct+.24*level,choice=null
 for(const lane of map.lanes){
  const {x,z,entry,exit}=lane
  const dx=entry.x-a.x,dz=entry.z-a.z
  if(dx*dx+dz*dz>radius*radius||dx*x+dz*z<-.70)continue
  if((goal.x-exit.x)*x+(goal.z-exit.z)*z< -1.35)continue
  const approach=hypot(dx,dz)
  // Cost in walking distance, with about 0.6 seconds in the air.
  const length=approach+3.1+dist(exit,goal)
  if(length>=best||!canWalk(map.walls,a,entry,null,R-.0001))continue
  if(actors.some(b=>a!==b&&b.hp&&dist(b,exit)<1.1))continue
  best=length;choice=lane
 }
 return choice
}

// Predict the first part of the arc, including any velocity along the
// surface. A rebound needs open space and should either advance a route
// or let a bot dodge laterally without abandoning a captured zone.
export function wallRun(map,a,n,x,z,goal,fighting){
 const tx=n.z?x:0,tz=n.x?z:0
 const land=vec(a.x+n.x*4.8+tx*.55,a.z+n.z*4.8+tz*.55)
 if(abs(land.x)>map.bounds.x-R||abs(land.z)>map.bounds.z-R||
    !canWalk(map.walls,a,land,null,R-.0001))return null
 const gain=dist(a,goal)-dist(land,goal)
 if(gain<(fighting?-2.4:.75))return null
 return {n,x:tx-2*n.x,z:tz-2*n.z}
}
