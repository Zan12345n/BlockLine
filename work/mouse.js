// The event stream can contain one physical report or a whole browser batch.
// Keep ordinary movement untouched, including a fast flick made up of small reports.
export class MouseLook{
 constructor(){this.reset()}
 reset(){
  this.x=this.y=this.prev=this.older=0
  this.last=this.before=-Infinity
 }
 add(event,gain,guard){
  const x=event.movementX,y=event.movementY,t=event.timeStamp
  if(!Number.isFinite(x)||!Number.isFinite(y)||(!x&&!y))return
  const size=Math.max(Math.abs(x),Math.abs(y))
  let dx=x,dy=y
  if(guard&&size>160&&size*gain>.42){
   const parts=event.getCoalescedEvents?.()
   let matched=false
   if(parts?.length>1){
    // A real flick has several sizeable reports. A cursor warp is often one
    // extreme outlier among tiny neighbours. Only use matching relative sums.
    let top=0,second=0,sx=0,sy=0,outlier
    for(const p of parts){
     const n=Math.max(Math.abs(p.movementX),Math.abs(p.movementY))
     sx+=p.movementX;sy+=p.movementY
     if(n>top){second=top;top=n;outlier=p}
     else if(n>second)second=n
    }
    matched=sx===x&&sy===y
    if(matched&&top>160&&top*gain>.42&&top>second*8){
     dx-=outlier.movementX;dy-=outlier.movementY
    }
   }
   if(!matched&&t-this.last<=24&&t-this.before<=48&&size>Math.max(this.prev,this.older)*5&&
            size*gain>Math.max(1,t-this.last)*.029){
    // On browsers without report history, reject only an isolated discontinuity
    // during an established turn. Keep the report in history so a sustained
    // increase in speed is never repeatedly blocked.
    dx=dy=0
   }
  }
  this.before=this.last;this.last=t;this.older=this.prev;this.prev=size
  this.x+=dx*gain;this.y+=dy*gain
 }
 apply(game){
  if(this.x||this.y){
   game.look(this.x,this.y)
   this.x=this.y=0
  }
 }
}

// A rejected raw request also emits pointerlockerror. Don't show the edge-turn
// message for that event while the ordinary pointer-lock retry is in flight.
export function mouseCapture(target,allowed,onFailure){
 let id=0,pending=false,rawSupported=true
 const failed=()=>{if(!pending&&allowed()&&!document.pointerLockElement)onFailure()}
 document.addEventListener('pointerlockerror',failed)
 return {
  cancel(){id++;pending=false},
  async request(raw){
   if(!allowed()||pending||document.pointerLockElement)return
   if(!target.requestPointerLock)return onFailure()
   const request=++id
   pending=true
   try{
    if(raw&&rawSupported){
     try{
      await target.requestPointerLock({unadjustedMovement:true})
      return
     }catch(e){
      if(e.name!=='NotSupportedError'&&e.name!=='TypeError')throw e
      rawSupported=false
      if(request!==id||!allowed()||document.pointerLockElement)return
     }
    }
    await target.requestPointerLock()
   }catch{
    if(request===id&&allowed())onFailure()
   }finally{
    if(request===id)pending=false
   }
  }
 }
}
