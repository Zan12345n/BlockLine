import {validSeats} from './teams.js'
import {maps} from './map-info.js'
import {modes,validPair} from './sim.js'

// The host runs the normal lobby and game on their computer. Signaling only
// introduces WebRTC peers. The invite, host key and game messages are never
// included in the signaling metadata. The host key stays on loopback.
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>alphabet[x&31]).join('')
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
const bytes=s=>new TextEncoder().encode(s)
const badRoute='Could not reach PeerJS. Check your connection or use an Internet link.'
const noPeer='The host is offline or the code changed. Ask for the current code.'
const noRoute='The computers could not connect over WebRTC. Try an Internet link or another network.'
const lost='The connection to the host was lost. Rejoin if the lobby is still open.'
const invalidRoom='The host sent an invalid lobby update. Check that you both have the latest version.'
const unsupported='Internet codes require WebRTC. Update Blockline or use an Internet link.'
export function parseCode(value){
 const s=value.toUpperCase().replace(/[\s-]/g,'').replace(/^BL(?=.{20}$)/,'')
 return /^[A-HJ-NP-Z2-9]{20}$/.test(s)?s:''
}
function display(code){return 'BL-'+code.match(/.{5}/g).join('-')}

// A brief loss of connectivity can recover on its own. If the browser stays
// disconnected, close both ends of the bridge and release the player's seat.
export function watchConnection(conn,expire){
 let timer
 function change(state){
  if(state==='disconnected'){
   timer??=setTimeout(expire,10000)
  }else if(state==='connected'||state==='completed'){
   clearTimeout(timer);timer=undefined
  }
 }
 conn.on('iceStateChanged',change)
 return ()=>{clearTimeout(timer);conn.off('iceStateChanged',change)}
}

// Keep the same room and player throughout the session. A code join must
// start in a waiting lobby, just like joining through the desktop app.
export function validCodeRoom(msg,player,previous){
 const {room:r,roster,self,round}=msg
 const index=(n,length)=>Number.isInteger(n)&&n>=0&&n<length
 if(msg.internet!==true||'link' in msg||!r||r.address||!index(self,10)||self===0||
    typeof r.id!=='string'||!/^[a-f0-9]{12}$/.test(r.id)||!Number.isSafeInteger(round)||round<0||
    typeof r.name!=='string'||!/^[a-zA-Z0-9 _-]{1,22}$/.test(r.name)||
    !index(r.map,maps.length)||!index(r.mode,modes.length)||!index(r.level,4)||
    !['waiting','loading','playing','results'].includes(r.phase)||
    !Array.isArray(roster)||roster.length>10||r.count!==roster.length||!validSeats(roster,msg.disabledBots))return false
 if(previous?(previous.id!==r.id||previous.self!==self||previous.host!==r.host):r.phase!=='waiting')return false
 const names=new Map()
 for(const p of roster){
  if(!p||!index(p.id,10)||names.has(p.id)||typeof p.name!=='string'||
     !/^[a-zA-Z0-9 _-]{1,14}$/.test(p.name)||!validPair(p.slot,p.secondary))return false
  names.set(p.id,p.name)
 }
 return names.has(0)&&names.get(0)===r.host&&names.has(self)&&names.get(self)===player
}

