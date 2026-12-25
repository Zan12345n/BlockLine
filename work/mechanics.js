import {Session,prep} from './sim.js'
import {buildPort} from './port.js'
import * as T from 'three'
import assert from 'node:assert/strict'
const map=prep(buildPort(new T.Scene()))
for (const team of map.spawns)for(const p of team)assert(!map.walls.some(w=>p.x>w.x0-.42&&p.x<w.x1+.42&&p.z>w.z0-.42&&p.z<w.z1+.42))
function init(){
 const g=new Session(map,{mode:0,level:1,slot:0})
 for(const a of g.actors.slice(1)){a.hp=0;a.respawn=240}
 return g
}
function tick(g,seconds,input={}){
 for(let f=0;f<seconds*120;f++)g.step(1/120,{right:0,forward:0,...input})
}
let g=init()
tick(g,.9,{forward:1,run:true});assert(g.me.speed>8)
tick(g,.1,{forward:1,run:true,crouch:true});assert(g.slide>0&&g.me.speed>9)
g.jump();tick(g,.33,{forward:1});assert(g.me.y>1.3);tick(g,1,{forward:1});assert(g.me.grounded)
g=init();let body=g.actors[6];Object.assign(body,{x:0,z:-5,hp:100,protect:0});g.shoot();assert.equal(body.hp,100,'blocked by center container')
Object.assign(body,{x:0,z:13,hp:100});g.shoot();assert.equal(body.hp,48);g.shoot();assert.equal(g.score[0],1);assert.equal(g.xp,125)
g=init();tick(g,1,{fire:true});assert(g.ammo[0]<=20&&g.ammo[0]>=19)
tick(g,2.4,{fire:true});assert(g.load>0&&g.ammo[0]===0);tick(g,2);assert.equal(g.ammo[0],30)
g=init();g.mode=1;g.me.z=4.25;tick(g,4.1);assert.equal(g.score[0],4);assert(g.xp===40);tick(g,26);assert(g.zone.x!==0)
console.log('Spawn clearance, sprint, slide, jump, cover, hits, scoring, ammo, reload and Hardpoint passed')
