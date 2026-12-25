// The sound bank is built once, on demand. A full volley only allocates
// buffer sources and gain nodes, with stereo panners for distant calls.
const SR = 44100
let ctx, output, level = .8, foot = 0
const bank = new Map(), voices = new Set(), last = new Map()
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

function synth(id) {
  const pcm = new Float32Array(SR * (id === 'win' || id === 'lose' ? 2 : 1))
  let end = 0
  // Exponential frequency sweeps with optional fast pitch fall and harmonics.
  function tone(at, duration, from, to, gain, attack = .0008, decay = 5, edge = 0, drop = 0) {
    const start = Math.round(at*SR), n = Math.floor(duration*SR)
    const inc = Math.pow(to/from,1/n), tail = Math.exp(-decay/n)
    let f = from * (Math.PI*2/SR), phase = 0, transient = drop
    for (let i=0; i<n; i++) {
      phase += f * (1 + transient)
      const wave = Math.sin(phase)
      // First three partials, with a rounder tail.
      const harmonics = edge ? .6*Math.sin(2*phase) + .4*Math.sin(3*phase) : 0
      pcm[start+i] += (wave+edge*harmonics)*gain*Math.min(1,i/(attack*SR),(n-i)/350)
      f *= inc
      gain *= tail
      transient *= .9968
      edge *= .9993
    }
    end = Math.max(end, start+n)
  }

  // Swept bandpass noise, normalized to similar loudness across octaves.
  function air(at,duration,from,to,gain,attack=.0006,decay=5) {
    const start = Math.round(at*SR), n = Math.floor(duration*SR)
    let a=0, b=0, g=Math.tan(Math.PI*from/SR)
    const ratio = Math.pow(Math.tan(Math.PI*to/SR)/g, 1/n)
    const tail = Math.exp(-decay/n)/Math.sqrt(ratio)
    gain *= Math.sqrt(.16/g)
    for (let i=0; i<n; i++) {
      const v = (a + g*(Math.random()*2-1-b))/(1+g*(g+1))
      const w = b + g*v
      a = 2*v-a
      b = 2*w-b
      pcm[start+i] += v*gain*Math.min(1,i/(attack*SR),(n-i)/400)
      g *= ratio
      gain *= tail
    }
    end = Math.max(end, start+n)
  }

  function tick(at,pitch,amp) {
    air(at,.031,4900*pitch,1300*pitch,.64*amp)
    tone(at,.028,850*pitch,340*pitch,.21*amp,.0006,5,.9)
    tone(at+.003,.038,2350*pitch,2240*pitch,.065*amp)
  }
  function chime(at,f,amp,d=.3) {
    tone(at,d,f,f,amp,.004,4,.17)
    tone(at,d*.65,f*2.013,f*2.001,amp*.32,.002,5)
    tone(at,d*.27,f*3.84,f*3.84,amp*.11)
  }
  function punch(at,f,amp,d) {
    tone(at,d,f*1.35,f*.72,amp,.001,4,.58,2)
  }

  let space = 0
  switch (id) {
    case 'volt':
      punch(0,86,.74,.18)
      air(0,.085,3500,580,1.05)
      air(.001,.17,630,245,.94)
      tone(0,.089,770,182,.34,.0006,4,.93,.9)
      tone(.004,.061,1040,360,.105,.001,4,.48)
      tick(.046,.71,.29)
      space=.19
      break
    case 'rift':
      punch(0,128,.5,.122)
      air(0,.065,4800,880,.9)
      air(.001,.12,1050,275,.76)
      tone(.001,.047,1360,315,.22,.0007,3,.9,.13)
      tone(.008,.047,465,920,.108,.002,4,.52)
      tick(.033,1.38,.22)
      space=.13
      break
    case 'nova':
      punch(0,63,.95,.43)
      air(0,.09,5800,750,1.42)
      air(.002,.27,1120,165,1.32)
      air(.055,.46,300,155,.55,.028)
      tone(0,.19,1640,115,.39,.0007,5,.68,.85)
      tone(.012,.29,680,72,.25,.001,5,.8,.55)
      tone(.12,.29,390,1240,.08,.046,3,.2)
      tick(.221,.75,.47)
      tick(.296,1,.35)
      space=.25
      break
    case 'boom':
      punch(0,68,.93,.32)
      air(0,.15,3700,320,1.3)
      air(.014,.3,780,150,1.16)
      air(.033,.26,2100,260,.66,.017)
      tone(.006,.17,780,87,.43,.001,4,.72,.84)
      tone(.009,.17,540,97,.23,.002,5,.88)
      tick(.23,.72,.43)
      tick(.31,1.22,.34)
      space=.24
      break
    case 'light':
      punch(0,136,.52,.109)
      air(0,.094,5200,740,.94)
      tone(.001,.08,1820,355,.28,.001,4,.43,.4)
      tick(.024,1.33,.34)
      space=.15
      break
    case 'heavy':
      punch(0,82,.89,.28)
      air(0,.083,4600,550,1.36)
      air(.002,.22,720,135,1.08)
      tone(.004,.143,1280,96,.44,.001,4,.61,.8)
      tick(.068,.84,.42)
      chime(.084,642,.063,.17)
      space=.22
      break
    case 'switch':
      punch(0,160,.41,.09)
      air(0,.055,3900,620,.78)
      tone(0,.058,1240,450,.27,.0007,4,.79,.27)
      tone(.005,.046,490,1380,.15,.001,3,.36)
      space=.12
      break
    case 'slash':
      air(0,.215,440,4400,.54,.07,2.1)
      air(.04,.165,4350,330,.7,.038,3.8)
      tone(.035,.107,1380,295,.095,.026,2.8,.22)
      chime(.081,2160,.064,.172)
      break
    case 'prime':
      // Short scrape, metal pin snapping free and a ringing pull tab.
      tick(0,.77,.71)
      air(.012,.091,1180,5700,.46,.033,2.7)
      tick(.074,1.42,.96)
      chime(.076,2160,.16,.19)
      chime(.09,2930,.083,.15)
      break
    case 'fuseTick':
      tick(0,1.08,.68)
      tone(.001,.092,1560,1540,.26,.001,3.8,.18)
      break
    case 'toss':
      tick(0,1.39,.76)
      chime(.014,950,.114,.133)
      air(.025,.29,230,1510,.51,.092,2.55)
      tone(.078,.131,152,320,.1,.047,3,.6)
      break
    case 'blast':
      punch(0,56,1.04,.64)
      air(0,.109,4800,420,1.1)
      air(.003,.49,1210,80,1.27)
      air(.015,.835,474,86,1.42,.022,4)
      tone(.005,.416,620,60,.36,.003,5,.83,.54)
      for(let i=0;i<6;i++)tick(.072+i*.046+.025*Math.random(),.58+Math.random(),.23-i*.032)
      space=.31
      break
    case 'echo':
      punch(0,121,.41,.154)
      air(0,.114,1680,440,1.03)
      air(.004,.218,460,260,.57)
      tone(.001,.084,790,206,.24,.0008,5,.6)
      space=.29
      break
    case 'hover':
      tone(0,.035,900,1230,.066,.002)
      air(0,.036,2900,1650,.16)
      break
    case 'click':
      tick(0,1.2,.53)
      tone(.003,.084,390,154,.25,.001,5,.22)
      tone(.019,.065,1260,1320,.075)
      break
    case 'deploy':
      air(0,.4,610,3200,.36,.15,3)
      punch(.118,73,.63,.42)
      tick(.12,.85,1)
      chime(.117,330,.18,.38)
      chime(.166,494,.15,.37)
      chime(.215,660,.14,.4)
      space=.16
      break
    case 'eject':
      air(0,.18,1950,480,.46,.033)
      tick(.017,.84,.91)
      tick(.062,1.2,.57)
      tone(.006,.17,390,94,.22,.002,4,.87)
      break
    case 'charge':
      air(0,.4,350,1890,.44,.104,3.8)
      tone(.01,.37,174,920,.144,.078,3,.4)
      tone(.012,.37,179,948,.123,.078,3,.3)
      break
    case 'latch':
      tick(0,.71,1)
      tick(.045,1.35,.76)
      punch(0,109,.42,.149)
      chime(.052,989,.128,.16)
      break
    case 'hit':
    case 'crit': {
      const k = id==='crit' ? 1.38 : 1
      tick(0,k,.88)
      air(.003,.047,6100,3800,.56)
      tone(.003,.091,1340*k,1060*k,.265,.001,5,.39)
      tone(.004,.065,1930*k,1830*k,.19)
      if (k>1) chime(.023,2349,.17,.19)
      break
    }
    case 'kill':
      tick(0,.79,.78)
      punch(.002,98,.38,.175)
      chime(.003,784,.33,.23)
      chime(.068,1175,.31,.34)
      space=.15
      break
    case 'capture':
      chime(0,523,.24)
      chime(.069,659,.21)
      chime(.138,784,.2,.4)
      space=.12
      break
    case 'hurt':
      punch(0,63,.48,.221)
      air(0,.149,1370,160,.94)
      tone(0,.128,308,71,.34,.001,4,1.1)
      break
    case 'down':
      punch(0,85,.64,.44)
      air(.015,.54,1400,94,.63,.065)
      tone(0,.52,392,53,.28,.009,3,.43)
      tone(.1,.49,299,46,.2,.005,3)
      space=.15
      break
    case 'spawn':
      air(0,.39,150,2190,.45,.104,3.6)
      tone(.01,.3,135,388,.21,.067,3.5,.75)
      chime(.107,659,.142)
      chime(.185,988,.15)
      break
    case 'left':
    case 'right':
      punch(0,108,.129,.124)
      air(.002,.079,id==='left'? 480 : 575,250,.285)
      air(.019,.108,2550,830,.173,.013)
      break
    case 'slide':
      // Short contact scrape, then a soft rush that blends into takeoff.
      air(0,.098,1140,460,.27,.005,3.8)
      air(.01,.238,3200,1140,.26,.022,2.4)
      air(.015,.42,750,182,.41,.035,3.05)
      air(.05,.35,440,1870,.135,.09,2.45)
      break
    case 'jump':
      air(0,.26,290,1960,.38,.035)
      air(.016,.14,700,2450,.24,.04)
      break
    case 'vault':
      air(0,.39,310,1750,.49,.055,3.8)
      punch(.09,118,.2,.13)
      air(.083,.16,1920,370,.26,.008)
      air(.235,.25,1130,240,.3,.043)
      break
    case 'bounce':
      punch(0,104,.45,.16)
      air(.004,.085,1910,510,.52,.002)
      air(.035,.32,530,2480,.43,.037)
      tone(.017,.14,115,214,.12,.012,4)
      break
    case 'land':
      punch(0,84,.34,.158)
      air(.001,.15,685,245,.56)
      air(.025,.16,2200,420,.29,.014)
      break
    case 'swap':
      air(0,.24,500,2370,.44,.04)
      tick(.105,.74,.72)
      tick(.146,1.16,.5)
      punch(.108,123,.27,.11)
      break
    case 'win':
    case 'lose': {
      const won = id==='win'
      const melody = won ? [392,494,587,784,988,1175] : [392,330,294,247]
      const root = won ? 98 : 82.4
      punch(0,63,.58,.48)
      air(0,.79,400,won?2900:180,.34,.18,3.6)
      melody.forEach((f,i)=>chime(.045+i*(won?.081:.158),f,.21,.62))
      const chord = [1,2,3,won?5:4.76]
      chord.forEach((r,i)=>{
        tone(.13,1.34,root*r,root*r*.998,.175-i*.023,.17,4,.27)
      })
      space=.22
      break
    }
  }

  // Bake short, irregular room reflections into the sounds. Remove DC and
  // round off peaks before voices are mixed, leaving space for the UI.
  const echoes = [[.039, .83], [.081,-.56], [.124,.33], [.152,-.23]]
  const n = Math.min(end,pcm.length)
  const buffer = ctx.createBuffer(1,n+(space?Math.ceil(SR*.152):0), SR)
  const data = buffer.getChannelData(0)
  let dc=0
  for (let i=0; i<n; i++) {
    dc += (pcm[i]-dc)*.004
    data[i] = .83*Math.tanh(pcm[i]-dc)
  }
  if (space) {
    for(const [delay,gain] of echoes) {
      let filtered=0
      const shift=Math.round(SR*delay)
      for (let i=0; i<n; i++) {
        filtered += (data[i]-filtered)*.39
        data[i+shift] += filtered*space*gain
      }
    }
  }
  return buffer
}

