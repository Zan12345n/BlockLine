import * as THREE from 'three'
import {VAULT, BOUNCE} from './sim.js'

// Bake each rigid part into a single small mesh. Edges are flat-cut to give
// the block shapes a highlight even when seen from a distance.
const signs = [-1, 1]
function part(ox = 0, oy = 0, oz = 0) {
  const pos = [], norm = [], rgb = [], indices = []
  const p = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3()
  const zAxis = new THREE.Vector3(0, 0, -1), rot = new THREE.Quaternion()
  const top = new THREE.Color(), bottom = new THREE.Color()
  function box(x, y, z, w, h, d, color, cut = 0, rotation = null, shade = null) {
    const radius = Math.min(cut, w * .49, h * .49, d * .49)
    const extent = [w/2, h/2, d/2]
    top.set(color)
    bottom.set(shade ?? color)
    if (rotation) {
      if (rotation.isQuaternion) rot.copy(rotation)
      else rot.setFromEuler(new THREE.Euler(...rotation))
    }

    // One point on a corner, sitting on the chosen axis' outer plane.
    const corners = [1, 1, 1]
    let start = 0
    function face(nx, ny, nz) {
      n.set(nx, ny, nz).normalize()
      if (rotation) n.applyQuaternion(rot)
      start = pos.length / 3
    }
    function vertex(axis) {
      p.set(corners[0] * (extent[0] - (axis === 0 ? 0 : radius)),
            corners[1] * (extent[1] - (axis === 1 ? 0 : radius)),
            corners[2] * (extent[2] - (axis === 2 ? 0 : radius)))
      const c = p.y > 0 ? top : bottom
      if (rotation) p.applyQuaternion(rot)
      pos.push(x + p.x - ox, y + p.y - oy, z + p.z - oz)
      norm.push(n.x, n.y, n.z)
      rgb.push(c.r, c.g, c.b)
    }
    function quad() {
      indices.push(start, start+1, start+2, start, start+2, start+3)
    }
    for (let a = 0; a < 3; a++) {
      const b = (a+1)%3, c = (a+2)%3
      for (const i of signs) {
        corners[a] = i
        corners[b] = corners[c] = 0
        face(...corners)
        corners[b] = -1; corners[c] = -i; vertex(a)
        corners[b] = 1; vertex(a)
        corners[c] = i; vertex(a)
        corners[b] = -1; vertex(a)
        quad()
        if (!radius) continue
        for (const j of signs) {
          corners[b] = j; corners[c] = 0
          face(...corners)
          corners[c] = -i*j; vertex(a); vertex(b)
          corners[c] = i*j; vertex(b); vertex(a)
          quad()
        }
      }
    }
    if (radius) for (const i of signs) for (const j of signs) for (const k of signs) {
      corners[0] = i; corners[1] = j; corners[2] = k
      face(i, j, k)
      vertex(0); vertex(1); vertex(2)
      if (i*j*k > 0) indices.push(start, start+1, start+2)
      else indices.push(start, start+2, start+1)
    }
  }
  function link(from, to, w, h, color, cut, overlap = 0) {
    v.set(to[0]-from[0], to[1]-from[1], to[2]-from[2])
    const length = v.length() + overlap
    rot.setFromUnitVectors(zAxis, v.normalize())
    box((from[0]+to[0])/2, (from[1]+to[1])/2, (from[2]+to[2])/2,
        w, h, length, color, cut, rot)
  }
  function finish() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    g.setIndex(indices)
    return g
  }
  return {box, link, finish}
}

