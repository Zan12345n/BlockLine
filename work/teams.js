import {icon} from './icons.js'

// Seats 0..4 belong to Alpha, 5..9 to Bravo. A set bit leaves that
// seat empty whenever no human is using it, including after a disconnect.
export const noBots=(1<<10)-1
export const seatOf=player=>player.seat===undefined?player.id:player.seat
export function validSeats(roster,disabledBots=0){
 if(!Number.isInteger(disabledBots)||disabledBots<0||disabledBots>noBots)return false
 let occupied=0
 for(const player of roster){
  if(!player)return false
  const seat=seatOf(player)
  if(!Number.isInteger(seat)||seat<0||seat>=10||occupied&(1<<seat))return false
  occupied|=1<<seat
 }
 return true
}

export function soloSize({team,disabledBots}){
 const size=[0,0]
 for(let seat=0;seat<10;seat++){
  if(seat===team*5||!(disabledBots&(1<<seat)))size[Number(seat>=5)]++
 }
 return size[team]+'v'+size[1-team]
}

// Render the same two lineups for solo play and the waiting room. Only
// the host (or solo player) supplies a handler for changing bot settings.
export function teamEditor(root,{roster,self,disabledBots=0},switchTeam,setBots){
 const teams=['Alpha','Bravo']
 const players=new Map(roster.map(p=>[seatOf(p),p]))
 const mine=Number(seatOf(roster.find(p=>p.id===self))>=5)
 const focused=root.contains(document.activeElement)?document.activeElement.id:''
 const full=roster.filter(p=>Number(seatOf(p)>=5)!==mine).length===5
 const target=teams[1-mine]
 const switchButton=switchTeam?'<button id="switchTeam" title="Join '+target+'" '+(full?'disabled':'')+'>'+icon('cycle')+(full?target+' full':'Switch teams')+'</button>':''
 let html='<div class="teamTools"><h3>Teams &amp; bots</h3>'+switchButton+'</div><div class="teams">'
 for(const [side,name] of teams.entries()){
  let rows='',count=0
  for(let i=0;i<5;i++){
   const seat=5*side+i,player=players.get(seat)
   if(player){
    count++
    const crown=!player.id&&player.name?icon('crown'):''
    rows+='<div class="seat">'+crown+'<span data-player="'+seat+'"></span>'+(player.id===self?'<small>YOU</small>':'')+'</div>'
   }else{
    const empty=disabledBots&(1<<seat)
    if(!empty)count++
    const label=(empty?'Add bot to ':'Remove bot from ')+name+' slot '+(i+1)
    const control=setBots?'<button id="botSeat'+seat+'" data-seat="'+seat+'" aria-label="'+label+'" title="'+label+'">'+
      icon(empty?'add':'x')+(empty?'Add bot':'Remove')+'</button>':''
    rows+='<div class="seat '+(empty?'open':'bot')+'"><span>'+(empty?'Empty':'Bot')+'</span>'+control+'</div>'
   }
  }
  html+='<section class="'+(side===mine?'ally':'foe')+'"><h3>'+name+'<span>'+count+' / 5</span></h3>'+rows+'</section>'
 }
 html+='</div>'
 if(setBots)html+='<div class="botTools"><button id="clearBots" '+(disabledBots===noBots?'disabled':'')+'>Remove all bots</button>'+
   '<button id="fillBots" '+(!disabledBots?'disabled':'')+'>Fill with bots</button></div>'
 root.innerHTML=html
 for(const el of root.querySelectorAll('[data-player]'))el.textContent=players.get(+el.dataset.player).name||'Player'
 if(switchTeam)root.querySelector('#switchTeam').onclick=()=>switchTeam(1-mine)
 if(setBots){
  for(const button of root.querySelectorAll('[data-seat]'))button.onclick=()=>setBots(disabledBots^(1<<Number(button.dataset.seat)))
  root.querySelector('#clearBots').onclick=()=>setBots(noBots)
  root.querySelector('#fillBots').onclick=()=>setBots(0)
 }
 if(focused)document.getElementById(focused)?.focus({preventScroll:true})
}
