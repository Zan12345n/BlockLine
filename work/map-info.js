import {icon} from './icons.js'
export const maps=[
 {name:'Pier 7',area:'56 × 62'},
 {name:'Alpine Relay',area:'76 × 88'},
 {name:'Neon District',area:'84 × 92'},
 {name:'Red Canyon',area:'92 × 100'},
 {name:'Gale Ridge',area:'104 × 112'},
 {name:'Iron Works',area:'112 × 120'},
 {name:'Lunar Array',area:'120 × 132'}
]
export const mapName=id=>maps[id]?.name||maps[0].name
export function pickMap(selected,scope){
 const vote=scope==='vote'
 return '<div class="mapGrid" id="'+scope+'Maps" role="group" aria-label="Map">'+maps.map((m,i)=>{
  const active=i===selected
  return '<button class="mapTile tile'+i+(active?' on':'')+'" '+(vote?'data-vote="map"':scope==='solo'?'data-key="map"':'')+' data-idx="'+i+'" aria-pressed="'+active+'">'+
   '<span class="mapCheck">'+icon('check')+'</span>'+(vote?counter():'')+
   '<span class="mapCaption"><strong>'+m.name+'</strong><small>'+m.area+' m</small></span></button>'
 }).join('')+'</div>'
}
export function counter(){return '<span class="votes">'+icon('people')+'<b>0</b></span>'}
