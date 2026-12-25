import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {parseCode,validCodeRoom,watchConnection} from './code-play.js'

const code='BL-ABCDE-FGHJK-LMNPQ-RSTUV'
assert.equal(parseCode(code.toLowerCase()),'ABCDEFGHJKLMNPQRSTUV')
assert.equal(parseCode('  '+code.replaceAll('-',' ')+'  '),parseCode(code))
for(const bad of [code.slice(0,-1),code+'A',code.replace('H','0'),code.replace('A','I'),'https://example.com/'])assert.equal(parseCode(bad),'')

const packet={
 type:'room',internet:true,self:5,round:0,
 room:{id:'28bc1534ad19',host:'Sage',name:'Signal Check',count:2,phase:'waiting',map:6,mode:1,level:3,address:''},
 roster:[{id:0,name:'Sage',slot:3,secondary:6},{id:5,name:'Redwood',slot:0,secondary:4}]
}
const previous={id:packet.room.id,host:packet.room.host,self:5}
const check=(m,p)=>validCodeRoom(m,'Redwood',p)
assert.ok(check(packet))
const switched={...packet,disabledBots:1023,roster:packet.roster.map((p,i)=>({...p,seat:i?0:5}))}
assert.ok(check(switched,previous))
for(const phase of ['loading','playing','results']){
 const m={...packet,round:1,room:{...packet.room,phase}}
 assert.ok(!check(m))
 assert.ok(check(m,previous))
}
for(const change of [
 ...[-1,1024,1.1,null,'3'].map(disabledBots=>({disabledBots})),
 ...[-1,10,1.1,null,'3',0].map(seat=>({roster:[packet.roster[0],{...packet.roster[1],seat}]})),
 {self:0},{self:4},{self:5.1},{round:-1},{round:0.1},{link:null},{internet:false},{roster:[]},
 {roster:[packet.roster[0],null]},
 {roster:[...packet.roster,packet.roster[1]],room:{...packet.room,count:3}},
 ...[{secondary:3},{slot:4},{name:'Other'}].map(p=>({roster:[packet.roster[0],{...packet.roster[1],...p}]})),
 ...[{phase:'unknown'},{count:22},{level:4},{mode:2},{map:7},{map:-1},{host:'Guest'},{id:'?'},{name:'<>'}].map(r=>({room:{...packet.room,...r}}))
]){
 assert.equal(check({...packet,...change}),false)
 assert.equal(check({...packet,...change},previous),false)
}
for(const change of [{host:'Other'},{self:1},{id:'28bc1534ad11'}])assert.ok(!check(packet,{...previous,...change}))

const conn=new EventEmitter()
const oldSet=globalThis.setTimeout,oldClear=globalThis.clearTimeout
const pending=new Set()
try{
 globalThis.setTimeout=(fn,ms)=>{
  assert.equal(ms,10000)
  const entry={fn};pending.add(entry);return entry
 }
 globalThis.clearTimeout=id=>pending.delete(id)
 const state=name=>conn.emit('iceStateChanged',name)
 let expired=false
 const stop=watchConnection(conn,()=>{expired=true})
 for(const restored of ['connected','completed']){
  state('disconnected');state('disconnected')
  assert.equal(pending.size,1)
  state(restored)
  assert.equal(pending.size,0)
 }
 state('disconnected')
 assert.ok(!expired)
 pending.values().next().value.fn()
 assert.ok(expired)
 stop()
 state('disconnected')
 assert.equal(pending.size,0)
 assert.equal(conn.listenerCount('iceStateChanged'),0)
}finally{
 globalThis.setTimeout=oldSet
 globalThis.clearTimeout=oldClear
}
console.log('Invite parsing, room identity, seat and loadout validation, WebRTC recovery and cleanup passed.')