const graphite = 0x202939, rubber = 0x0f1724, carbon = 0x151d29, slate = 0x41536a
const steel = 0x65798d, white = 0xe7f5fa, glint = new THREE.Color(2.9,3.8,4), navy = 0x28384e, fabric = 0x33465d
const colors = [
  {team:0x00b8ff, trim:0x0777c0, bright:0x38ecff, shade:0x004979, lamp:new THREE.Color(.15, 2.3, 3.8)},
  {team:0xff4c13, trim:0xc62512, bright:0xff9941, shade:0x9d1805, lamp:new THREE.Color(4, .58, .08)}
]
const HIP = .755, NECK = 1.49, AIM = 1.31
const tip = [-.15, 1.32-AIM, -1.11]
function makeHead({team, trim, bright, shade, lamp}, style) {
  const {box, finish} = part(0, NECK, 0)
  box(0,1.696,0, .49,.4,.45, rubber,.054)
  // Wide smoked visor, painted reflection, and a rubber rim.
  box(0,1.802,-.166, .55,.243,.218, carbon,.044)
  box(0,1.796,-.193, .51,.212,.205, shade,.038)
  box(0,1.797,-.219, .492,.181,.172, lamp,.033,null,shade)
  box(0,1.804,-.305, .422,.012,.005, bright)
  box(.128,1.804,-.309, .035,.1,.005, glint,0,[0,0,-.52])
  box(.076,1.804,-.309, .013,.1,.005, white,0,[0,0,-.52])
  box(-.142,1.837,-.31, .121,.014,.005, glint)
  box(-.142,1.837,-.31, .018,.068,.005, glint)
  // Lower mask and vent slats.
  box(0,1.598,-.208, .327,.167,.134, graphite,.033)
  box(0,1.598,-.263, .195,.132,.052, carbon,.014)
  for (const y of [1.57,1.601,1.632]) box(0,y,-.29, .131,.013,.01, slate)
  // Cap, brow guard, ear units.
  box(0,1.963,.025, .586,.274,.543, graphite,.058)
  box(0,1.931,.011, .604,.085,.565, team,.022)
  box(0,1.897,-.20, .608,.052,.25, rubber,.012)
  box(0,1.951,-.268, .164,.124,.066, carbon,.016)
  box(0,1.955,-.305, .121,.044,.018, steel,.004)
  box(0,1.955,-.317, .079,.02,.012, lamp)
  for (const s of signs) {
    box(s*.277,1.792,.01, .068,.274,.167, rubber,.02)
    box(s*.31,1.762,.012, .073,.192,.172, slate,.028)
    box(s*.345,1.762,.012, .036,.15,.13, carbon,.014)
    box(s*.364,1.764,.012, .008,.096,.073, team)
    box(s*.37,1.765,.012, .006,.024,.044, lamp)
    box(s*.219,1.997,.035, .064,.113,.436, slate,.018)
    box(s*.177,1.711,.225, .063,.19,.04, graphite,.01)
    box(s*.176,1.703,.248, .065,.032,.011, trim)
  }
  if (style !== 2) {
    box(-.311,1.691,-.132, .031,.033,.179, steel)
    box(-.259,1.686,-.236, .136,.038,.034, slate)
    box(-.182,1.679,-.244, .061,.057,.063, rubber,.006)
  }
  if (style === 0 || style === 2 || style === 4) {
    for (const s of signs) {
      const x = s * (style === 0 ? .045 : .108)
      box(x,2.095,.019, .042,.018,.411, style === 4 ? white : team)
      box(x,2.015,.297, .042,.085,.011, style === 4 ? white : team)
    }
  }
  if (style === 1 || style === 3) {
    box(.315,1.959,.126, .048,.177,.056, rubber,.006)
    box(.315,2.045,.126, .044,.037,.046, lamp)
    box(-.135,2.02,-.25, .079,.05,.024, white)
  }
  return finish()
}

function makeTorso({team, trim, lamp}, style) {
  const {box, finish} = part(0, HIP, 0)
  box(0,1.103,.004, .633,.762,.393, navy,.026)
  box(0,1.466,0, .4,.115,.349, rubber,.021)
  box(0,1.412,.012, .629,.114,.43, trim,.022)
  box(0,1.164,.012, .603,.483,.477, carbon,.025)
  box(0,.847,0, .654,.119,.44, rubber,.019)
  box(0,.851,-.226, .157,.097,.034, steel,.01)
  box(0,.851,-.249, .103,.065,.016, graphite)
  for (const s of signs) {
    box(s*.215,1.254,.012, .102,.504,.494, slate,.01)
    box(s*.213,1.376,-.245, .104,.073,.035, team,.008)
    box(s*.289,.856,.021, .143,.148,.217, graphite,.013)
  }
  box(0,1.222,-.248, .5,.328,.082, graphite,.017)
  box(0,1.302,-.294, .32,.107,.041, trim,.009)
  box(0,1.304,-.319, .211,.033,.016, lamp)
  for (const x of [-.192, 0, .192]) {
    box(x,1.054,-.259, .168,.226,.139, fabric,.012)
    box(x,1.118,-.322, .17,.099,.042, slate,.008)
    box(x,1.078,-.344, .036,.059,.013, rubber)
  }
  // Compact power pack with team markings legible from behind.
  box(0,1.166,.269, .493,.491,.206, graphite,.029)
  box(0,1.208,.366, .393,.321,.071, trim,.018)
  box(0,1.234,.387, .356,.222,.071, team,.014)
  for (const s of signs) {
    box(s*.075,1.235,.429, .174,.046,.017, white,0,[0,0,-s*.44])
    box(s*.238,1.144,.306, .081,.339,.156, slate,.016)
    box(s*.238,1.231,.315, .082,.072,.16, team,.008)
  }
  for (const y of [1.002,1.044]) box(0,y,.379, .297,.017,.024, steel)
  if (style === 3 || style === 4) {
    box(-.236,1.462,.298, .033,.481,.045, rubber)
    box(-.236,1.685,.298, .036,.039,.046, lamp)
  }
  return finish()
}

