import {buildPort} from './port.js'
import {buildAlpine} from './alpine.js'
import {buildNeon} from './neon.js'
import {buildCanyon} from './canyon.js'
import {buildRidge,buildWorks,buildArray} from './frontier.js'
import {maps} from './map-info.js'
const builders=[buildPort,buildAlpine,buildNeon,buildCanyon,buildRidge,buildWorks,buildArray]
export function buildMap(scene,low=false,id=0){
 if(!Number.isInteger(id)||!builders[id])throw Error('Unknown arena')
 const edge=id>=4?{x:3,z:3}:[undefined,{x:1.6,z:4.7},{x:9,z:8},{x:2.5,z:2.5}][id]
 return Object.assign(builders[id](scene,low),{id,name:maps[id].name,edge})
}