// Fill frequently used patches between frames so first contact doesn't
// have to synthesize several new sounds at once on a busy frame.
function warm() {
  if (!globalThis.requestIdleCallback) return
  const queue=['volt','echo','hit','crit','kill','hurt','rift','nova','right','left','latch','charge','eject','down','swap','capture',
    'slide','jump','boom','light','heavy','switch','slash','prime','fuseTick','toss','blast']
  function next() {
    if (!ctx || ctx.state==='closed') return
    const name=queue.shift()
    if (!bank.has(name)) bank.set(name,synth(name))
    if (queue.length) requestIdleCallback(next)
  }
  requestIdleCallback(next)
}

function start() {
  try {
    if (!ctx || ctx.state==='closed') {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext
      if (!Context) return
      ctx = new Context({latencyHint:'interactive'})
      voices.clear()
      last.clear()
      output = ctx.createGain()
      output.gain.value = level
      const limiter = ctx.createWaveShaper()
      const curve = new Float32Array(4097)
      for (let i=0; i<curve.length; i++) {
        const x=(i/2048-1)*2
        curve[i] = Math.abs(x)<.57 ? x : Math.sign(x)*(.57+.41*Math.tanh((Math.abs(x)-.57)/.41))
      }
      limiter.curve=curve
      const trim = ctx.createGain()
      trim.gain.value = .5
      output.connect(trim).connect(limiter).connect(ctx.destination)
      warm()
    }
    if (ctx.state!=='running') ctx.resume().catch(()=>{})
  } catch { ctx=null; output=null }
}