async function setup(code,host){
 if(!globalThis.RTCPeerConnection||!crypto.subtle)throw Error(unsupported)
 const [{Peer,util},hash,key]=await Promise.all([
  import('peerjs'),
  crypto.subtle.digest('SHA-256',bytes('blockline-room:'+code)),
  crypto.subtle.importKey('raw',bytes(code),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
 ])
 const id='bl10-'+hex(hash).slice(0,32)
 const proof=async text=>hex(await crypto.subtle.sign('HMAC',key,bytes(text)))
 const verify=(text,signature)=>/^[a-f0-9]{64}$/.test(signature)&&crypto.subtle.verify('HMAC',key,Uint8Array.from(signature.match(/../g),v=>parseInt(v,16)),bytes(text))
 // Try the same relay endpoints over TCP too. Some networks do not
 // allow direct UDP data connections between the two machines.
 const config={...util.defaultConfig,iceServers:util.defaultConfig.iceServers.map(server=>{
  const urls=[].concat(server.urls)
  return {...server,urls:urls.concat(urls.filter(u=>u.startsWith('turn:')&&!u.includes('?')).map(u=>u+'?transport=tcp'))}
 })}
 const peer=new Peer(host?id:'guest-'+random(24),{secure:true,token:random(32),debug:0,config})
 peer.on('call',call=>call.close())
 return {peer,id,proof,verify}
}

// A fresh challenge in each direction prevents replay. The guest proves
// possession of the code before any local game socket is created.
export function hostCode(room,key,update){
 const code=random(20),links=new Set()
 let peer,closed=false,retry,watchdog,retries=0,paused=false,replace=false
 const status=(state,message='')=>{
  if(!closed)update({state,message,replace,code:state==='ready'?display(code):''})
 }
 function stop(){
  closed=true
  clearTimeout(watchdog);clearTimeout(retry)
  for(const end of links)end()
  peer?.destroy()
 }
 function fail(message,newCode=false){
  if(closed)return
  clearTimeout(watchdog);clearTimeout(retry)
  paused=true;replace=newCode
  status('failed',message)
 }
 function armWatchdog(ms){
  clearTimeout(watchdog)
  watchdog=setTimeout(()=>{
   if(closed||paused||peer?.open)return
   if(!peer){fail(badRoute,true);stop();return}
   // Only stop signaling. PeerJS leaves established data channels intact.
   if(peer.disconnected||peer.destroyed)fail(badRoute,peer.destroyed)
   else peer.disconnect()
  },ms)
 }
 function reconnect(){
  if(closed||paused||peer.open)return
  if(peer.destroyed){fail(badRoute,true);return}
  armWatchdog(8000)
  try{if(peer.disconnected)peer.reconnect()}catch{fail(badRoute,true)}
 }
 function resume(){
  if(closed||!paused||replace||!peer||peer.destroyed)return false
  paused=false;retries=0
  status('connecting','Restoring the same code…')
  reconnect()
  return true
 }
 armWatchdog(16000)
 setup(code,true).then(({peer:client,proof,verify})=>{
  if(closed){client.destroy();return}
  peer=client
  peer.on('open',()=>{
   clearTimeout(watchdog);clearTimeout(retry);retries=0
   status('ready')
  })
  peer.on('error',e=>{
   if(closed)return
   if(e.type==='unavailable-id')fail('This code is unavailable. Create a fresh code.',true)
   else if(e.type==='browser-incompatible')fail(unsupported,true)
  })
  peer.on('close',()=>{if(!closed&&!paused)fail(badRoute,true)})
  peer.on('disconnected',()=>{
   if(closed||paused||peer.destroyed)return
   clearTimeout(watchdog);clearTimeout(retry)
   // A temporary signaling outage need not interrupt an existing game.
   if(retries>=3){fail(badRoute);return}
   retries++
   status('connecting','Retrying PeerJS · '+retries+' of 3')
   retry=setTimeout(reconnect,1200*retries)
  })
  peer.on('connection',conn=>{
   if(closed||links.size>=16||conn.serialization!=='raw'||conn.label!=='blockline-10'){conn.close();return}
   const challenge=random(32)
   let local,phase='opening',last=performance.now(),count=0
   const timeout=setTimeout(end,20000)
   const unwatch=watchConnection(conn,end)
   function end(){
    if(!links.delete(end))return
    unwatch();clearTimeout(timeout);phase='closed'
    local?.close();conn.close()
   }
   links.add(end)
   conn.on('error',end);conn.on('close',end)
   conn.on('open',()=>{
    if(phase!=='opening')return
    phase='proof';conn.send(challenge)
   })
   conn.on('data',async data=>{
    try{
     if(typeof data!=='string'||data.length>4096)return end()
     if(phase==='proof'){
      phase='verifying'
      if(!/^[A-HJ-NP-Z2-9]{32}:[a-f0-9]{64}$/.test(data))return end()
      const [nonce,signature]=data.split(':')
      const pair=challenge+':'+nonce
      if(!await verify('guest:'+pair,signature))return end()
      const response=await proof('host:'+pair)
      if(phase!=='verifying')return
      local=new WebSocket('ws://'+(window.blocklineDesktop?'127.0.0.1:'+window.blocklineDesktop.port:location.host)+'/peer')
      local.onclose=end;local.onerror=end
      local.onopen=()=>{
       if(phase!=='verifying')return
       local.send(JSON.stringify({type:'attach',id:room,key}))
       phase='join'
       conn.send(response)
      }
      local.onmessage=event=>{
       if(!conn.open||typeof event.data!=='string')return end()
       const buffered=conn.dataChannel?.bufferedAmount||0
       if(buffered>524288)return end()
       // Drop old snapshots while congested. Never drop joins, votes or results.
       if(buffered>65536 && event.data.includes('"type":"state"'))return
       conn.send(event.data)
      }
      return
     }
     if(performance.now()-last>1000){last=performance.now();count=0}
     if(++count>120)return end()
     if(phase==='join'){
      const m=JSON.parse(data)
      if(m?.type!=='join')return end()
      clearTimeout(timeout);phase='playing'
      local.send(JSON.stringify({type:'join',id:room,name:m.name,slot:m.slot,secondary:m.secondary}))
      return
     }
     if(phase!=='playing'||local.readyState!==1||local.bufferedAmount>131072)return end()
     const type=JSON.parse(data)?.type
     if(!['loaded','input','leave','vote','loadout','team'].includes(type))return end()
     local.send(data)
     if(type==='leave')end()
    }catch{end()}
   })
  })
 }).catch(e=>{fail(e.message===unsupported?unsupported:badRoute,true);stop()})
 return {close:stop,resume}
}

// Keep one transport interface for the game's lobby, rounds and voting.
export function joinCode(code,player,progress){
 let peer,conn,phase='opening',unwatch,timeout,identity
 function close(message){
  if(socket.readyState===3)return
  clearTimeout(timeout);unwatch?.()
  socket.readyState=3
  phase='closed'
  conn?.close()
  peer?.destroy()
  socket.onclose?.({message})
 }
 const socket={
  readyState:0,
  get bufferedAmount(){return conn?.dataChannel?.bufferedAmount||0},
  send(data){
   if(socket.readyState!==1)return
   if(conn?.open)conn.send(data)
   else close('Connection to the code lobby was lost.')
  },
  close:()=>close()
 }
 timeout=setTimeout(()=>close(badRoute),12000)
 setup(code,false).then(({peer:client,id,proof,verify})=>{
  if(socket.readyState===3){client.destroy();return}
  peer=client
  peer.on('connection',other=>other.close())
  peer.on('error',e=>{
   if(socket.readyState!==0)return
   // One rejected ICE candidate doesn't mean every route has failed.
   if(conn&&e.type==='webrtc')return
   close(e.type==='peer-unavailable'?noPeer:e.type==='browser-incompatible'?unsupported:badRoute)
  })
  peer.on('disconnected',()=>{if(!conn&&socket.readyState===0)close(badRoute)})
  peer.on('open',()=>{
   if(socket.readyState!==0||conn)return
   clearTimeout(timeout)
   progress('Finding the host and checking WebRTC routes…')
   try{conn=peer.connect(id,{serialization:'raw',reliable:true,label:'blockline-10'})}catch{return close(noRoute)}
   if(!conn)return close(noRoute)
   unwatch=watchConnection(conn,()=>close(socket.readyState===1?lost:noRoute))
   timeout=setTimeout(()=>close(noRoute),19500)
   conn.on('open',()=>progress('Connected to the host. Verifying your code…'))
   const nonce=random(32)
   let pair
   conn.on('close',()=>close(socket.readyState===0?noRoute:'The host closed the lobby or the connection was lost.'))
   conn.on('error',()=>close(socket.readyState===1?lost:noRoute))
   conn.on('data',async data=>{
    try{
     if(typeof data!=='string'||data.length>65536)return close(noRoute)
     if(phase==='opening'){
      if(!/^[A-HJ-NP-Z2-9]{32}$/.test(data))return close(noPeer)
      pair=data+':'+nonce
      phase='verifying'
      const response=await proof('guest:'+pair)
      if(phase==='verifying'){phase='waiting';conn.send(nonce+':'+response)}
      return
     }
     if(phase==='waiting'){
      phase='verifying'
      if(!await verify('host:'+pair,data))return close(noPeer)
      if(phase!=='verifying')return
      clearTimeout(timeout)
      phase='game';socket.readyState=1
      progress('Code verified. Waiting for the lobby roster…')
      socket.onopen?.()
      return
     }
     if(phase!=='game')return close(noRoute)
     const m=JSON.parse(data)
     if(m?.type==='room'){
      if(!validCodeRoom(m,player,identity))return close(invalidRoom)
      identity??={id:m.room.id,self:m.self,host:m.room.host}
     }else if(m?.type==='closed'||m?.type==='error'){
      if(typeof m.message!=='string'||!m.message||m.message.length>200)return close(invalidRoom)
     }else if(!identity||!['state','finish'].includes(m?.type))return close(invalidRoom)
     socket.onmessage?.({data})
    }catch{close(noRoute)}
   })
  })
 }).catch(e=>close(e.message===unsupported?unsupported:badRoute))
 return socket
}
