import {Bindings,groups,label} from './bindings.js'
import assert from 'node:assert/strict'
let saved
const storage={getItem:()=>saved,setItem:(k,v)=>{saved=v}}
const controls=new Bindings(storage),initial=structuredClone(controls.slots)
const consistent=()=>{
 const codes=Object.values(controls.slots).flat().filter(Boolean)
 assert.equal(new Set(codes).size,codes.length)
 for(const code of codes)assert.ok(label(code))
 assert.deepEqual(new Bindings(storage).slots,controls.slots)
}
assert.equal(controls.action('ControlLeft'),'crouch')
assert.equal(controls.press('KeyC'),'crouch')
assert.equal(controls.press('ControlLeft'),undefined)
controls.release('KeyC')
assert.ok(controls.down('crouch'))
controls.release('ControlLeft')
assert.ok(!controls.down('crouch'))
assert.equal(controls.press('Space'),'jump')
assert.equal(controls.press('Space'),undefined)
controls.clear()
assert.ok(!controls.down('jump'))
assert.ok(controls.assign('jump',0,'KeyR').changed)
assert.equal(controls.action('Space'),'reload')
assert.equal(controls.labels.jump,'R')
consistent()
controls.undo()
assert.deepEqual(controls.slots,initial)
for(const code of ['Escape','MetaLeft','Backspace','Unknown','__proto__','KeyAB',''])assert.ok(controls.assign('jump',0,code).error)
assert.ok(controls.assign('jump',1,'WheelUp').changed)
assert.equal(controls.action('WheelUp'),'jump')
assert.equal(controls.action('Space'),'jump')
assert.ok(controls.assign('forward',0,'WheelDown').error)
assert.ok(controls.assign('jump',1,'').changed)
assert.equal(controls.action('WheelUp'),undefined)
assert.ok(controls.assign('aim',0,'Mouse0').changed)
assert.equal(controls.action('Mouse2'),'fire')
assert.ok(controls.assign('aim',1,'Mouse3').changed)
assert.equal(controls.action('Mouse3'),'aim')
consistent()
controls.reset()
assert.deepEqual(controls.slots,initial)
// Exercise occupied slots, swapped alternatives, modifiers, wheel and blank bindings.
for(const g of groups)for(const [action] of g.rows)for(const i of [1,0]){
 for(const key of ['Mouse4','KeyQ','Tab','ShiftRight','KeyF','Space','WheelUp','Digit1','ArrowRight','KeyW','KeyS','Mouse0','']){
  controls.assign(action,i,key)
  consistent()
 }
}
for(const bad of ['{','null','"hello"',JSON.stringify({...initial,jump:['KeyC','']}),JSON.stringify({...initial,jump:['Escape','']}),JSON.stringify({...initial,forward:['WheelDown','']})]){
 saved=bad
 assert.deepEqual(new Bindings(storage).slots,initial)
}
const blocked=new Bindings({getItem(){throw Error()},setItem(){throw Error()}})
assert.equal(blocked.assign('jump',0,'KeyZ').persisted,false)
assert.equal(blocked.action('KeyZ'),'jump')
console.log('Binding uniqueness, alternatives, key swaps, reset, undo, held input and persistence checks passed')
