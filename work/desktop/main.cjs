'use strict'
const {app,BrowserWindow,dialog,ipcMain,Menu,protocol,screen,session,shell}=require('electron')
const {spawn}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
const {createInterface}=require('node:readline')
const home='blockline://game/'
const terms='https://www.cloudflare.com/website-terms/'
const title='BLOCKLINE'
let game,child,stopping=false
app.setName('Blockline')
app.setAppUserModelId('com.blockline.game')
protocol.registerSchemesAsPrivileged([{scheme:'blockline',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}])
const prefs=path.join(app.getPath('userData'),'window.json')
function restore(){
 let last={}
 try{last=JSON.parse(fs.readFileSync(prefs,'utf8'))||{}}catch{}
 const {width:w,height:h}=screen.getPrimaryDisplay().workAreaSize
 const clamp=(n,lo,hi,init)=>Math.min(hi,Math.max(lo,Number.isSafeInteger(n)?n:init))
 return {
  width:clamp(last.width,800,w,Math.min(1600,Math.round(w*.86))),
  height:clamp(last.height,480,h,Math.min(900,Math.round(h*.86))),
  maximized:last.maximized===true,fullscreen:last.fullscreen===true
 }
}
function remember(){
 if(!game||game.isDestroyed())return
 const {width,height}=game.getNormalBounds()
 try{fs.writeFileSync(prefs,JSON.stringify({width,height,fullscreen:game.isFullScreen(),maximized:game.isMaximized()}))}catch{}
}
function stop(){
 stopping=true
 if(child&&child.exitCode===null&&!child.stdin.destroyed)child.stdin.end()
}
function fatal(message){
 if(stopping)return
 stop()
 dialog.showErrorBox(title,message)
 app.exit(1)
}
function startServer(){
 const folder=path.join(process.resourcesPath,'server')
 const program=path.join(folder,process.platform==='win32'?'Blockline-Server.exe':'Blockline-Server')
 return new Promise((resolve,reject)=>{
  const server=spawn(program,['-desktop'],{cwd:folder,windowsHide:true,stdio:['pipe','pipe','ignore']})
  child=server
  const lines=createInterface({input:server.stdout})
  let ready=false
  const fail=()=>reject(new Error('The local game server could not start. Reinstall Blockline or extract the complete ZIP into a new folder.'))
  const timer=setTimeout(fail,18000)
  lines.on('line',line=>{
   const match=/^BLOCKLINE_READY (\d{4,5})$/.exec(line)
   if(!match||+match[1]<1024||+match[1]>65535)return
   clearTimeout(timer)
   ready=true
   resolve(Number(match[1]))
  })
  server.stdin.on('error',()=>{})
  server.once('error',()=>{clearTimeout(timer);fail()})
  server.once('exit',()=>{
   clearTimeout(timer)
   if(!ready)fail()
   else if(!stopping)fatal('The local game server stopped unexpectedly. Reopen Blockline to reconnect.')
  })
 })
}
function gameProtocol(port){
 const html=fs.readFileSync(path.join(__dirname,'game.html'),'utf8').replace(/\r\n?/g,'\n')
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1]
 const sha=createHash('sha256').update(script).digest('base64')
 const policy=[
  "default-src 'none'", "script-src 'sha256-"+sha+"'", "style-src 'unsafe-inline'",
  'img-src data: blob:', 'font-src data:', "base-uri 'none'", "form-action 'none'",
  "frame-ancestors 'none'", "connect-src 'self' ws://127.0.0.1:"+port+" wss://0.peerjs.com"
 ].join('; ')
 protocol.handle('blockline',async req=>{
  if(req.method!=='GET')return new Response(null,{status:405})
  if(req.url===home)return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':policy,'Cache-Control':'no-store'}})
  if(req.url===home+'api/rooms'){
   try{
    const res=await fetch('http://127.0.0.1:'+port+'/api/rooms',{signal:AbortSignal.timeout(3800),redirect:'error'})
    if(res.ok)return new Response(await res.text(),{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
   }catch{}
   return new Response(null,{status:503})
  }
  return new Response(null,{status:404})
 })
}
function bindGameSpace(win,owned){
 const wc=win.webContents
 const input=require(path.join(process.resourcesPath,'alt-space.node'))
 let listening=false
 const stopListening=()=>{
  if(listening)input.capture()
  listening=false
 }
 win.hookWindowMessage(input.message,word=>{
  if(listening&&win.isFocused()&&!wc.isDestroyed()&&wc.getURL()===home)
   wc.send('game-space',word.readUInt32LE(0)===1)
 })
 ipcMain.on('game-controls',(event,playing)=>{
  if(!owned(event))return
  if(playing!==true||!win.isFocused()){stopListening();return}
  if(!listening)listening=input.capture(win.getNativeWindowHandle())
 })
 win.on('blur',stopListening)
 win.once('closed',stopListening)
 wc.on('did-start-navigation',stopListening)
 wc.on('render-process-gone',stopListening)
}
function createGame(port){
 const state=restore()
 const win=game=new BrowserWindow({
  title,width:state.width,height:state.height,minWidth:800,minHeight:480,
  autoHideMenuBar:true,show:false,backgroundColor:'#101820',
  icon:path.join(__dirname,process.platform==='win32'?'icon.ico':'icon.png'),
  webPreferences:{
   preload:path.join(__dirname,'preload.cjs'),additionalArguments:['--blockline-port='+port],
   sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,webviewTag:false,
   backgroundThrottling:false,spellcheck:false,devTools:false,disableDialogs:true,
   navigateOnDragDrop:false
  }
 })
 const wc=win.webContents
 const owned=event=>event.sender===wc&&event.senderFrame===wc.mainFrame&&event.senderFrame.url===home
 const sendMode=()=>{if(!wc.isDestroyed())wc.send('window-mode',win.isFullScreen())}
 const toggle=()=>win.setFullScreen(!win.isFullScreen())
 win.setMenu(null)
 if(process.platform==='win32')bindGameSpace(win,owned)
 wc.setWindowOpenHandler(({url})=>{
  if(url===terms&&wc.getURL()===home)shell.openExternal(terms).catch(()=>{})
  return {action:'deny'}
 })
 wc.on('will-navigate',event=>event.preventDefault())
 wc.on('will-attach-webview',event=>event.preventDefault())
 const permit=(web,permission)=>web===wc&&wc.getURL()===home&&['pointerLock','fullscreen','clipboard-sanitized-write'].includes(permission)
 session.defaultSession.setPermissionCheckHandler(permit)
 session.defaultSession.setPermissionRequestHandler((web,permission,done)=>done(permit(web,permission)))
 session.defaultSession.on('will-download',event=>event.preventDefault())
 ipcMain.on('quit-game',event=>{if(owned(event))win.close()})
 ipcMain.on('toggle-fullscreen',event=>{if(owned(event))toggle()})
 ipcMain.on('read-window-mode',event=>{if(owned(event))sendMode()})
 win.on('enter-full-screen',sendMode)
 win.on('leave-full-screen',sendMode)
 win.on('close',remember)
 wc.on('will-prevent-unload',event=>{
  const answer=dialog.showMessageBoxSync(win,{title,type:'question',buttons:['Keep playing','Quit game'],defaultId:0,cancelId:0,
   message:'Quit Blockline?',detail:'You’ll leave the match. If you’re hosting, the lobby will close for everyone.'})
  if(answer===1)event.preventDefault()
 })
 wc.on('render-process-gone',(_,details)=>{
  if(details.reason!=='clean-exit'&&!stopping)fatal('The game stopped unexpectedly. Reopen Blockline and check your graphics driver.')
 })
 win.once('closed',()=>{stop();game=null;app.quit()})
 win.once('ready-to-show',()=>{
  if(state.maximized)win.maximize()
  if(state.fullscreen)win.setFullScreen(true)
  win.show()
 })
 return win.loadURL(home)
}
if(!app.requestSingleInstanceLock())app.quit()
else {
 app.on('second-instance',()=>{
  if(!game)return
  if(game.isMinimized())game.restore()
  game.show();game.focus()
 })
 app.on('will-quit',stop)
 app.whenReady().then(async()=>{
  Menu.setApplicationMenu(null)
  const port=await startServer()
  gameProtocol(port)
  await createGame(port)
 }).catch(error=>fatal(error.message))
}
