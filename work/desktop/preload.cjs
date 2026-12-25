'use strict'
const {contextBridge,ipcRenderer}=require('electron')
if(process.isMainFrame && location.href==='blockline://game/'){
 const argument=process.argv.find(arg=>arg.startsWith('--blockline-port='))
 contextBridge.exposeInMainWorld('blocklineDesktop',{
  port:Number(argument?.split('=')[1]),
  quit:()=>ipcRenderer.send('quit-game'),
  fullscreen:()=>ipcRenderer.send('toggle-fullscreen'),
  gameControls:enabled=>ipcRenderer.send('game-controls',enabled===true),
  onGameSpace:fn=>{ipcRenderer.on('game-space',(_,down)=>fn(down))},
  windowMode:fn=>{
   ipcRenderer.on('window-mode',(_,full)=>fn(full))
   ipcRenderer.send('read-window-mode')
  }
 })
}