function makeLeg({team}, s) {
  const {box, finish} = part(0, HIP, 0)
  box(0,.502,.006, .294,.567,.312, navy,.018)
  box(0,.562,.002, .301,.071,.332, rubber,.009)
  box(.147*s,.597,.007, .071,.189,.242, fabric,.014)
  box(.176*s,.632,.007, .024,.052,.249, slate)
  box(0,.389,-.144, .249,.211,.106, rubber,.019)
  box(0,.394,-.19, .207,.161,.059, slate,.02)
  box(0,.41,-.22, .128,.035,.014, team)
  box(0,.173,0, .302,.228,.329, graphite,.017)
  box(0,.134,-.047, .303,.146,.436, carbon,.022)
  box(0,.049,-.047, .31,.098,.455, rubber,.015)
  box(0,.173,-.181, .299,.084,.173, graphite,.017)
  box(0,.241,.001, .309,.044,.341, rubber)
  return finish()
}

// A rendering pose only. Cooking does not change the equipped weapon slot.
const GRENADE_POSE=8
function makeArms({team, trim, lamp, bright}, slot=0) {
  const {box, link, finish} = part(0, AIM, 0)
  for (const s of signs) {
    const shoulder = [s*.437,1.32,-.02]
    const elbow = s < 0 ? [-.441,1.003,-.179] : [.425,1.075,-.289]
    const hand = slot===GRENADE_POSE ? (s<0 ? [-.31,1.18,-.56] : [.476,1.32,-.416])
      : slot===7 ? (s<0 ? [-.44,1.063,-.515] : [.284,1.192,-.612])
      : slot>=4 ? [s*.084,1.17,-.56+s*.035]
      : s < 0 ? [-.15,1.126,-.449] : [-.042,1.174,-.734]
    link(shoulder, elbow, .24,.243, navy,.022,.09)
    box(.438*s,1.324,-.047, .264,.258,.348, trim,.029,[-.27,0,0])
    box(.443*s,1.363,-.048, .279,.21,.367, team,.032,[-.27,0,0])
    for (const stripe of [-.072,0,.072]) {
      box(.584*s,1.361+stripe*.272,-.048+stripe, .016,.115,.041, white,0,[.28,0,0])
    }
    box(...elbow, .233,.223,.238, graphite,.026)
    link(elbow, hand, .219,.208, fabric,.016)
    const mid = f => elbow.map((x,i) => x + (hand[i]-x)*f)
    link(mid(.32), mid(.49), .23,.219, team,.008)
    link(mid(.49), mid(.77), .233,.221, carbon,.012)
    box(...hand, .201,.19,.177, rubber,.021)
    for (const y of [-.05,0,.05]) box(hand[0]+s*.054, hand[1]+y, hand[2]-.033, .105,.041,.134, graphite,.009)
  }

  if(slot===GRENADE_POSE){
    pulseBlocks(box,.47,1.52,-.432)
    box(.532,1.405,-.528,.096,.116,.108,rubber,.018)
    return finish()
  }
  if(slot===7){
    // Broad, luminous stepped edge so the shape reads from across the map.
    box(.284,1.192,-.612,.098,.37,.09,carbon,.02)
    box(.284,1.368,-.612,.082,.062,.27,team,.012)
    const tilt=[.39,0,0]
    box(.284,1.481,-.767,.052,.14,.351,white,.009,tilt)
    box(.284,1.534,-.744,.054,.039,.334,slate,.004,tilt)
    box(.284,1.469,-.829,.056,.044,.447,lamp,.006,tilt)
    box(.284,1.539,-.953,.05,.083,.162,white,.007,tilt)
    box(.284,1.559,-1.035,.047,.045,.086,glint,.004,tilt)
    return finish()
  }
  if(slot>=4){
    const heavy=slot===5, auto=slot===6, length=heavy?.476:auto?.38:.32
    box(0,1.15,-.566,.139,auto?.47:.29,.156,graphite,.019)
    box(0,1.32,-.451-length/2,.154,heavy?.193:.144,length,heavy?steel:carbon,.016)
    box(0,1.32,-.451-length,.123,.101,.027,lamp,.01)
    for(const s of signs){
      box(.079*s,1.346,-.59,.023,.049,.218,heavy?0xffb33b:team,.005)
      box(.079*s,1.291,-.613,.024,.021,.162,lamp)
    }
    if(auto)box(0,.935,-.566,.149,.062,.165,team,.006)
    return finish()
  }

  // Twin light fins and an enclosed, illuminated energy core.
  const X = -.15
  box(X,1.295,-.464, .187,.202,.521, rubber,.019)
  box(X,1.31,-.596, .212,.212,.422, slate,.021)
  if(slot===3){
    box(X,1.325,-.882,.318,.24,.446,graphite,.032)
    for(const s of signs){
      box(X+.083*s,1.325,-1.082,.139,.166,.126,carbon,.018)
      box(X+.083*s,1.325,-1.144,.093,.092,.03,lamp,.01)
      box(X+.16*s,1.325,-.857,.057,.127,.276,team,.014)
      for(let j=0;j<3;j++)box(X+.188*s,1.325,-.93+j*.063,.011,.078,.032,bright,0,[.28,0,0])
    }
    return finish()
  }
  box(X,1.322,-.771, .186,.135,.493, graphite,.015)
  box(X,1.319,-.982, .118,.118,.254, carbon,.011)
  box(X,1.319,-1.107, .087,.087,.028, lamp,.008)
  box(X,1.414,-.573, .148,.088,.23, graphite,.011)
  box(X,1.417,-.693, .096,.037,.036, bright,.007)
  for (const s of signs) {
    box(X+s*.105,1.32,-.568, .032,.14,.275, graphite,.009)
    box(X+s*.122,1.346,-.567, .016,.039,.198, lamp)
    box(X+s*.103,1.32,-.844, .067,.186,.281, team,.016)
    box(X+s*.097,1.32,-1.005, .044,.147,.165, graphite,.008)
    box(X+s*.123,1.32,-1.022, .011,.032,.108, lamp)
    for (const z of [-.898,-.841,-.784]) {
      box(X+s*.137,1.324,z, .013,.104,.024, rubber,0,[.28,0,0])
    }
  }
  return finish()
}

