import {icon} from './icons.js'
import {maps,pickMap,counter} from './map-info.js'
import {modes} from './sim.js'
const duration=60000
const complete=p=>p.map>=0&&p.mode>=0
const timerText=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0')

export function resultsHTML(game,title,online){
 const a=game.me
 const stats=[['Elims',a.kills],['Deaths',a.deaths],['Best streak',a.best],['XP','+'+game.xp]]
 const rule=online?'The next match starts when all players pick both or time runs out. Bots don’t vote.':'Pick both to play again immediately, or wait for the timer.'
 return '<header class="recap">'+
  '<div class="decision"><div><h2><i class="stripes"></i>'+title+'</h2><div class="result"><span>'+game.score[0]+'</span> – <span>'+game.score[1]+'</span></div></div>'+
  '<p>'+game.map.name+' &nbsp;·&nbsp; '+modes[game.mode]+'</p></div>'+
  '<div class="stats">'+stats.map(([label,n])=>'<div><b>'+n+'</b>'+label+'</div>').join('')+'</div></header>'+
  '<div class="voteHeadline"><h2>Vote for next match</h2><div class="readyCount">'+icon('people')+'<span id="voteReady" aria-live="polite">Waiting</span></div>'+
  '<div id="voteTime" role="timer">'+icon('clock')+'<span>1:00</span></div></div>'+
  '<div class="voteBar"><i></i></div>'+
  '<h3>Map</h3>'+pickMap(-1,'vote')+'<h3>Game mode</h3>'+
  '<div class="modeGrid" role="group" aria-label="Game mode">'+modes.map((mode,i)=>
   '<button class="modeTile" data-vote="mode" data-idx="'+i+'" aria-pressed="false">'+icon(i?'pin':'target')+'<strong>'+mode+'</strong>'+counter()+'</button>').join('')+'</div>'+
  '<p id="voteHint">'+rule+'</p>'
}

// Keep the local picks independent of earlier echoes in transit. Received
// counts include our last acknowledged vote. Replace just that contribution
// while an updated vote travels to the server.
export function startVoting(panel,game,network,playNext){
 const local={map:-1,mode:-1}
 let state=null,deadline=performance.now()+duration,stopped=false,interval,shown=-1
 const buttons=[...panel.querySelectorAll('[data-vote]')]
 const time=panel.querySelector('#voteTime'),clock=time.querySelector('span')
 const hint=panel.querySelector('#voteHint'),ready=panel.querySelector('#voteReady')
 const bar=panel.querySelector('.voteBar i')
 const online=!!network,humans=online?network.room?.count:1
 function stop(){
  stopped=true
  clearInterval(interval)
 }
 function advance(){
  stop()
  playNext(local.map<0?(game.map.id+1)%maps.length:local.map,local.mode<0?game.mode:local.mode)
 }
 function tick(){
  if(stopped)return
  const rest=Math.max(0,deadline-performance.now())
  const n=Math.ceil(rest/1000)
  if(shown!==n){
   shown=n
   clock.textContent=timerText(n)
   time.classList.toggle('urgent',n<=10)
   bar.style.transform='scaleX('+(rest/duration)+')'
  }
  if(rest>0)return
  if(!online)return advance()
  for(const b of buttons)b.disabled=true
  hint.textContent='Voting closed. Loading the next match…'
  clearInterval(interval)
 }
 function paint(){
  const total=state?.total??humans
  const done=complete(local)
  const count=(state?.ready||0)-Number(!!state&&complete(state))+Number(done)
  ready.textContent=count+' / '+total+' ready'
  for(const b of buttons){
   const key=b.dataset.vote,i=+b.dataset.idx,active=local[key]===i
   const tally=(state?.[key+'s'][i]||0)-Number(state?.[key]===i)+Number(active)
   b.classList.toggle('on',active)
   b.setAttribute('aria-pressed',String(active))
   b.disabled=online&&!state
   b.querySelector('.votes b').textContent=tally
   b.setAttribute('aria-label',(key==='map'?maps[i].name:modes[i])+', '+tally+(tally===1?' vote':' votes'))
  }
  if(done)hint.textContent=count===total?'Everyone is ready. Loading the next match…':'Vote saved. You can change your picks while you wait.'
  else if(local.map>=0)hint.textContent='Pick a game mode to finish voting.'
  else if(local.mode>=0)hint.textContent='Pick a map to finish voting.'
 }
 function sync(vote){
  if(stopped||!vote)return
  deadline=Math.min(deadline,performance.now()+vote.remaining)
  state=vote
  paint();tick()
 }
 for(const b of buttons)b.onclick=()=>{
  if(stopped||b.disabled)return
  if(performance.now()>=deadline)return tick()
  const key=b.dataset.vote,i=+b.dataset.idx
  if(local[key]===i)return
  local[key]=i
  paint()
  if(online)network.castVote(local)
  else if(complete(local))advance()
 }
 interval=setInterval(tick,125)
 paint()
 if(online&&network.vote)sync(network.vote)
 else tick()
 return {stop,sync}
}
