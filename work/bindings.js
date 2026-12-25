// Bind physical controls to actions. Only action state enters the simulation,
// so players in the same lobby can use completely different layouts.
export const groups=[
 {name:'Movement',rows:[
  ['forward','Move forward','KeyW'],['back','Move back','KeyS'],
  ['left','Move left','KeyA'],['right','Move right','KeyD'],
  ['sprint','Sprint','ShiftLeft','ShiftRight'],
  ['crouch','Crouch / slide','KeyC','ControlLeft'],
  ['jump','Jump / vault','Space']
 ]},
 {name:'Match',rows:[
  ['scoreboard','Scoreboard','Tab'],['loadout','Loadout after death','KeyL'],
  ['pause','Pause menu','KeyP']
 ]},
 {name:'Equipment',rows:[
  ['fire','Fire','Mouse0','KeyF'],['aim','Aim','Mouse2'],['reload','Reload','KeyR'],
  ['grenade','Grenade (hold to cook)','KeyG'],['primary','Primary','Digit1'],
  ['secondary','Secondary','Digit2'],['knife','Knife','Digit3'],
  ['next','Next item','WheelDown'],['previous','Previous item','WheelUp']
 ]}
]
const rows=groups.flatMap(g=>g.rows)
export const titles=Object.fromEntries(rows.map(([action,name])=>[action,name]))
const fixed={
 Space:'Space',Tab:'Tab',Enter:'Enter',ShiftLeft:'Shift',ShiftRight:'R Shift',ControlLeft:'Ctrl',ControlRight:'R Ctrl',
 AltLeft:'Alt',AltRight:'R Alt',CapsLock:'Caps',Minus:'−',Equal:'=',Semicolon:';',Quote:"'",Backquote:'`',
 BracketLeft:'[',BracketRight:']',IntlBackslash:'Intl \\',Backslash:'\\',Comma:',',Period:'.',Slash:'/',
 ArrowUp:'↑',ArrowLeft:'←',ArrowRight:'→',ArrowDown:'↓',Home:'Home',End:'End',PageDown:'PgDn',PageUp:'PgUp',Insert:'Ins',
 NumpadEnter:'Num ↵', NumpadAdd:'Num +',NumpadSubtract:'Num −',NumpadDivide:'Num /',NumpadMultiply:'Num ×',NumpadDecimal:'Num .',
 Mouse0:'Mouse 1',Mouse1:'Mouse 3',Mouse2:'Mouse 2',Mouse3:'Mouse 4',Mouse4:'Mouse 5',
 WheelUp:'Wheel ↑',WheelDown:'Wheel ↓'
}
export function label(code){
 if(typeof code!=='string')return ''
 if(Object.prototype.hasOwnProperty.call(fixed,code))return fixed[code]
 if(/^Key[A-Z]$/.test(code)||/^Digit\d$/.test(code))return code.slice(-1)
 if(/^Numpad\d$/.test(code))return 'Num '+code.slice(-1)
 return ''
}
const hold=new Set(['forward','back','left','right','sprint','crouch','scoreboard','aim'])
const optional=new Set(['next','previous','pause'])
const canUse=(action,code)=>!!label(code)&&(!hold.has(action)||!code.startsWith('Wheel'))
const defaults=()=>Object.fromEntries(rows.map(([action,,main,alt=''])=>[action,[main,alt]]))
const storeKey='blockline-bindings-v1'
export class Bindings{
 constructor(storage){
  this.labels={}
  this.held=new Set()
  this.byCode=new Map()
  this.slots=defaults()
  this.previous=null
  try{
   this.storage=storage||globalThis.localStorage
   const saved=JSON.parse(this.storage.getItem(storeKey)||'null')
   const used=new Set()
   const safe=rows.every(([a])=>{
    const pair=saved?.[a]
    if(!Array.isArray(pair)||pair.length!==2||(!pair[0]&&(!optional.has(a)||pair[1])))return false
    return pair.every(code=>code===''||canUse(a,code)&&!used.has(code)&&used.add(code))
   })
   if(safe)this.slots=saved
  }catch{}
  this.index()
 }
 index(){
  this.clear()
  this.byCode.clear()
  for(const [a] of rows){
   const pair=this.slots[a]
   this.labels[a]=label(pair[0])||'—'
   for(const code of pair)if(code)this.byCode.set(code,a)
  }
  if(!this.slots.pause[0]||this.slots.pause[0]==='KeyP')this.labels.pause='Esc'
 }
 action(code){return this.byCode.get(code)}
 down(a){
  const pair=this.slots[a]
  return this.held.has(pair[0])||this.held.has(pair[1])
 }
 // A second binding may be held while the original is released.
 press(code){
  const a=this.action(code)
  if(!a||this.held.has(code))return
  const wasHeld=this.down(a)
  this.held.add(code)
  if(!wasHeld)return a
 }
 release(code){this.held.delete(code)}
 clear(){this.held.clear()}
 commit(next,undo=false){
  this.previous=undo?null:this.slots
  this.slots=next
  this.index()
  try{this.storage.setItem(storeKey,JSON.stringify(this.slots));return true}
  catch{return false}
 }
 reset(){return this.commit(defaults())}
 undo(){if(this.previous)return this.commit(this.previous,true)}
 assign(a,i,code){
  const pair=this.slots[a],old=pair[i]
  if(code===old)return {message:'No change.'}
  if(code&&!canUse(a,code))return {error:label(code)?'Pick a key or button you can hold for '+titles[a]+'.':'That key is reserved. Try a letter, number or mouse button.'}
  if(!code&&!pair[1-i]&&!optional.has(a))return {error:'Keep one control for '+titles[a]+'. Press a replacement key.'}
  const other=this.action(code)
  const next=Object.fromEntries(rows.map(([k])=>[k,this.slots[k].slice()]))
  let message=''
  if(other){
   const j=next[other].indexOf(code)
   if(other===a&&!old)return {message:label(code)+' already controls '+titles[a]+'.'}
   const replace=old&&canUse(other,old)?old:''
   if(!replace&&!next[other][1-j]&&!optional.has(other))return {error:label(code)+' controls '+titles[other]+'. Rebind that action first or choose a different key.'}
   next[other][j]=replace
   if(other!==a)message=replace?'Swapped '+titles[a]+' and '+titles[other]+'.':label(code)+' moved from '+titles[other]+' to '+titles[a]+'.'
  }
  next[a][i]=code
  for(const [k] of rows)if(!next[k][0]&&next[k][1])next[k].reverse()
  const persisted=this.commit(next)
  return {changed:true,persisted,message:message||(code?titles[a]+' set to '+label(code)+'.':'Binding cleared.')}
 }
}
