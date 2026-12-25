import {groups,titles,label} from './bindings.js'
import {icon} from './icons.js'

const titleRow=g=>'<div class="bindingHead"><h3>'+g.name+'</h3><span>Main</span><span>Alt</span></div>'
function section(g){
 const button=(a,i)=>'<button type="button" class="bindKey" data-bind="'+a+'" data-slot="'+i+'"></button>'
 return '<section>'+titleRow(g)+g.rows.map(([a,name])=>'<div class="bindingRow"><span>'+name+'</span>'+button(a,0)+button(a,1)+'</div>').join('')+'</section>'
}
export function controlsHTML(healDelay,healRate){
 return '<div class="bindingBar"><p role="status" id="bindingStatus"></p><button id="cancelBind">Cancel</button><button id="undoBind">Undo</button></div>'+
  '<div class="bindingGrid"><div>'+section(groups[0])+section(groups[1])+'</div><div>'+section(groups[2])+
  '<p class="fixedKeys">Move the mouse to look. Esc always pauses.<br>Recover '+healRate+' HP/s after '+healDelay+' seconds without damage.</p></div></div>'+
  '<div class="slideTip"><span class="fastMark">'+icon('double')+'</span><div><h3>Slide jump</h3><p>Jump early in a slide to carry your speed.</p></div><div id="slideKeys"></div></div>'+
  '<p id="movementHelp"></p>'
}
const instruction='Select a slot, then press a key, click a mouse button or scroll.'
export function editBindings(panel,controls,onChange){
 const find=s=>panel.querySelector(s)
 const status=find('#bindingStatus'),undo=find('#undoBind'),cancel=find('#cancelBind')
 const buttons=Array.from(panel.querySelectorAll('[data-bind]'))
 const abort=new AbortController()
 let pending=null,suppressClick=false
 const listen=(name,fn)=>window.addEventListener(name,fn,{capture:true,passive:false,signal:abort.signal})
 const consume=e=>{e.preventDefault();e.stopImmediatePropagation()}
 function paint(message=instruction,warning=false){
  status.textContent=message
  status.classList.toggle('warn',warning)
  cancel.hidden=!pending;undo.hidden=!!pending||!controls.previous
  for(const btn of buttons){
   const {bind:a,slot}=btn.dataset
   const code=controls.slots[a][slot],key=label(code),active=btn===pending
   btn.textContent=active?'Press…':key||'+'
   btn.setAttribute('aria-label',titles[a]+(slot==='0'?' main':' alternate')+', '+(key||'unassigned'))
   btn.setAttribute('aria-pressed',String(active))
   btn.title=active?'Escape to cancel · Backspace to clear':titles[a]+' · '+(key||'Add a binding')
   btn.classList.toggle('listening',active)
   btn.classList.toggle('empty',!code&&!active)
  }
  const k=controls.labels
  const cap=key=>'<kbd>'+k[key]+'</kbd>'
  find('#slideKeys').innerHTML=cap('forward')+'<b>+</b>'+cap('sprint')+icon('double')+cap('crouch')+icon('double')+cap('jump')
  find('#movementHelp').textContent='Vault low cover with '+k.forward+' + '+k.jump+'. Press '+k.jump+' again beside a wall to bounce.'
 }
 function cancelEdit(){
  if(!pending)return
  pending=null;paint()
 }
 function changed(message,persisted){
  onChange()
  paint(persisted?message:message+' Storage is off. Changes last for this session.',!persisted)
 }
 function choose(code){
  const result=controls.assign(pending.dataset.bind,+pending.dataset.slot,code)
  if(result.error){paint(result.error,true);return}
  pending=null
  if(result.changed)changed(result.message,result.persisted)
  else paint(result.message)
 }
 for(const btn of buttons)btn.onclick=()=>{
  pending=btn
  paint(titles[btn.dataset.bind]+' · Press a key or mouse button. Esc cancels. Backspace clears.')
 }
 cancel.onclick=cancelEdit
 undo.onclick=()=>{pending=null;changed('Last change undone.',controls.undo())}
 find('#resetBindings').onclick=()=>{pending=null;changed('Default controls restored.',controls.reset())}
 listen('keydown',e=>{
  if(!pending)return
  consume(e)
  if(e.repeat)return
  if(e.code==='Escape')return cancelEdit()
  if(e.code==='Backspace'||e.code==='Delete')return choose('')
  if(e.code)choose(e.code)
 })
 listen('mousedown',e=>{
  suppressClick=false
  if(!pending||e.target.closest?.('#cancelBind,#done,#close,#resetBindings'))return
  consume(e);suppressClick=true
  choose('Mouse'+e.button)
 })
 listen('mouseup',e=>{if(suppressClick)consume(e)})
 listen('click',e=>{if(suppressClick&&e.detail){consume(e);suppressClick=false}})
 listen('auxclick',e=>{if(suppressClick)consume(e)})
 listen('contextmenu',e=>{if(pending||suppressClick)consume(e)})
 listen('wheel',e=>{
  if(!pending||!e.deltaY)return
  consume(e);choose(e.deltaY<0?'WheelUp':'WheelDown')
 })
 listen('blur',cancelEdit)
 paint()
 return ()=>abort.abort()
}
