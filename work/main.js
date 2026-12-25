import {makeNetwork,levelNames,levelHints,difficultyPicker} from './network.js'
import {noBots,soloSize,teamEditor} from './teams.js'
import {createMatch} from './arena.js'
import {icon} from './icons.js'
import {Bindings} from './bindings.js'
import {controlsHTML,editBindings} from './controls.js'
const el=id=>document.getElementById(id)
for(const obj of document.querySelectorAll('[data-icon]'))obj.innerHTML=icon(obj.dataset.icon)
import {audio} from './audio.js'
import {display} from './display.js'
import {MouseLook,mouseCapture} from './mouse.js'
import {Session,clamp,kits,modes,dist,healDelay,healRate,KNIFE,RESPAWN} from './sim.js'
import {clock} from './hud.js'
import {maps,mapName,pickMap} from './map-info.js'
import {resultsHTML,startVoting} from './voting.js'
const pref={team:0,disabledBots:0,map:0,mode:0,level:1,slot:0,secondary:4,xp:0,sens:50,vol:68,fov:73,shake:1,mouse:2,fast:0,stats:0}
const storeKey='blockline-v1'
try{
 const old=JSON.parse(localStorage.getItem(storeKey)||'{}')
 for(const [k,max] of Object.entries({team:1,disabledBots:noBots,map:maps.length-1,mode:1,level:levelNames.length-1,slot:3,secondary:6,xp:1e10,sens:100,vol:100,fov:100,shake:1,mouse:2,fast:1,stats:1})){
  if(Number.isInteger(old[k])&&old[k]>=0&&old[k]<=max)pref[k]=old[k]
 }
 if(pref.secondary<4)pref.secondary=4
 pref.fov=clamp(pref.fov,55,100)
}catch{}
const save=()=>{try{localStorage.setItem(storeKey,JSON.stringify(pref))}catch{}}
let multi=null, ballot=null, onlineTime=0, sentAt=0
let game,screenFX,stage='home',activeDialog='',noticeTimer,backFocus
let lastVol=pref.vol||68,lastTime=0,locked=false,frame=0,edgeX=0,edgeY=0,lastError=-8000
const controls=new Bindings(),arrows=new Set()
const inp={forward:0,right:0,fire:false,aim:false,labels:controls.labels}
let stopRebind=null,controlsFromSettings=false
function refreshKeys(){el('deathKit').querySelector('kbd').textContent=controls.labels.loadout}
refreshKeys()
const panel=el('panel'),cover=el('cover'),hud=el('hud')
const mouse=new MouseLook()
const setIcon=(id,name)=>el(id).innerHTML=icon(name)
const play=()=>stage==='play'
function refresh(){
 const xp=pref.xp%1000,level=Math.floor(pref.xp/1000)+1
 const title=['Recruit','Scout','Striker','Ranger','Ace','Veteran','Elite','Legend']
 el('rankTitle').textContent=title[Math.min(title.length-1,Math.floor((level-1)/3))].toUpperCase()
 el('level').textContent='LVL '+String(level).padStart(2,'0')
 el('xpText').textContent=xp+' / 1,000 XP'
 el('progress').style.width=xp/10+'%'
 el('homeMap').textContent=mapName(pref.map)
 el('match').querySelector('.thumb').className='thumb tile'+pref.map
 el('gameType').innerHTML=modes[pref.mode]+' <b>•</b> '+soloSize(pref)
 audio.volume(pref.vol/100)
 setIcon('sound',pref.vol?'sound':'mute')
 el('sound').title=pref.vol?'Mute sound':'Enable sound'
}
refresh()
function notice(message){
 clearTimeout(noticeTimer);el('toast').textContent=message;el('toast').hidden=false
 noticeTimer=setTimeout(()=>el('toast').hidden=true,3600)
}
document.addEventListener('pointerdown',()=>{
 if(stage==='home'||stage==='paused'||stage==='result')audio.start()
},{capture:true})
document.addEventListener('pointerover',e=>{if(!play()&&e.target.closest?.('button'))audio.hover()})
document.addEventListener('click',e=>{if(e.target.closest?.('button')&&!play())audio.click()})
el('sound').onclick=()=>{if(pref.vol){lastVol=pref.vol;pref.vol=0}else pref.vol=lastVol;refresh();save()}
const desktop=window.blocklineDesktop
if(desktop){
 el('buildVersion').textContent='DESKTOP  /  V1.11.1'
 el('exitGame').hidden=false
 el('exitGame').onclick=()=>modal('exit')
 el('fullscreen').onclick=()=>desktop.fullscreen()
 // The Windows shell forwards the Space half of Alt+Space. Route it like
 // any physical key, including hold actions and player-defined bindings.
 desktop.onGameSpace(down=>{
  if(!play()||activeDialog||!document.hasFocus())return
  if(down)pressControl('Space')
  else releaseControl('Space')
 })
 window.addEventListener('focus',()=>desktop.gameControls(play()&&!activeDialog))
 window.addEventListener('keydown',e=>{
  if(e.code!=='F11'&&!(e.altKey&&(e.code==='Enter'||e.code==='NumpadEnter')))return
  e.preventDefault();e.stopImmediatePropagation()
  if(!e.repeat)desktop.fullscreen()
 },true)
 desktop.windowMode(full=>{
  setIcon('fullscreen',full?'smaller':'full')
  el('fullscreen').title=(full?'Windowed':'Fullscreen')+' · F11 or Alt + Enter'
 })
 window.addEventListener('beforeunload',event=>{
  if(stage!=='home'||net.connected){event.preventDefault();event.returnValue=false}
 })
}else{
el('fullscreen').onclick=async()=>{
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{notice('Fullscreen is unavailable in this browser.')}
}
if(!document.fullscreenEnabled)el('fullscreen').hidden=true
document.addEventListener('fullscreenchange',()=>setIcon('fullscreen',document.fullscreenElement?'smaller':'full'))
}
for(const name of ['loadout','controls','settings','match'])el(name).onclick=()=>modal(name)
function action(id,label,main=false,ico=''){
 return '<button class="action '+(main?'primary':'')+'" id="'+id+'">'+(ico?icon(ico):'')+label+'</button>'
}
function options(key,labels){
 return '<div class="options">'+labels.map((n,i)=>'<button data-key="'+key+'" data-idx="'+i+'" class="'+(pref[key]===i?'on':'')+'">'+n+'</button>').join('')+'</div>'
}
function slider(key,label,lo,hi,suffix){
 return '<div class="settingsrow"><div><label for="'+key+'">'+label+'</label><span id="'+key+'Val">'+pref[key]+suffix+'</span></div><input id="'+key+'" type="range" min="'+lo+'" max="'+hi+'" value="'+pref[key]+'" data-unit="'+suffix+'"></div>'
}
function gearPicker(){
 const card=(index)=>{
  const k=kits[index],key=index<4?'slot':'secondary'
  return '<button class="gearCard '+(pref[key]===index?'on':'')+'" data-key="'+key+'" data-idx="'+index+'">'+
   '<span class="gearArt">'+icon('gun'+(index||''))+'</span><span class="gearDesc"><strong>'+k.name+'</strong><small>'+k.desc+' · '+k.size+'</small></span>'+icon('check','tick')+'</button>'
 }
 const group=(label,key,list,extra='')=>'<section aria-label="'+label+'"><h3><kbd>'+key+'</kbd> '+label+'</h3><div class="gearList">'+list.map(card).join('')+extra+'</div></section>'
 const extra='<div class="extraGear"><span>'+icon('knife')+'Knife <b>+20% speed</b></span><span>'+icon('grenade')+'Grenade <b>1 per life</b></span></div>'
 return '<div class="gearGroups">'+group('Primary',controls.labels.primary,[0,1,2,3])+group('Secondary',controls.labels.secondary,[4,5,6],extra)+'</div>'
}
const help=['Get 35 team eliminations or lead when time runs out.','Hold the marked zone to score one point per second. It moves every 30 seconds. First to 100 wins.']
const mouseHints=['Uses your usual mouse settings.','Requests raw mouse movement without acceleration.','Uses raw input when available and filters sudden mouse jumps.']
function setting(key,label,choices){
 return '<div class="settingChoice" role="group" aria-label="'+label+'"><div>'+label+'</div>'+options(key,choices)+'</div>'
}
function panelStyle(name=''){
 stopRebind?.();stopRebind=null
 panel.className=name;panel.onkeydown=null
}
function soloTeams(){
 const update=change=>{
  Object.assign(pref,change)
  save();refresh();soloTeams()
 }
 const roster=[{id:0,seat:pref.team*5}]
 teamEditor(el('lineup'),{roster,self:0,disabledBots:pref.disabledBots},
  team=>update({team}),disabledBots=>update({disabledBots}))
}
function modal(id){
 panelStyle()
 if(cover.hidden)backFocus=document.activeElement
 controlsFromSettings=id==='controls'&&activeDialog==='settings'
 activeDialog=id
 let title=id,body='',buttons=action('done','Done',true,'check')

 if(id==='match'){
  title='Match settings'
  panelStyle('setup')
  body='<div class="matchLayout"><div><h3>Map</h3>'+pickMap(pref.map,'solo')+
   '<h3>Game mode</h3>'+options('mode',modes)+'<p id="helpText">'+help[pref.mode]+'</p></div>'+
   '<div><div id="lineup"></div>'+difficultyPicker(options('level',levelNames),pref.level)+'</div></div>'
 }else if(id==='controls'){
  panelStyle('controls')
  body=controlsHTML(healDelay,healRate)
  buttons=action('resetBindings','Reset defaults',false,'reload')+action('done','Done',true,'check')
 }else if(id==='loadout'){
  panelStyle('armory')
  const dead=play()&&game.editing
  body=gearPicker()+'<p class="kitNote">'+(dead?'Respawn waits for you to confirm.':'Choose one primary and one secondary. You can change them after each death.')+'</p>'
  buttons=action('done',dead?'<span id="redeployLabel">Confirm loadout</span>':'Equip loadout',true,'check')
 }else if(id==='settings'){
  panelStyle('settings')
  body=slider('vol','Sound volume',0,100,'%')+slider('sens','Look sensitivity',1,100,'%')+slider('fov','Field of view',55,100,'°')+
    setting('mouse','Mouse input',['Standard','Raw','Guarded'])+'<p class="optionHint" id="mouseHint">'+mouseHints[pref.mouse]+'</p>'+
    setting('fast','Graphics',['Quality','Performance'])+
    setting('stats','Frame stats',['Off','On'])+
    setting('shake','Camera shake',['Off','On'])+action('settingsKeys','Controls',false,'pad')
 }else if(id==='paused'){
  title=multi?'Match menu':'Paused'
  body='<p>'+game.map.name+' &nbsp; / &nbsp; '+modes[game.mode]+' &nbsp; / &nbsp; '+clock(game.left)+'</p>'+(multi?'<p style="margin-top:.7em">The match continues while this menu is open.</p>':'')
  buttons=action('resume','Resume',true,'play')+action('showControls','Controls',false,'pad')+action('showSettings','Settings',false,'gear')+action('leave',multi?(net.host()?'Close lobby':'Leave match'):'End match')
 }else if(id==='leave'){
  title='End match?';body='<p>Your XP will be saved. You’ll return to the main menu.</p>'
  if(multi){
   title=net.host()?'Close lobby?':'Leave match?'
   body=net.host()?'<p>Everyone will return to the main menu. Your XP will be saved.</p>':'<p>The match will continue. Your XP will be saved.</p>'
  }
  buttons=action('quit',multi?(net.host()?'Close lobby':'Leave match'):'End match',true)+action('done','Keep playing')
 }else if(id==='result'){
  title=game.score[0]>game.score[1]?'Victory':game.score[0]===game.score[1]?'Draw':'Defeat'
  panelStyle('final')
  body=resultsHTML(game,title,!!multi)
  buttons=action('quit',multi?(net.host()?'Close lobby':'Leave lobby'):'Main menu')
 }else if(id==='exit'){
  title='Quit Blockline?'
  body='<p>Your progress and settings are saved on this computer.</p>'
  buttons=action('done','Keep playing',true,'play')+action('exitNow','Quit game')
 }else if(id==='failed'){
  title='Couldn’t load the arena';body=desktop?'<p>Update your graphics driver and restart Blockline. The game requires WebGL 2 support.</p>':'<p>Check that WebGL 2 and hardware acceleration are available, then reopen the game.</p>'
 }
 const heading=id==='result'?'':'<div class="head"><h2><i class="stripes"></i>'+title+'</h2><button aria-label="Close" class="close" id="close">'+icon('x')+'</button></div>'
 panel.innerHTML=heading+body+'<div class="actions">'+buttons+'</div>'
 panel.setAttribute('aria-label',title);cover.hidden=false
 panel.scrollTop=0;el('home').inert=true
 for(const btn of panel.querySelectorAll('[data-key]')){
  btn.setAttribute('aria-pressed',String(btn.classList.contains('on')))
  btn.onclick=()=>{
   const key=btn.dataset.key
   pref[key]=Number(btn.dataset.idx)
   if(activeDialog==='loadout'&&play()&&game.editing)game.setLoadout(pref.slot,pref.secondary)
   for(const b of panel.querySelectorAll('[data-key="'+key+'"]')){
    b.classList.toggle('on',b===btn);b.setAttribute('aria-pressed',String(b===btn))
   }
   if(key==='mode')el('helpText').textContent=help[pref.mode]
   if(key==='level')el('levelHint').textContent=levelHints[pref.level]
   if(key==='mouse')el('mouseHint').textContent=mouseHints[pref.mouse]
   save();refresh()
  }
 }
 for(const s of panel.querySelectorAll('input')){
  s.oninput=()=>{pref[s.id]=+s.value;el(s.id+'Val').textContent=s.value+s.dataset.unit;save();refresh()}
  s.onchange=()=>audio.click()
 }
 for(const [key,fn] of Object.entries({close:back,done:back,resume,showControls:()=>modal('controls'),settingsKeys:()=>modal('controls'),showSettings:()=>modal('settings'),leave:()=>modal('leave'),quit:lobby})){
  if(el(key))el(key).onclick=fn
 }
 if(id==='match')soloTeams()
 if(id==='exit')el('exitNow').onclick=()=>{save();desktop.quit()}
 if(id==='controls')stopRebind=editBindings(panel,controls,refreshKeys)
 if(id==='result')ballot=startVoting(panel,game,multi?net:null,launch)
 ;(el('resume')||el('close')||panel.querySelector('[data-vote]'))?.focus({preventScroll:true})
}
function hideDialog(){
 ballot?.stop();ballot=null
 panelStyle()
 cover.hidden=true;activeDialog='';el('home').inert=false;panel.innerHTML=''
 desktop?.gameControls(play())
}
function syncRespawn(){
 const editing=activeDialog==='loadout'&&play()
 const dead=play()&&!game.me.hp
 el('deathKit').hidden=!dead||editing||inp.tab
 if(editing){
  const n=Math.ceil(game.me.respawn)
  const label=el('redeployLabel'),msg=n?'Confirm · Respawn in '+n+'s':'Respawn now'
  if(label&&label.textContent!==msg)label.textContent=msg
 }
}
function editLife(){
 if(!play()||game.me.hp||game.end||game.editing)return
 game.editing=true
 resetInputs();release();hud.style.cursor='default'
 pref.slot=game.primary;pref.secondary=game.secondary
 modal('loadout');syncRespawn()
}
el('deathKit').onclick=editLife
function closeKit(){
 game.setLoadout(pref.slot,pref.secondary);game.editing=false
 hideDialog();resetInputs();syncRespawn()
 hud.style.cursor='none';lock()
}
function back(){
 if(activeDialog==='controls'&&controlsFromSettings){modal('settings');return}
 if(activeDialog==='loadout'&&play()){closeKit();return}
 if(activeDialog==='network'){net.back();return}
 if(activeDialog==='result')return
 if(stage==='paused'){
  if(activeDialog==='paused')resume()
  else if(activeDialog==='leave')resume()
  else modal('paused')
 }else{hideDialog();backFocus?.focus?.({preventScroll:true})}
}
cover.onclick=e=>{if(e.target===cover&&activeDialog!=='result')back()}
function effects(event,a,b,c){
 if(event==='down'||event==='spawn'){
  resetInputs()
  if(event==='spawn'){
   if(play()&&activeDialog==='loadout'){
    game.editing=false;hideDialog()
    notice('Click to capture the mouse.')
   }
   screenFX.fx('swap',game.slot)
  }
  syncRespawn()
 }
 if(stage!=='paused')screenFX.fx(event,a,b,c)
 if(event==='xp'){pref.xp+=a;save();return}
 if(stage==='paused')return
 if(event==='botFire'||event==='botSlash'||event==='blast'){
  const me=game.me,d=dist(a,me)
  audio[event](d,((a.x-me.x)*Math.cos(me.yaw)-(a.z-me.z)*Math.sin(me.yaw))/Math.max(.5,d))
 }else if(event==='spawn'){
  audio.spawn()
 }else audio[event]?.(a)
}
function release(){
 desktop?.gameControls(false)
 capture.cancel();mouse.reset()
 if(document.pointerLockElement)document.exitPointerLock()
 locked=false
}
function fallback(){
 if(locked||!['play','loading'].includes(stage)||performance.now()-lastError<6500)return
 lastError=performance.now()
 notice('Mouse capture unavailable. Move toward the screen edges to turn, or use the arrow keys.')
}
const capture=mouseCapture(hud,()=>play()||stage==='loading',fallback)
function lock(){capture.request(pref.mouse!==0)}
document.addEventListener('pointerlockchange',()=>{
 mouse.reset()
 if(document.pointerLockElement===hud){
  if(stage!=='play'&&stage!=='loading'||activeDialog==='loadout')return release()
  locked=true;edgeX=edgeY=0;hud.style.cursor='none'
 }else if(locked){
  locked=false
  if(play())pause()
 }
})
function resetInputs(){
 mouse.reset()
 controls.clear();arrows.clear();edgeX=edgeY=0
 Object.assign(inp,{forward:0,right:0,fire:false,aim:false,run:false,crouch:false,tab:false})
 if(game)game.tap=0
}
function lobby(keep=false){
 el('deathKit').hidden=true
 if(keep!==true)net.disconnect()
 multi=null
 cancelAnimationFrame(frame);stage='home';release();audio.stop();resetInputs();hideDialog();refresh()
 hud.style.cursor='default';el('home').hidden=false;el('wait').hidden=true
}
function pause(){
 if(!play()||activeDialog==='loadout')return
 // Clearing the bindings also releases an armed grenade. A key-up while
 // the menu has focus must not leave the fuse running in the player's hand.
 if(game.fuse)releaseGrenade()
 el('deathKit').hidden=true
 stage='paused';cancelAnimationFrame(frame);audio.stop();resetInputs();release();hud.style.cursor='default';modal('paused')
}
function go(){
 cancelAnimationFrame(frame)
 stage='play';hideDialog();el('wait').hidden=true;el('home').hidden=true
 syncRespawn();screenFX.resetTiming()
 hud.style.cursor='none';lastTime=performance.now();frame=requestAnimationFrame(loop)
}
function prepareDisplay(id=game?.map.id??pref.map){
 const world=el('world')
 if(!screenFX){screenFX=display(world,hud,pref,id);return}
 if(screenFX.fast===pref.fast){screenFX.loadMap(id);return}
 // MSAA is a context creation option. Replace only the 3D surface, preserving
 // the HUD, pointer handlers, match state and the connection to the lobby.
 const canvas=world.cloneNode(false)
 let next
 try{next=display(canvas,hud,pref,id)}
 catch{
  screenFX.loadMap(id)
  pref.fast=screenFX.fast;save()
  notice('Couldn’t switch graphics. Your previous setting is still active.')
  return
 }
 world.replaceWith(canvas)
 screenFX.dispose();screenFX=next
 if(stage==='paused'){
  screenFX.reset(game.slot)
  screenFX.draw(game,.016,inp)
 }
}
function resume(){
 audio.start();resetInputs();prepareDisplay();go();lock()
}
function deploying(id,mode){
 el('deployment').textContent=mapName(id)+' · '+modes[mode]
 el('wait').hidden=false
}
function launch(id=pref.map,mode=pref.mode){
 if(stage!=='home'&&stage!=='result')return
 audio.start();audio.deploy()
 stage='loading';hideDialog();deploying(id,mode)
 if(navigator.userActivation?.isActive!==false)lock()
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  try{
   prepareDisplay(id)
   game=new Session(screenFX.map,{...pref,mode},effects)
   resetInputs();screenFX.reset(game.slot);screenFX.draw(game,.016,inp)
   go()
   if(document.hidden)pause()
   else if(!locked&&navigator.userActivation?.isActive===false)notice('Click to capture the mouse.')
  }catch(e){console.error(e);lobby();modal('failed')}
 }))
}
el('deploy').onclick=()=>launch()
function finish(){
 el('deathKit').hidden=true
 if(stage==='result')return
 cancelAnimationFrame(frame);stage='result';release();resetInputs();audio.finish(game.score[0]>game.score[1]);hud.style.cursor='default';modal('result')
}
const held=a=>Number(controls.down(a)),turnKey=code=>Number(arrows.has(code))
function readMovement(){
 inp.forward=held('forward')-held('back')
 inp.right=held('right')-held('left')
 inp.run=controls.down('sprint')
 inp.crouch=controls.down('crouch')
 inp.tab=controls.down('scoreboard')
}
function slide(){
 readMovement()
 game.startSlide(inp)
}
function jump(){
 mouse.apply(game)
 readMovement()
 game.jump(inp)
}
function loop(now){
 if(!play())return
 const elapsed=(now-lastTime)/1000,dt=clamp(elapsed,.0001,.12)
 lastTime=now;screenFX.adapt(elapsed)
 mouse.apply(game)
 readMovement()
 game.look((turnKey('ArrowRight')-turnKey('ArrowLeft')+edgeX)*dt*2.15,(turnKey('ArrowDown')-turnKey('ArrowUp')+edgeY)*dt*1.52)
 const sub=Math.ceil(dt*120)
 if(multi)advance(now)
 else for(let i=0;i<sub;i++)game.step(dt/sub,inp)
 if(!game.me.hp)syncRespawn()
 screenFX.draw(game,dt,inp)
 if(game.end){if(stage!=='result')finish()}else frame=requestAnimationFrame(loop)
}
function equip(index){
 if(!play()||!game.me.hp)return
 if(game.select(index)&&index===KNIFE)inp.aim=false
}
function cycle(direction=1){
 const order=[game.primary,game.secondary,KNIFE]
 equip(order[(order.indexOf(game.slot)+direction+3)%3])
}
function releaseGrenade(){
 if(!play()||!game.fuse)return
 mouse.apply(game)
 game.toss()
}
function fire(){
 if(!play()||!game.me.hp)return
 inp.fire=true;game.tap=.14
}
function pressControl(code){
 const action=controls.press(code)
 if(!action)return
 if(action==='pause'){pause();return}
 if(action==='loadout'){editLife();return}
 if(action==='scoreboard'||!game.me.hp)return
 switch(action){
  case 'crouch':slide();break
  case 'jump':jump();break
  case 'grenade':
   if(!game.prime())notice('Grenade used · Restocks on respawn')
   break
  case 'reload':game.reload();break
  case 'fire':fire();break
  case 'aim':if(game.slot!==KNIFE)inp.aim=true;break
  case 'primary':equip(game.primary);break
  case 'secondary':equip(game.secondary);break
  case 'knife':equip(KNIFE);break
  case 'next':cycle(1);break
  case 'previous':cycle(-1);break
 }
}
function releaseControl(code){
 controls.release(code)
 const action=controls.action(code)
 if(action==='grenade'&&!controls.down('grenade'))releaseGrenade()
 if(action==='fire'&&!controls.down('fire'))inp.fire=false
 if(action==='aim'&&!controls.down('aim'))inp.aim=false
}
window.addEventListener('keydown',e=>{
 if(play()&&activeDialog==='loadout'){
  if(!e.repeat&&(e.code==='Escape'||controls.action(e.code)==='loadout')){e.preventDefault();back()}
  return
 }
 if(e.code==='Escape'){
  if(e.repeat)return
  if(play())pause();else if(!cover.hidden)back();else if(desktop&&stage==='home')modal('exit')
  return
 }
 if(!play()||e.metaKey||e.isComposing)return
 if(controls.action(e.code)){
  e.preventDefault()
  if(!e.repeat)pressControl(e.code)
 }else if(e.code.startsWith('Arrow')){
  e.preventDefault();arrows.add(e.code)
 }else if(e.code==='Space'||e.code==='Tab')e.preventDefault()
})
window.addEventListener('keyup',e=>{
 arrows.delete(e.code);releaseControl(e.code)
})
window.addEventListener('blur',pause)
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
document.addEventListener('contextmenu',e=>{if(play())e.preventDefault()})
const motionEvent=window.PointerEvent&&PointerEvent.prototype.getCoalescedEvents?'pointermove':'mousemove'
window.addEventListener(motionEvent,e=>{
 if(play()&&game.me.hp&&(!e.pointerType||e.pointerType==='mouse')){
  const k=.00045+pref.sens*.000034
  mouse.add(e,k,locked&&pref.mouse===2)
  if(!locked){
   const axis=(point,size)=>point<22?point/22-1:point>size-22?(point-size+22)/22:0
   edgeX=axis(e.clientX,innerWidth)
   edgeY=axis(e.clientY,innerHeight)
  }
 }
},{passive:true})
hud.addEventListener('mousedown',e=>{
 if(play()){
  e.preventDefault()
  if(!game.me.hp&&e.button===0){
   if(game.me.respawn<RESPAWN-.16)editLife()
   return
  }
  if(game.me.hp&&!locked&&performance.now()-lastError>1800)lock()
  pressControl('Mouse'+e.button)
 }
})
window.addEventListener('mouseup',e=>{
 if(play()&&e.button>=1)e.preventDefault()
 releaseControl('Mouse'+e.button)
})
hud.addEventListener('auxclick',e=>{if(play())e.preventDefault()})
hud.addEventListener('wheel',e=>{
 if(!play()||!e.deltaY)return
 e.preventDefault()
 const code=e.deltaY>0?'WheelDown':'WheelUp'
 pressControl(code);releaseControl(code)
},{passive:false})
function networkPanel(title,body,buttons,wide){
 if(cover.hidden)backFocus=document.activeElement
 activeDialog='network'
 panelStyle(wide?'net browse':'net')
 panel.innerHTML='<div class="head"><h2><i class="stripes"></i>'+title+'</h2><button aria-label="Close" class="close" id="close">'+icon('x')+'</button></div>'+body+'<div class="actions">'+buttons+'</div>'
 panel.setAttribute('aria-label',title);cover.hidden=false
 panel.scrollTop=0;el('home').inert=true;el('close').onclick=back
 el('close').focus({preventScroll:true})
}
function advance(now){
 if(!multi||game.end||now<=onlineTime)return
 mouse.apply(game)
 const dt=Math.min((now-onlineTime)/1000,1.1)
 onlineTime=now
 const steps=Math.ceil(dt*120)
 for(let i=0;i<steps;i++)multi.step(dt/steps,inp)
 if(!game.end&&now-sentAt<40)return
 sentAt=now
 if(net.host())net.send(game.end?'finish':'state',multi.snapshot())
 else if(!game.end)net.send('input',multi.input())
 if(game.end&&stage==='paused')finish()
}
const net=makeNetwork({
 pref,open:networkPanel,home:lobby,notice,
 prepare(msg,ready){
  audio.deploy();stage='loading';hideDialog()
  const room=msg.room
  deploying(room.map,room.mode)
  setTimeout(()=>{
   if(!net.connected||stage!=='loading')return
   try{
    prepareDisplay(room.map)
    multi=createMatch(screenFX.map,{mode:room.mode,level:room.level,disabledBots:msg.disabledBots??0},effects,msg.roster,msg.self)
    game=multi.game
    resetInputs();screenFX.reset(game.slot);screenFX.draw(game,.016,inp)
    ready()
   }catch(e){console.error(e);lobby();modal('failed')}
  },32)
 },
 begin(){
  resetInputs();onlineTime=performance.now();sentAt=0
  go()
  if(navigator.userActivation?.isActive)lock()
  else notice('Click in the game to capture the mouse. Press Esc for the menu.')
  if(document.hidden)pause()
 },
 frame(msg){
  if(!multi||stage==='result')return
  if(msg.type==='input'&&net.host())multi.receive(msg.id,msg.data)
  if((msg.type==='state'||msg.type==='finish')&&!net.host()){
   const ok=multi.apply(msg.data)
   if(ok&&game.end)finish()
   else if(!ok&&msg.type==='finish'){lobby();notice('The host ended the match.')}
  }
 },
 voted(vote){ballot?.sync(vote)},
 ended(){lobby(true)},
 drop(id){multi?.drop(id)}
})
// Unlike a solo pause, opening the match menu must not stop other players.
setInterval(()=>{
 if(!multi||!['play','paused'].includes(stage))return
 const now=performance.now()
 if(stage==='paused'||now-onlineTime>80)advance(now)
 if(game.end&&stage!=='result')finish()
},48)
if(DEV)window.sessionTest={get game(){return game},get net(){return net},get multi(){return multi},get stage(){return stage},get display(){return screenFX},get input(){return inp},pref,pause,resume,finish,draw:()=>screenFX.draw(game,.016,inp)}