function stop(group) {
  if (!ctx) return
  const now=ctx.currentTime
  for (const voice of voices) {
    if (group && voice.group!==group) continue
    voice.gain.gain.setTargetAtTime(0, now, .003)
    voice.src.stop(now+.016)
    voices.delete(voice)
  }
  if (!group) last.clear()
}

function play(id, gain=1, rate=1, gap=0, pan=0, delay=0, group='') {
  if (!ctx || ctx.state!=='running' || !level) return
  const now=ctx.currentTime
  if (now-(last.get(id)??-1)<gap) return
  if (voices.size>=(id==='echo'?18:32)) return
  last.set(id,now)
  if (!bank.has(id)) bank.set(id,synth(id))
  const src=ctx.createBufferSource(), bus=ctx.createGain()
  src.buffer=bank.get(id)
  src.playbackRate.value=rate
  bus.gain.value=gain
  src.connect(bus)
  if(pan && ctx.createStereoPanner) {
    const stereo=ctx.createStereoPanner()
    stereo.pan.value=clamp(pan,-1,1)
    bus.connect(stereo).connect(output)
  } else bus.connect(output)
  const voice={src,gain:bus,group}
  voices.add(voice)
  src.onended=()=>{ voices.delete(voice); src.disconnect(); bus.disconnect() }
  src.start(ctx.currentTime+delay)
}

