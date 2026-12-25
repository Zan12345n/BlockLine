import assert from 'node:assert/strict'
import {MouseLook,mouseCapture} from './mouse.js'
import {FrameTiming} from './display.js'
const k=.00045+50*.000034
const m=new MouseLook(),calls=[],game={look:(x,y)=>calls.push([x,y])}
function send(x,y,t,parts,guard=true){
 m.add({movementX:x,movementY:y,timeStamp:t,getCoalescedEvents:()=>parts?.map(([movementX,movementY])=>({movementX,movementY}))},k,guard)
}
function check(x,y){
 calls.length=0
 m.apply(game);m.apply(game)
 if(x||y){
  assert.equal(calls.length,1)
  assert.ok(Math.abs(calls[0][0]/k-x)<1e-8,JSON.stringify(calls))
  assert.ok(Math.abs(calls[0][1]/k-y)<1e-8)
 }else assert.equal(calls.length,0)
 m.reset()
}
// A 60 Hz frame of 8 kHz input. The sum can be large despite small reports.
for(let i=0;i<133;i++)send(10,i%2?1:-1,i/8)
check(1330,-1)
for(let i=0;i<8;i++)send(-150,0,i)
check(-1200,0)
// A large, legitimate coalesced flick, and a single recenter inside a batch.
send(-30,4,0);send(-31,5,16);send(-1200,0,32,Array.from({length:60},()=>[-20,0]))
check(-1261,9)
send(936,122,16,[[-9,0],[960,120],[-8,2],[-7,0]])
check(-24,2)
send(40,0,0);send(35,0,16);send(810,200,33,[[0,0],[0,0]])
check(75,0)
// Synthetic discontinuities of both signs, with the timing seen in the clip.
for(const flip of [1,-1]){
 send(flip*28,2,0);send(flip*30,3,16);send(flip*910,-260,33);send(flip*32,3,50)
 check(flip*90,8)
}
send(10,2,0);send(11,2,16);send(0,420,32)
check(21,4)
send(1,1,1);send(2,2,17);send(900,3,140)
check(903,6)
send(1,1,1);send(2,2,17);send(900,3,33,undefined,false)
check(903,6)
send(1000,0,0);send(NaN,0,1);send(0,-Infinity,2)
check(1000,0)
send(9,-12,1);m.reset();check(0,0)

let errors=0,active=true
const doc=globalThis.document=new EventTarget()
const target={attempts:[],async requestPointerLock(options){
 this.attempts.push(options)
 if(options){
  doc.dispatchEvent(new Event('pointerlockerror'))
  throw new DOMException('Unavailable','NotSupportedError')
 }
 doc.pointerLockElement=this
}}
const cap=mouseCapture(target,()=>active,()=>errors++)
await cap.request(true)
assert.equal(errors,0)
assert.deepEqual(target.attempts,[{unadjustedMovement:true},undefined])
doc.pointerLockElement=null
await cap.request(true)
assert.equal(target.attempts.at(-1),undefined)
doc.pointerLockElement=null
let rejectRaw
const delayed={requestPointerLock(options){
 assert.ok(options)
 return new Promise((resolve,reject)=>{rejectRaw=reject})
}}
const pending=mouseCapture(delayed,()=>active,()=>errors++)
const requested=pending.request(true)
pending.cancel();active=false
rejectRaw(new DOMException('Unavailable','NotSupportedError'))
await requested
assert.equal(errors,0)
console.log('Mouse bursts, isolated spikes, flicks, reset and capture fallback passed')

const timing=new FrameTiming(false)
const frames=(n,dt)=>{let changes=0;for(let i=0;i<n;i++)if(timing.sample(dt))changes++;return changes}
assert.equal(frames(120,1/60),0)
timing.reset()
timing.sample(.2)
assert.equal(frames(50,1/60),0)
assert.match(timing.stats,/200 MS MAX/)
timing.reset()
assert.equal(frames(41,.025),1)
assert.ok(timing.scale<1)
assert.equal(frames(300,1/120),0)
assert.equal(frames(188,1/120),1)
frames(500,.04);assert.equal(timing.scale,.64)
timing.reset();assert.equal(timing.stats,'')
console.log('Frame sampling, one-off hitches, scale limits and recovery passed')
