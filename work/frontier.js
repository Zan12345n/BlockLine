import {ridgeArt} from './ridge.js'
import {worksArt} from './works.js'
import {arrayArt} from './array.js'

// Coordinates describe half the field. Rotate through 180 degrees for
// identical approaches from both bases. Heights under 1.1 allow vaults.
const ridge={
 x:52,z:56,
 zones:[[0,0],[34,20],[-24,0],[12,-28]],
 blocks:[
  [10,3,6,9,5],[-6,9,6,2,1],[24,10,9,4,3],[37,4,4,8,1],
  [-16,17,5,8,4],[-31,18,8,6,6],[9,19,7,2,1],[22,25,5,9,5],
  [1,30,7,4,3],[-25,32,8,2,1],[36,33,6,8,4],[-43,28,2,7,1],
  [44,15,4,5,3],[-38,42,7,3,1],[24,43,6,4,3]
 ]
}
const works={
 x:56,z:60,
 zones:[[0,0],[-38,22],[22,0],[6,-32]],
 blocks:[
  [8,6,4,18,7],[-2,15,6,2,1],[20,10,12,4,4],[-22,12,4,14,5],
  [33,4,5,16,6],[45,7,3,9,1],[-45,14,6,6,4],[37,20,13,3,1],
  [15,25,5,12,6],[-10,24,7,4,3],[-28,28,11,4,1],[27,33,6,12,8],
  [-19,39,4,11,4],[2,40,9,2,1],[43,34,10,6,5],[-41,42,4,7,3],
  [32,48,9,3,1]
 ]
}
const array={
 x:60,z:66,
 zones:[[0,0],[40,0],[24,-28],[-42,-34],[0,42]],
 blocks:[
  [12,0,6,8,5],[0,12,8,6,5],[15,16,6,2,1],[-20,10,2,7,1],
  [29,6,5,12,4],[-36,13,10,6,6],[46,12,7,3,1],[-51,3,6,6,3],
  [7,26,10,4,3],[25,26,8,8,7],[-10,31,5,9,5],[40,24,8,3,1],
  [-38,33,6,10,5],[51,37,4,9,4],[16,39,4,10,1],[-24,43,10,3,1],
  [32,46,9,6,5],[-46,50,6,4,4],[7,49,6,2,1]
 ]
}
export const buildRidge=(scene,low)=>build(scene,low,ridge,ridgeArt)
export const buildWorks=(scene,low)=>build(scene,low,works,worksArt)
export const buildArray=(scene,low)=>build(scene,low,array,arrayArt)

// Each arena dresses the same types of cover in its own style. Keep all
// gameplay coordinates here, independent of decorative detail and quality.
function build(scene,low,site,art){
 const {z:Z}=site
 const {module,perimeter,finish}=art(scene,low,site)
 const sides=[-1,1]
 for(const s of sides){
  module(0,s*(Z-11),19,3,4,s>0?0x1979aa:0xc24638)
  for(const i of sides)module(i*16,s*(Z-11),10,3,3)
  for(const [x,z,w,d,h] of site.blocks)module(x*s,z*s,w,d,h)
 }
 perimeter()
 const [center,...outer]=site.zones
 return finish([0,-7,7,-14,14,-18,18].map(x=>[x,Z-5]),
  [center,...outer,...outer.map(([x,z])=>[0-x,0-z])],
  [[0,0],[-24,1],[24,-1],[-40,0],[40,0]])
}
