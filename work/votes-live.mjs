// Start an isolated host with -preview -no-open -port 7396, then run
// node votes-live.mjs [port] on Node 24+. Two tests wait a real minute.
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'

const port = Number(process.argv[2] || 7396)
assert(Number.isInteger(port) && port > 1023 && port <= 65535)
const origin = 'http://127.0.0.1:' + port
const sockets = []
async function player(name) {
  const socket = new WebSocket('ws://127.0.0.1:' + port + '/play', {headers:{Origin:origin}})
  sockets.push(socket)
  let last, error
  socket.onmessage = ({data}) => {
    const msg = JSON.parse(data)
    if (msg.type === 'room') {
      if (last?.round && msg.room.phase === 'waiting') error = 'Rematch reopened the lobby'
      last = msg
    }
    if (msg.type === 'closed' || msg.type === 'error') error = msg.message
  }
  socket.onerror = event => { error = event.message }
  socket.onclose = () => { error ||= 'Disconnected' }
  async function until(description, condition, timeout = 4000) {
    const deadline = performance.now() + timeout
    while (!error && performance.now() < deadline) {
      if (condition(last)) return last
      await delay(10)
    }
    assert.fail(name + ' ' + (error || ('timed out waiting for ' + description + ' ' + JSON.stringify(last))))
  }
  await until('connection', () => socket.readyState === WebSocket.OPEN)
  function send(type, fields = {}) {
    socket.send(JSON.stringify({type, round:last?.round || 0, ...fields}))
  }
  return {
    send,
    vote:(map,mode) => send('vote',{map,mode}),
    state:(round,phase,check=()=>true,timeout) => until('round ' + round + ' ' + phase,
      s=>s?.round===round && s.room.phase===phase && check(s),timeout)
  }
}

async function start(name, count, map = 0, mode = 0) {
  const host = await player(name)
  const players = [host]
  host.send('create',{name:'Host',room:name,map,mode,level:3,slot:3,secondary:6})
  const {room} = await host.state(0,'waiting')
  const listing = await (await fetch(origin + '/api/rooms')).json()
  assert.equal(listing.rooms.find(r=>r.id===room.id)?.map, map)
  for (let i=1; i<count; i++) {
    const guest = await player(name + i)
    guest.send('join',{id:room.id,name:'Guest' + i,slot:1,secondary:5})
    await guest.state(0,'waiting')
    players.push(guest)
  }
  await host.state(0,'waiting',s=>s.room.count===count)
  host.send('start')
  await load(players,1,map,mode)
  return players
}
async function load(players,round,map,mode,timeout = 4000) {
  const packets = await Promise.all(players.map(p=>p.state(round,'loading',undefined,timeout)))
  for (const {room,roster,vote} of packets) {
    assert.deepEqual([room.map,room.mode,room.level,room.count],[map,mode,3,players.length])
    assert.equal(vote,undefined)
    assert(roster.every(p=>!p.loaded))
  }
  players.forEach(p=>p.send('loaded'))
  await Promise.all(players.map(p=>p.state(round,'playing')))
  return packets[0].roster
}
async function finish(players,round) {
  const start = performance.now()
  players[0].send('finish',{data:{round}})
  for (const p of players) {
    const {vote} = await p.state(round,'results')
    assert.deepEqual([vote.map,vote.mode,vote.ready,vote.total],[-1,-1,0,players.length])
    assert.deepEqual(vote.maps,Array(7).fill(0))
    assert.deepEqual(vote.modes,[0,0])
    assert(vote.remaining > 59000 && vote.remaining <= 60000)
  }
  return start
}

async function rematches() {
  const peers = await start('Pair',2)
  const [a,b] = peers
  await finish(peers,1)
  a.send('reset')
  a.vote(3,-1)
  let status = (await b.state(1,'results',s=>s.vote.maps[3]===1)).vote
  assert.deepEqual([status.map,status.mode,status.ready],[-1,-1,0])
  b.vote(-1,1)
  status = (await a.state(1,'results',s=>s.vote.modes[1]===1)).vote
  assert.deepEqual([status.map,status.mode,status.ready],[3,-1,0])
  a.vote(1,1)
  status = (await b.state(1,'results',s=>s.vote.ready===1)).vote
  assert.deepEqual([status.maps,status.modes,status.total],[[0,1,0,0,0,0,0],[0,2],2])
  b.send('loadout',{slot:2,secondary:4})
  b.vote(1,1)
  const roster = await load(peers,2,1,1)
  assert.deepEqual([roster[1].slot,roster[1].secondary],[2,4])
  await finish(peers,2)
  b.send('vote',{round:1,map:3,mode:0})
  b.send('vote',{map:1})
  b.vote(2,-1)
  await a.state(2,'results',s=>s.vote.maps[2]===1)
  a.vote(2,0)
  await b.state(2,'results',s=>s.vote.ready===1)
  b.send('leave')
  await load([a],3,2,0)
  await finish([a],3)
  a.vote(6,1)
  await load([a],4,6,1)
  console.log('Human-only counts, partial votes, changed selections, loadout, guest departure and three immediate rematches passed')
}

async function majority() {
  const peers = await start('Majority',4,3)
  const [a,b,c,d] = peers
  await finish(peers,1)
  d.vote(3,0)
  await a.state(1,'results',s=>s.vote.ready===1)
  d.send('leave')
  const {vote} = await a.state(1,'results',s=>s.vote.total===3)
  assert.deepEqual([vote.maps,vote.modes,vote.ready],[Array(7).fill(0),[0,0],0])
  a.vote(0,0)
  b.vote(0,1)
  c.vote(3,1)
  await load([a,b,c],2,0,1)
  console.log('Departed votes removed and independent mode and map majorities passed')
}

async function timeout(partial) {
  const name = partial ? 'Partial' : 'Abstain'
  const peers = await start(name,2,6,0)
  const startedAt = await finish(peers,1)
  if (partial) {
    peers[0].vote(2,-1)
    await delay(6000)
    peers[1].vote(-1,1)
    const {vote} = await peers[0].state(1,'results',s=>s.vote.modes[1]===1)
    assert(vote.remaining<=55000 && vote.ready===0)
  }
  await load(peers,2,partial?2:0,partial?1:0,65000)
  const elapsed = performance.now()-startedAt
  assert(elapsed>=59900 && elapsed<64000,name+' vote ended after '+elapsed+' ms')
  console.log(name + ' timed rematch passed in ' + (elapsed/1000).toFixed(2) + ' seconds')
}

try {
  await Promise.all([rematches(),majority(),timeout(true),timeout(false)])
} finally {
  for (const socket of sockets) socket.close()
}
