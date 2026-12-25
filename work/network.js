import {hostCode,joinCode,parseCode} from './code-play.js'
import {teamEditor,validSeats} from './teams.js'
import {icon} from './icons.js'
import {mapName,pickMap} from './map-info.js'
import {modes} from './sim.js'

const el=id=>document.getElementById(id)
const clean=s=>String(s??'').replace(/[^a-zA-Z0-9 _-]/g,'').trim()
const idPattern=/^[0-9a-f]{12}$/
const sources=['Windows','Linux','Source']
const labels=['Windows · Portable ZIP','Linux · x64','Game & server source']
export const levelNames=['Casual','Standard','Veteran','Elite']
export const levelHints=[
 'Bots occasionally vault low cover.',
 'Bots vault and sometimes jump off walls.',
 'Bots use vaults and wall jumps more often.',
 'Bots vault for shortcuts and dodge with wall jumps.'
]
export function difficultyPicker(buttons,level){
 return '<div class="botLevels"><h3>Bot difficulty</h3>'+buttons+'<p id="levelHint" role="status">'+levelHints[level]+'</p></div>'
}
const invite=new URLSearchParams(location.hash.slice(1))
const roomID=invite.get('room')
const hasInvite=idPattern.test(roomID)
const redirected=hasInvite&&invite.has('guest')
const desktop=window.blocklineDesktop
const base=new URL('./',location.href)
const internetURL=/^https:\/\/(?!api\.)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.trycloudflare\.com\/i\/[0-9a-f]{48}\/#room=[0-9a-f]{12}$/
const viaInvite=/^\/i\/[0-9a-f]{48}\/$/.test(base.pathname)
const textField=(label,id,value,max,placeholder)=>'<div><label for="'+id+'">'+label+'</label><input id="'+id+'" type="text" autocomplete="off" maxlength="'+max+'" spellcheck="false" value="'+clean(value)+'" placeholder="'+placeholder+'"></div>'
const count=n=>'<span class="numPlayers">'+icon('people')+n+' / 10</span>'
const phaseLabels={loading:'Loading',playing:'Playing',results:'Voting'}
function remoteAddress(s){
 try{
  const u=new URL(s)
  return u.protocol==='http:'&&u.origin===s&&/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)\d/.test(u.hostname)&&/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)&&+u.port>=1024
 }catch{return false}
}
export function makeNetwork({pref,open,home,notice,prepare,begin,frame,drop,ended,voted}){
 let info=null,screen='',ws=null,state=null,refreshTimer,waitTimer,tick=0,map=pref.map,mode=pref.mode,level=pref.level
 let nickname='Rookie'+Math.floor(1000+Math.random()*9000)
 try{nickname=clean(localStorage.getItem('blockline-player'))||nickname}catch{}
 if(redirected)nickname=clean(invite.get('guest')).slice(0,14)||nickname
 let connection=0,codeRoom=null,codeStatus=null,pendingBots=null
 const standalone=location.protocol==='file:'||(!viaInvite&&location.pathname.endsWith('/Blockline.html'))
 let title='',lastSuggested='',q='',lastList='',shareIndex=0,previous='',pending=false
 const host=()=>state?.self===0
 const call=()=>textField('Callsign','call',nickname,14,'Player name')
 const saveName=()=>{try{localStorage.setItem('blockline-player',nickname)}catch{}}
 function error(s){
  if(el('netError'))el('netError').textContent=s
  else notice(s)
 }
 function show(key,heading,body,buttons,wide=false){
  clearInterval(refreshTimer)
  screen=key;tick++
  open(heading,body+'<div role="alert" class="errorBox" id="netError"></div>',buttons,wide)
 }
 function btn(id,label,ico,minor=false){
  return '<button class="'+(minor?'minor':'action primary')+'" id="'+id+'">'+(ico?icon(ico):'')+label+'</button>'
 }
 async function directory(){
  if(!desktop&&!/^https?:$/.test(location.protocol))throw Error('offline')
  const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),4500)
  try{
   const r=await fetch(new URL('api/rooms',base),{cache:'no-store',signal:ctrl.signal})
   if(!r.ok)throw Error('Server unavailable')
   const res=await r.json()
   if(!Array.isArray(res.rooms))throw Error('Server unavailable')
   info=res
   el('packages').hidden=!info.preview
   return res
  }finally{clearTimeout(timeout)}
 }
 function stopCode(){
  codeRoom?.close()
  codeRoom=codeStatus=null
 }
 function startCode(){
  stopCode()
  codeStatus={state:'connecting'}
  codeRoom=hostCode(state.room.id,state.link.key,s=>{
   codeStatus=s
   if(state?.room.phase==='waiting'&&screen==='room')waiting()
  })
 }
 function disconnect(){
  stopCode()
  const old=ws
  ws=null;state=null;pending=false;pendingBots=null
  clearInterval(refreshTimer);clearTimeout(waitTimer);screen='';tick++
  if(old){
   if(old.readyState===1)old.send('{"type":"leave"}')
   old.close()
  }
 }
 function close(msg){
  disconnect();home()
  if(msg)notice(msg)
 }
 function send(type,data){
  if(ws?.readyState!==1)return false
  if((type==='state'||type==='input')&&ws.bufferedAmount>65536)return false
  ws.send(JSON.stringify({type,round:state?.round||0,data}))
  return true
 }
 function options(id,values,n){
  return '<div class="options" id="'+id+'">'+values.map((name,i)=>'<button data-idx="'+i+'" class="'+(i===n?'on':'')+'" aria-pressed="'+(i===n)+'">'+name+'</button>').join('')+'</div>'
 }
 function choose(id,set){
  const buttons=el(id).querySelectorAll('button')
  for(const b of buttons)b.onclick=()=>{
   for(const c of buttons){c.classList.toggle('on',b===c);c.setAttribute('aria-pressed',String(b===c))}
   set(Number(b.dataset.idx))
  }
 }
 function callsign(){
  el('call').oninput=e=>{nickname=e.target.value;error('')}
 }
 function validName(){
  nickname=el('call').value.trim()
  if(!nickname||clean(nickname)!==nickname){
   error('Use letters, numbers, spaces, underscores or dashes for your callsign.')
   el('call').focus();return false
  }
  saveName();return true
 }
 function download(from=''){
  previous=from
  show('download','Host app','<p>Run Blockline on your computer to host or join a match. The Windows desktop game opens in its own window.</p><div class="hostDownloads"><a download href="/Blockline-Setup.exe">'+icon('save')+'Windows · Installer</a>'+sources.map((key,i)=>'<a download href="/Blockline-'+key+'.zip">'+icon('save')+labels[i]+'</a>').join('')+'</div><p class="hint">Extract the ZIP and run Blockline. Choose Host Lobby → Internet code and share your code privately.</p>',btn('done','Done','check'))
  el('done').onclick=back
 }
 function problem(message){
  show('problem','Multiplayer','<p>'+message+'</p>',btn('done','Main menu',''))
  el('done').onclick=()=>close()
 }
 function netUnavailable(){
  if(desktop)return problem('The local server is unavailable. Restart Blockline and try again.')
  problem(viaInvite?'This invite is unavailable. Ask the host for their latest link.':location.protocol==='file:'?'For multiplayer, launch the Blockline host app or open the link shared by the host. Choose Find Lobby to join a code, or use Solo Play.':'The host server is unavailable. Check that Blockline is running, then reopen its link.')
 }
 const banner=()=>info?.preview?'<div class="explain">This preview is private. <button id="getApp">Download the host app</button> to invite friends over the internet or a local network.</div>':''
 function bindBanner(){if(el('getApp'))el('getApp').onclick=()=>download(screen)}
 function hostForm(){
  if(!info?.canHost)return problem('This game is running on another computer. To host a new lobby, run the Blockline app on your own computer and use the menu it opens.')
  const suggested=()=>mapName(map)+' - '+clean(nickname).slice(0,19-mapName(map).length)
  if(!title||title===lastSuggested)title=suggested()
  lastSuggested=suggested()
  const access=info.canInvite?'<h3>Connection</h3>'+options('netAccess',['Internet code','Internet link','Local network'],connection)+'<p class="hint" id="netHint"></p>':''
  show('host','Host Lobby','<div class="split hostFields">'+call()+textField('Lobby name','roomName',title,22,'Pick a lobby name')+'</div><h3>Starting map</h3>'+pickMap(map,'host')+'<h3>Game mode</h3>'+options('netMode',modes,mode)+difficultyPicker(options('netLevel',levelNames,level),level)+access+banner(),btn('createRoom',info.preview?'Create preview lobby':'Create Lobby','add'),true)
  el('panel').classList.add('create')
  bindBanner();callsign()
  if(info.canInvite){
   const hints=[
    'Use PeerJS and WebRTC to connect by code. Other players may see your IP address. Share only with friends.',
    'Share a temporary Cloudflare link. Friends paste it into Find Lobby. Share privately. <a class="linkBtn" href="https://www.cloudflare.com/website-terms/" target="_blank" rel="noreferrer">Terms</a>',
    'Friends on the same network can select your game under Find Lobby.'
   ]
   const hint=()=>{el('netHint').innerHTML=hints[connection]}
   choose('netAccess',n=>{connection=n;hint()});hint()
  }
  let autoTitle=title===suggested()
  function refreshTitle(){
   lastSuggested=suggested()
   if(autoTitle)el('roomName').value=title=lastSuggested
  }
  el('call').addEventListener('input',refreshTitle)
  choose('hostMaps',n=>{map=n;refreshTitle()})
  choose('netMode',n=>mode=n)
  choose('netLevel',n=>{level=n;el('levelHint').textContent=levelHints[n]})
  el('roomName').oninput=e=>{autoTitle=false;title=e.target.value;error('')}
  el('createRoom').onclick=()=>{
   if(!validName())return
   title=el('roomName').value.trim()
   if(!title||clean(title)!==title){error('Use letters, numbers, spaces, underscores or dashes for the lobby name.');el('roomName').focus();return}
   connect({type:'create',room:title,name:nickname,slot:pref.slot,secondary:pref.secondary,map,mode,level,internet:!!info.canInvite&&connection!==2,direct:!!info.canInvite&&connection===0})
  }
  el('panel').onkeydown=e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')el('createRoom').click()}
 }
 function finder(){
  lastList=''
  const own=info?.canHost
  if(own&&!redirected&&info.rooms.some(r=>r.host.toLowerCase()===nickname.toLowerCase())){
   nickname=nickname.slice(0,9)+'-'+Math.floor(10+Math.random()*90)
  }
  const nativeJoin=info.canInvite===true
  const canCode=!info.internet && (standalone||nativeJoin||info.preview)
  const prompt=canCode?'Paste the host’s BL- code or invite link':'Paste the full link from a trusted host'
  const paste=info.internet?'':'<div class="pasteInvite"><label for="inviteURL">'+(canCode?'Internet code or link':'Internet invite')+'</label><div class="shareRow"><input type="text" id="inviteURL" autocomplete="off" spellcheck="false" maxlength="180" placeholder="'+prompt+'"><button class="shareCopy primary" id="openInvite">Join</button></div><p class="inviteHint" id="joinHint" role="status"></p></div>'
  const nameSearch=standalone?call():'<div class="split">'+call()+textField('Search lobbies','query',q,22,'Lobby or host')+'</div>'
  const listing=standalone?'':'<div class="listTop"><span class="barTitle" id="found">Looking for games</span><button id="refresh">'+icon('reload')+'Refresh</button></div><div id="rooms"></div>'
  show('find','Find Lobby',nameSearch+paste+listing+banner(),own?btn('openHost','Host Lobby','add'):btn('done','Main menu','',true),!standalone)
  bindBanner();callsign()
  if(el('openInvite')){
   const field=el('inviteURL')
   field.closest('.pasteInvite').append(el('netError'))
   const updateField=()=>{
    const link=field.value.trim().startsWith('https://')||!canCode
    el('openInvite').textContent=link?(nativeJoin?'Join by link':'Open link'):'Join by code'
    el('joinHint').textContent=link?(nativeJoin?'Paste the complete link, including the room code.':'Opens the temporary Cloudflare link in this tab.'):'Only join friends you trust. Codes use PeerJS and WebRTC, which can share your IP address with the host.'
   }
   el('openInvite').onclick=()=>{
    if(pending)return
    const url=field.value.trim(),code=canCode&&parseCode(url)
    if(!code&&!internetURL.test(url)){
     error(canCode?'Paste the complete BL- code or internet link from the host.':'Paste the complete internet link from the host, including the room code.')
     field.focus();return
    }
    if(!code&&!nativeJoin){location.assign(url);return}
    if(!validName())return
    inviteBusy(true)
    const payload={type:'join',name:nickname,slot:pref.slot,secondary:pref.secondary}
    if(code)connect(payload,code)
    else connect({...payload,invite:url})
   }
   field.oninput=()=>{error('');updateField()}
   field.onkeydown=e=>{if(e.key==='Enter')el('openInvite').click()}
   updateField()
  }
  if(standalone){el('done').onclick=()=>close();return}
  el('query').oninput=e=>{q=e.target.value;paint()}
  if(own)el('openHost').onclick=()=>{if(!pending)hostForm()}
  else el('done').onclick=()=>close()
  el('refresh').onclick=()=>{error('');poll(true)}
  paint();refreshTimer=setInterval(()=>poll(),2000)
 }
 async function poll(manual=false){
  const id=tick
  if(pending||screen!=='find')return
  const b=el('refresh')
  if(b.disabled)return
  b.disabled=true
  try{
   await directory()
   if(tick!==id||pending)return
   if(manual)lastList=''
   paint()
   if(el('netError').dataset.offline){error('');delete el('netError').dataset.offline}
  }catch{
   if(tick===id){error('Lost contact with the server. Retrying…');el('netError').dataset.offline='yes'}
  }finally{b.disabled=false}
 }
 function paint(){
  const query=q.trim().toLowerCase()
  const list=info.rooms.filter(r=>(r.name+' '+r.host+' '+mapName(r.map)).toLowerCase().includes(query))
  list.sort((a,b)=>(b.id===roomID)-(a.id===roomID)||(b.phase==='waiting')-(a.phase==='waiting')||a.name.localeCompare(b.name))
  const key=JSON.stringify(list)+query
  if(lastList===key)return
  lastList=key
  el('found').textContent=(info.internet?'Internet invite':info.preview?'Preview':'Local network')+'  /  '+list.length+' '+(list.length===1?'lobby':'lobbies')
  if(!list.length){
   el('rooms').innerHTML='<div class="emptyRoom">'+icon('wifi')+'<strong>'+(query?'No matches':'No lobbies yet')+'</strong><p>'+(query?'Try another lobby or host name.':info.preview?'Create a lobby, then open a second tab to test joining.':'Nearby lobbies appear automatically. Enter a friend’s Internet code above to play across networks.')+'</p></div>'
   return
  }
  el('rooms').innerHTML=list.map((r,i)=>{
   const label=r.phase==='waiting'?(r.count<10?'Join':'Full'):(phaseLabels[r.phase]||'Busy')
   return '<div class="roomRow"><div><strong>'+clean(r.name)+'</strong><p>'+clean(r.host)+' &nbsp;·&nbsp; '+mapName(r.map)+' &nbsp;·&nbsp; '+modes[r.mode]+' &nbsp;·&nbsp; '+levelNames[r.level]+'</p></div>'+count(r.count)+'<button class="join primary" data-i="'+i+'" '+(label==='Join'?'':'disabled')+'>'+label+'</button></div>'
  }).join('')
  for(const button of el('rooms').querySelectorAll('button'))button.onclick=()=>{
   if(!validName()||pending)return
   const r=list[+button.dataset.i]
   if(r.address){
    if(desktop){
     connect({type:'join',id:r.id,name:nickname,slot:pref.slot,secondary:pref.secondary},'',true)
     return
    }
    if(!remoteAddress(r.address)||!idPattern.test(r.id)){error('The address for this lobby is unavailable.');return}
    const args=new URLSearchParams({room:r.id,guest:nickname,slot:String(pref.slot),secondary:String(pref.secondary)})
    location.assign(r.address+'/#'+args)
    return
   }
   connect({type:'join',id:r.id,name:nickname,slot:pref.slot,secondary:pref.secondary})
  }
 }
 function lobbyTeams(){
  // Legacy hosts lack seat controls and may reject unknown guest commands.
  const editable=state.disabledBots!==undefined
  function request(command){
   if(ws?.readyState!==1||state.room.phase!=='waiting')return false
   ws.send(JSON.stringify({...command,round:state.round}))
   return true
  }
  function changeBots(disabledBots){
   if(!request({type:'bots',disabledBots}))return
   // Only the host edits bots. Include rapid edits in the next mask even
   // while the preceding room update is still in flight.
   pendingBots=disabledBots
   lobbyTeams()
  }
  teamEditor(el('lineup'),{...state,disabledBots:pendingBots??state.disabledBots},
   editable?team=>request({type:'team',team}):null,editable&&host()?changeBots:null)
 }
 function waiting(){
  const {room:r,roster}=state
  const focus=screen==='room'?document.activeElement?.id:null
  const scroll=screen==='room'?el('panel').scrollTop:0
  let body='<div class="roomstrip tile'+(Number.isInteger(r.map)?r.map:0)+'"><div><span class="roomName">'+clean(r.name)+'</span><div class="smallprint">'+mapName(r.map)+' · '+modes[r.mode]+' · '+levelNames[r.level]+'</div></div>'+count(roster.length)+'</div><div id="lineup"></div>'
  const addresses=host()&&!info.preview&&!state.internet?(info.addresses||[]):[]
  const inviteURLs=addresses.map(s=>s+'/#room='+r.id)
  const link=state.link
  const direct=link?.state==='code'
  const available=codeStatus?.state==='ready'
  const ready=direct?(available||roster.length>1):link?.state==='ready'&&internetURL.test(link.url)
  if(host()){
   if(info.preview)body+='<p class="hint">Use Find Lobby in another preview tab to join. Download the host app to invite friends.</p>'
   else if(state.internet){
    if(direct){
     if(available){
      const rotate=roster.length===1?'<button id="newLink">'+icon('reload')+'New code</button>':''
      body+='<div class="inviteLabel"><label for="address">'+icon('check')+'Internet code · Share privately</label>'+rotate+'</div><div class="shareRow"><input type="text" class="roomCode" readonly id="address"><button class="shareCopy primary" id="copyLink">'+icon('copy')+'Copy code</button></div><p class="inviteHint">Friends open Blockline and choose <strong>Find Lobby → Join by code</strong>.</p>'
     }else if(codeStatus?.state==='failed'){
      const canRetry=!codeStatus.replace||roster.length===1
      body+='<div class="explain" role="alert"><span id="linkError"></span>'+(roster.length>1?' Connected players can still play.':'')+(canRetry?' <button id="retryCode">'+(codeStatus.replace?'New code':'Retry code')+'</button>':'')+'</div>'
     }else{
      body+='<div class="connecting" role="status">'+icon('reload')+'<div>'+(codeStatus?.message||'Connecting to PeerJS…')+'<p>'+(roster.length>1?'Connected players can still play.':codeStatus?.message?'Keep this lobby open while we reconnect.':'Setting up a private game code.')+'</p></div></div>'
     }
     if(roster.length===1)body+='<div class="switchRoute"><button id="switchRoute">Use a Cloudflare link</button></div>'
    }else if(ready){
     const rotate=roster.length===1?'<button id="newLink">'+icon('reload')+'New link</button>':''
     body+='<div class="inviteLabel"><label for="address">'+icon('check')+'Verified invite · Share privately</label>'+rotate+'</div><div class="shareRow"><input type="text" readonly id="address"><button class="shareCopy primary" id="copyLink">'+icon('copy')+'Copy link</button></div><p class="inviteHint">Friends paste the full link into <strong>Find Lobby → Join by link</strong>.</p>'
    }else if(link?.state==='failed'){
     body+='<div class="explain" role="alert"><span id="linkError"></span> <button id="retryInvite">Retry</button></div>'
    }else{
     const again=link?.state==='retrying'
     body+='<div class="connecting" role="status">'+icon('reload')+'<div>'+(again?'Trying a new address…':'Verifying internet invite…')+'<p>'+(again?'The first address didn’t connect. Checking a second route.':'Copy link will appear once the game server answers.')+'</p></div></div>'
    }
    if(!direct&&roster.length===1)body+='<div class="switchRoute"><button id="switchRoute">Use an Internet code</button></div>'
   }
   else if(desktop){
    body+='<p class="hint">Friends on your network can select <strong>'+clean(r.name)+'</strong> under Find Lobby. Keep Blockline open while hosting.</p>'
   }else if(inviteURLs.length){
    body+='<label for="address">Share with players on your network</label><div class="shareRow">'+(inviteURLs.length===1?'<input type="text" readonly id="address" value="'+inviteURLs[0]+'">':'<select id="address">'+inviteURLs.map((s,i)=>'<option '+(i===shareIndex?'selected':'')+'>'+s+'</option>').join('')+'</select>')+'<button class="shareCopy" id="copyLink">'+icon('copy')+'Copy link</button></div>'
   }else body+='<p class="hint">No LAN address detected. Connect this computer to your network, then relaunch Blockline to invite other devices.</p>'
   body+='<p class="netStatus">Players can take a bot’s place or join an empty slot</p>'
  }else body+='<p class="netStatus">Waiting for '+clean(r.host)+' to start the match</p>'
  show('room','Lobby',body,(host()?btn('startMatch','Start Match','play'):'')+btn('exitRoom',host()?'Close lobby':'Leave lobby','',true))
  el('panel').classList.add('roomPanel')
  lobbyTeams()
  el('panel').scrollTop=scroll
  if(focus)el(focus)?.focus({preventScroll:true})
  if(host()){
   if(state.internet){
    el('startMatch').disabled=!ready
    if(el('newLink'))el('newLink').onclick=()=>{
     const kind=direct?'code':'link'
     show('replaceLink','Replace invite?','<p>The old '+kind+' will stop working. Your lobby and match settings will stay the same.</p>',btn('rotate','New '+kind,'reload')+btn('keepLink','Keep current '+kind,'',true))
     el('rotate').onclick=()=>{
      if(state.roster.length!==1)return waiting()
      el('rotate').disabled=true
      if(direct){startCode();waiting()}else send('retry')
     }
     el('keepLink').onclick=waiting
    }
    if(el('address'))el('address').value=direct?codeStatus.code:link.url
    if(el('retryCode'))el('retryCode').onclick=()=>{
     if(codeRoom?.resume())return
     if(state.roster.length===1){startCode();waiting()}
    }
    if(el('linkError'))el('linkError').textContent=direct?codeStatus.message:link.message
    if(el('switchRoute'))el('switchRoute').onclick=()=>{
     const heading=direct?'Use a link?':'Use a code?'
     const note=direct?'Your code will expire. Blockline will start a temporary Cloudflare link for this lobby.':'This replaces the link and keeps your lobby. Friends can join with a code through PeerJS and WebRTC. Peers may see each other’s IP address.'
     show('replaceLink',heading,'<p>'+note+'</p>',btn('changeRoute',direct?'Create link':'Create code','reload')+btn('keepLink','Cancel','',true))
     el('changeRoute').onclick=()=>{el('changeRoute').disabled=true;connection=direct?1:0;send(direct?'useLink':'useCode')}
     el('keepLink').onclick=waiting
    }
    if(el('retryInvite')){
     const retry=el('retryInvite')
     retry.disabled=roster.length!==1
     retry.onclick=()=>{retry.disabled=true;send('retry')}
    }
   }
   el('startMatch').onclick=()=>{el('startMatch').disabled=true;send('start')}
   const field=el('address')
   if(field){
    field.onchange=()=>{shareIndex=field.selectedIndex}
    field.onclick=()=>field.select?.()
    el('copyLink').onclick=async()=>{
     const value=field.value
     try{await navigator.clipboard.writeText(value);notice(direct?'Lobby code copied':'Lobby link copied')}
     catch{
      const tmp=document.createElement('textarea');tmp.value=value;document.body.appendChild(tmp);tmp.select()
      let ok=false;try{ok=document.execCommand('copy')}catch{}tmp.remove()
      if(ok)notice(direct?'Lobby code copied':'Lobby link copied');else{field.select?.();notice('Select the invite and copy it to share.')}
     }
    }
   }
  }
  el('exitRoom').onclick=back
 }
 function back(){
  if(screen==='confirm'||screen==='replaceLink'){waiting();return}
  if(screen==='download'&&previous==='host'){hostForm();return}
  if(screen==='download'&&previous==='find'){finder();return}
  if(screen==='room'&&host()&&state.roster.length>1){
   show('confirm','Close lobby?','<p>Everyone will return to the main menu.</p>',btn('reallyLeave','Close lobby','')+btn('keep','Keep lobby open','',true))
   el('reallyLeave').onclick=()=>close();el('keep').onclick=waiting
   return
  }
  close()
 }
 function inviteBusy(busy){
  if(!el('joinHint')||(!busy&&!el('openInvite').disabled))return
  const b=el('openInvite'),hint=el('joinHint')
  if(busy){hint.dataset.normal=hint.textContent;b.dataset.normal=b.textContent}
  hint.textContent=busy?'Connecting to the host through Blockline…':hint.dataset.normal
  b.disabled=el('inviteURL').readOnly=el('call').readOnly=busy
  b.textContent=busy?'Joining…':b.dataset.normal||'Join by code'
 }
 function fail(msg){
  if(state){close(msg);return}
  const old=ws;ws=null;old?.close();pending=false;clearTimeout(waitTimer)
  if(el('createRoom'))el('createRoom').disabled=false
  inviteBusy(false)
  error(msg)
 }
 function connect(payload,code='',lan=false){
  if(pending||ws)return
  pending=true;error('')
  if(el('createRoom'))el('createRoom').disabled=true
  let socket
  const throughApp=!!payload.invite
  try{
   if(code){
    el('joinHint').textContent='Connecting to PeerJS…'
    socket=joinCode(code,payload.name,message=>{
     if(socket===ws&&pending&&el('joinHint'))el('joinHint').textContent=message
    })
   }
   else{
    const endpoint=new URL(lan?'join-lan':throughApp?'join':'play',desktop?'http://127.0.0.1:'+desktop.port+'/':base)
    endpoint.protocol=endpoint.protocol==='https:'?'wss:':'ws:'
    socket=new WebSocket(endpoint.href)
   }
  }
  catch{return fail('The lobby connection is unavailable. Restart Blockline.')}
  ws=socket
  const timedOut=()=>fail(code?'The host did not respond. Check the code or try an Internet link.':'The host did not respond. Ask for the latest link and try again.')
  waitTimer=setTimeout(timedOut,code?33000:throughApp||lan?26000:8000)
  socket.onopen=()=>{
   if(socket!==ws)return
   if(code){clearTimeout(waitTimer);waitTimer=setTimeout(timedOut,7000)}
   socket.send(JSON.stringify(payload))
  }
  socket.onclose=e=>{if(socket===ws)fail(code?(e.message||'The connection to the code lobby ended.'):(viaInvite||throughApp)?'The lobby closed or lost its connection. Ask the host for a new invite.':'Disconnected from the host. Check the connection and rejoin.') }
  socket.onmessage=event=>{
   if(socket!==ws)return
   try{
    const msg=JSON.parse(event.data)
    if(msg.type==='error'||msg.type==='closed'){fail(msg.message);return}
    if(msg.type!=='room'){
     if(state?.round===msg.round)frame(msg)
     return
    }
    clearTimeout(waitTimer);pending=false
    if(!Array.isArray(msg.roster)||!validSeats(msg.roster,msg.disabledBots))return fail('Invalid team settings. Check that everyone has the latest build.')
    if(msg.disabledBots===pendingBots)pendingBots=null
    const prev=state
    state=msg
    if(host()&&msg.link?.state==='code'){
     if(!codeRoom||msg.link.key!==prev?.link?.key)startCode()
    }else if(codeRoom)stopCode()
    const phase=msg.room.phase, before=prev?.room.phase
    if(phase==='waiting'){
     if(before==='results')ended()
     if(screen!=='confirm')waiting()
     return
    }
    if(msg.link?.state==='failed'&&prev?.link?.state==='ready')notice('Internet connection lost. Return to the lobby to retry.')
    if(host()&&prev)for(const p of prev.roster)if(!msg.roster.some(a=>a.id===p.id))drop(p.id)
    if(phase==='loading'&&before!=='loading'){
     clearInterval(refreshTimer);screen='loading';tick++
     prepare(msg,()=>{if(socket===ws&&state?.room.phase==='loading')send('loaded')})
    }
    if(phase==='playing'&&before!=='playing'){
     if(host())for(let i=1;i<10;i++)if(!msg.roster.some(p=>p.id===i))drop(i)
     screen='playing';begin()
    }
    if(phase==='results'){
     screen='results'
     if(before!=='results'){
      const current=msg.roster.find(p=>p.id===msg.self)
      if(current&&(current.slot!==pref.slot||current.secondary!==pref.secondary)){
       socket.send(JSON.stringify({type:'loadout',round:msg.round,slot:pref.slot,secondary:pref.secondary}))
      }
     }
     voted?.(msg.vote)
    }
   }catch(e){console.error(e);fail('Game sync failed. Return to the lobby and try again.')}
  }
 }
 async function enter(which){
  if(ws||pending)return
  const key=++tick
  if(standalone){
   if(which==='host')return problem('To host, run the Blockline app on your computer. To join a friend, choose Find Lobby and enter their code.')
   info={rooms:[],canHost:false,preview:false};finder();return
  }
  try{await directory()}catch{if(key===tick)netUnavailable();return}
  if(key!==tick)return
  if(which==='host'){map=pref.map;mode=pref.mode;level=pref.level;hostForm()}else finder()
 }
 el('host').onclick=()=>enter('host')
 el('find').onclick=()=>enter('find')
 el('packages').onclick=()=>download()
 if(!standalone&&(desktop||/^https?:$/.test(location.protocol)))directory().then(()=>{
  if((!hasInvite&&!info.internet)||tick!==0)return
  history.replaceState(null,'',location.pathname)
  finder()
  if(!hasInvite)return
  const r=info.rooms.find(r=>r.id===roomID&&!r.address)
  if(!r){error('The invited lobby is no longer available.');return}
  if(!info.internet&&redirected&&r.phase==='waiting'&&validName()){
   // The LAN redirect crosses local-storage origins. Carry the selected pair.
   if(/^[0-3]$/.test(invite.get('slot')))pref.slot=Number(invite.get('slot'))
   if(/^[4-6]$/.test(invite.get('secondary')))pref.secondary=Number(invite.get('secondary'))
   connect({type:'join',id:r.id,name:nickname,slot:pref.slot,secondary:pref.secondary})
  }
 }).catch(()=>{if(viaInvite&&tick===0)netUnavailable()})
 window.addEventListener('pagehide',()=>{if(ws)close()})
 function castVote({map,mode}){
  if(ws?.readyState!==1||state?.room.phase!=='results')return
  ws.send(JSON.stringify({type:'vote',round:state.round,map,mode}))
 }
 return {back,send,disconnect,host,castVote,get vote(){return state?.vote},get connected(){return !!state},get room(){return state?.room}}
}