// Use the same silhouette in a player's hand and in flight.
function pulseBlocks(box,x,y,z){
  box(x,y,z,.273,.286,.273,carbon,.058)
  box(x,y,z,.283,.046,.283,0xffed92,.016)
  for(const s of signs){
    box(x,y+s*.073,z,.294,.068,.294,0xff5d19,.031)
    box(x,y+s*.144,z,.15,.025,.15,glint,.012)
  }
}
export function pulseGeometry(){
  const {box,finish}=part()
  pulseBlocks(box,0,0,0)
  return finish()
}

function makeBurst({lamp, bright}) {
  const {box, finish} = part()
  box(0,0,-.15, .16,.16,.46, lamp,.044)
  box(0,0,-.264, .096,.096,.386, white,.024)
  for (let i=0; i<3; i++)
    box(0,0,-.082, .049,.5,.075, bright,.013,[0,0,i*Math.PI/3])
  return finish()
}

const kits = []
const fxMaterial = new THREE.MeshBasicMaterial({vertexColors:true})
export function makeOperative(team, variant = 0) {
  const color = colors[team]
  const kit = kits[team] ??= {
    heads:[], torsos:[], legs:signs.map(s => makeLeg(color,s)), arms:[makeArms(color)], fx:makeBurst(color)
  }
  const root = new THREE.Group()
  const material = new THREE.MeshLambertMaterial({vertexColors:true})
  function mesh(parent, geometry, x, y, z, mat = material) {
    const m = new THREE.Mesh(geometry, mat)
    m.position.set(x,y,z)
    m.receiveShadow = mat === material
    parent.add(m)
    return m
  }
  const legs = signs.map((s,i) => mesh(root,kit.legs[i],s*.164,HIP,0))
  const torso = mesh(root,kit.torsos[variant] ??= makeTorso(color,variant),0,HIP,0)
  const head = mesh(torso,kit.heads[variant] ??= makeHead(color,variant),0,NECK-HIP,0)
  const arms = mesh(torso,kit.arms[0],0,AIM-HIP,0)
  const fx = mesh(arms,kit.fx,...tip,fxMaterial)
  fx.visible = false
  const lead = variant%2
  let slot=0, cut=0
  let clock = variant*1.771, step = variant*2.235, move = 0, kick = 0, flash = 0, hurt = 0, air = 0
  function update(dt, speed = 0, aimPitch = 0, actor) {
    const next=actor?.human&&actor.cooking?GRENADE_POSE:
      actor?.human&&actor.kitSlot>=3&&actor.kitSlot<=7?actor.kitSlot:0
    if(next!==slot){
      slot=next
      arms.geometry=kit.arms[slot]??=makeArms(color,slot)
      if(slot>=4)fx.position.set(0,.01,slot===5?-.95:slot===6?-.85:-.79)
      else fx.position.set(...tip)
      if(slot!==7)cut=0
    }
    clock += dt
    step += dt*speed*3.18/Math.max(.75,move)
    move += (Math.min(speed/4.5, 1)-move)*(1-Math.exp(-dt*12))
    flash -= dt
    kick *= Math.exp(-dt*20)
    hurt *= Math.exp(-dt*12)
    // Keep the walk cycle running underneath the airborne pose so a landing
    // can blend back into the next stride, even between network snapshots.
    let vault = 0, wall = 0, side = 0, back = 0
    if (actor && !actor.grounded) {
      const reach = THREE.MathUtils.clamp(1 + actor.vy*.075, .28, 1)
      air += (reach-air)*(1-Math.exp(-dt*32))
      if (actor.motion === 1) vault = Math.sin(Math.PI*actor.motionLeft/VAULT)
      if (actor.bounced) {
        wall = .22 + (actor.motion === 2 ? .78*Math.sin(Math.PI*actor.motionLeft/BOUNCE) : 0)
        // Launch direction in torso space. Keep the trailing boot extended
        // toward the wall while the upper body banks into the new path.
        const c = Math.cos(actor.yaw), s = Math.sin(actor.yaw)
        side = wall*THREE.MathUtils.clamp((actor.vx*c-actor.vz*s)*.1,-1,1)
        back = wall*THREE.MathUtils.clamp((actor.vx*s+actor.vz*c)*.1,-1,1)
      }
    } else if (air) {
      air = air<.005 || actor?.protect>0 ? 0 : air*Math.exp(-dt*30)
    }
    const swing = Math.sin(step)*move*(1-air)
    const bob = .033*Math.abs(swing)
    const idle = Math.sin(clock*2.7)*.006*(1-move)
    const lean = -.086*move+.092*hurt-.255*vault+.195*back
    const bank = .033*swing-.26*side
    const twist = (lead ? 1 : -1)*.19*vault
    const pitch = THREE.MathUtils.clamp(aimPitch,-.54,.56)
    // Both feet tuck forward over low cover. A wall kick instead opens
    // the stride sideways, with a different lead foot on alternate models.
    const forward = .46*air+.71*vault+.24*wall+.47*back
    const trailing = -.48*air+1.14*vault-.17*wall+.47*back
    const spread = .09*air+.15*vault+.14*wall
    legs[0].rotation.set(.594*swing+(lead ? trailing : forward),0,-spread-.68*Math.max(0,side))
    legs[1].rotation.set(-.594*swing+(lead ? forward : trailing),0,spread+.68*Math.max(0,-side))
    const lift = Math.cos(step)*move*.064*(1-air)
    legs[0].position.y = HIP+bob+Math.max(0,lift)
    legs[1].position.y = HIP+bob+Math.max(0,-lift)
    torso.position.y = HIP+bob+idle
    torso.rotation.set(lean, .083*swing+twist, bank+.07*hurt)
    head.rotation.set(pitch*.8-lean*.74+.12*hurt,-.075*swing-twist,-bank)
    arms.rotation.set(pitch-lean+.091*kick+.018*swing, -.063*swing-twist, .03*swing+.11*side)
    arms.position.y = AIM-HIP + idle + bob*.33
    arms.position.z = kick*.068
    if(slot===7){
      cut=Math.max(0,cut-dt)
      const wind=THREE.MathUtils.smoothstep(cut,.23,.34)*(1-THREE.MathUtils.smoothstep(cut,.34,.41))
      const swing=THREE.MathUtils.smoothstep(cut,0,.19)*(1-THREE.MathUtils.smoothstep(cut,.19,.32))
      arms.rotation.x+=.32*wind-.38*swing
      arms.rotation.y+=-.44*wind+.89*swing
      torso.rotation.y+=.21*swing-.16*wind
      arms.position.z-=.16*swing
    }
    fx.visible = flash > 0 && slot!==7 && slot!==GRENADE_POSE
    if (fx.visible) {
      fx.scale.setScalar(.52+flash*9)
      fx.rotation.z += .45
    }
    const intensity = hurt*hurt
    material.emissive.setRGB(intensity*.95, intensity*.23, intensity*.09)
  }
  function fire() {
    kick = 1
    flash = .07
    fx.visible = true
  }
  function hit() {
    hurt = 1
    material.emissive.setRGB(.95,.23,.09)
  }
  function slash(){cut=.41;flash=0}
  return {root, update, fire, hit, slash}
}
