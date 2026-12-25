import {audio} from './audio.js'
import assert from 'node:assert/strict'
const buffers=[]
class Node{
  constructor(){this.gain={value:0,setTargetAtTime(){}};this.playbackRate={value:1};this.pan={value:0}}
  start(){} stop(){} connect(o){return o} disconnect(){}
}
class FakeAudio{
  currentTime=.2; state='running';destination=new Node()
  createBuffer(channel,n,sr){
    const data=new Float32Array(n)
    buffers.push(data)
    return {getChannelData(){return data}}
  }
  createGain(){return new Node()}
  createStereoPanner(){return new Node()}
  createWaveShaper(){return new Node()}
  createBufferSource(){return new Node()}
}
globalThis.AudioContext=FakeAudio
audio.start()
for(let i=0;i<7;i++)audio.fire(i)
audio.slash();audio.botSlash(1,.4);audio.blast(8,.8);audio.toss()
assert.equal(buffers.length,10)
audio.prime();audio.fuseTick()
assert.equal(buffers.length,12)
assert(buffers[10].length>buffers[11].length,'pin pull should outlast a fuse tick')
for(let i=0;i<buffers.length;i++){
 const data=buffers[i]
 assert(data.length>100)
 assert(data.every(Number.isFinite))
 const peak=data.reduce((p,x)=>Math.max(p,Math.abs(x)),0)
 const rms=Math.sqrt(data.reduce((s,x)=>s+x*x,0)/data.length)
 assert(peak<1.6&&rms>.015&&rms<.31)
 console.log(i,'duration', (data.length/44100).toFixed(3),'peak',peak.toFixed(3),'rms',rms.toFixed(3))
}