const vary = (depth=.035)=>1+(2*Math.random()-1)*depth
export const audio = {
  start, stop:()=>stop(),
  volume(v) {
    level = Number.isFinite(v) ? clamp(v,0,1) : 0
    if (ctx && output) output.gain.setTargetAtTime(level,ctx.currentTime,.009)
    if (!level) stop()
  },
  hover:()=>play('hover',1,1,.06),
  click:()=>play('click',1,1,.035),
  deploy:()=>play('deploy',1,1,.2),
  fire(index) {
    stop('reload')
    play(['volt','rift','nova','boom','light','heavy','switch'][index]||'volt',1,vary(),.034)
  },
  slash:()=>play('slash',1,vary(.1),.11),
  botSlash(distance,pan) {
    if(Number.isFinite(distance))play('slash',.54/(1+(distance/5)**2),vary(.13),.06,pan)
  },
  prime() { stop('reload'); play('prime') },
  fuseTick:()=>play('fuseTick',1,1,.1),
  toss() { stop('reload'); play('toss',1,vary(.055),.15) },
  blast(distance,pan) {
    const d=Number.isFinite(distance)?clamp(distance,0,85):12
    play('blast',1.22/(1+(d/18)**1.55),vary(.07)*(1-d*.0028),.04,pan)
  },
  botFire(distance,pan) {
    const d=clamp(distance,0,85)
    play('echo',.47/(1+(d/14)**1.45), vary(.15)*(1-d*.0024), .027, pan)
  },
  reload(seconds) {
    stop('reload')
    const t=clamp(seconds||1.4,.48,5)
    play('eject',1,1,0,0,.03*t,'reload')
    play('charge',1,1,0,0,Math.max(t*.32,t*.84-.31),'reload')
    play('latch',1,1,0,0,t*.84,'reload')
  },
  hit:(critical=false)=>play(critical?'crit':'hit',1.18,vary(.021),.032,0,.019),
  kill:(streak=1)=>play('kill',1,2**(clamp(streak-1,0,6)/12),0,0,.046),
  hurt:()=>play('hurt',1,vary(.11),.105),
  down() { stop('reload'); play('down') },
  spawn:()=>play('spawn'),
  slide:()=>play('slide',.92,vary(.06),.29),
  jump:kind=>play(kind===1?'vault':kind===2?'bounce':'jump',1,vary(),.13),
  land:()=>play('land',1,vary(.1),.18),
  step:()=>play(foot++%2?'left':'right',vary(.09),vary(.11),.14),
  swap() { stop('reload'); play('swap',1,vary(),.09) },
  finish(won) { stop(); play(won?'win':'lose') },
  capture:()=>play('capture',1,1,.21)
}
