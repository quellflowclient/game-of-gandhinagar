import assert from 'node:assert/strict';
import * as THREE from 'three';
import {registerHooks} from 'node:module';
registerHooks({load(url,context,nextLoad){return url.endsWith('.css')?{format:'module',source:'',shortCircuit:true}:nextLoad(url,context);}});
const {createPeople}=await import('../src/world/people.js');
let writes=0,time=0;
class Element{
 constructor(){this.style={};this.classList={toggle(){}};this.children=[];}
 addEventListener(){}appendChild(el){this.children.push(el);}remove(){}
 setAttribute(){}set innerHTML(value){this.html=value;writes++;}
}
globalThis.document={createElement:()=>new Element()};
globalThis.window={innerWidth:1280,innerHeight:800};
const avatars=[];
function avatarFactory(){
 const avatar={root:new THREE.Group(),updates:[],waves:0,labelHeight:2.35,activity:null,
  update(dt,speed){this.updates.push({dt,speed});},setActivity(activity){this.activity=activity;},
  setCycling(){},setMotorcycle(){},setShadow(){},wave(){this.waves++;},setEmote(){},dispose(){this.disposed=true;}};
 avatars.push(avatar);return avatar;
}
function build(lowEnd=false){return createPeople({scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),labelsEl:new Element(),avatarFactory,now:()=>time,lowEnd});}
const member=(x,sequence,extra={})=>({id:'remote',userId:'remote',name:'QA Player',look:'casual',skin:0xc58c63,x,y:.26,z:0,heading:0,place:'ldrp',vehicle:'walk',speed:1.8,wave:0,sequence,_livePose:true,...extra});
const people=build();people.syncMembers([member(0,1)],'self');
const avatar=avatars[0],baselineWrites=writes;
for(let n=1;n<=30;n++){
 time=n*1000/60;if(n%6===0)people.syncMembers([member(time/1000*1.8,n)],'self');
 people.update(1/60,{x:0,z:0});
}
const person=people.get('remote');assert(person.x>.5&&person.x<.95,'Avatar position follows the delayed smooth timeline');
assert(avatar.updates.every(p=>p.speed>1),'Walking clip remains active between packets');
assert.equal(writes,baselineWrites,'Position packets do not rewrite name-tag HTML');
time=600;people.syncMembers([member(1.08,36,{y:1.1,activity:'jump',wave:1})],'self');
time=710;people.update(.1,{x:0,z:0});assert.equal(avatar.activity,'jump');assert(Math.abs(person.y-1.1)<1e-6);
assert.equal(avatar.waves,1);
people.syncMembers([member(1.08,36,{y:1.1,activity:'jump',wave:1})],'self');assert.equal(avatar.waves,1,'Duplicate snapshot never replays a wave');
time=800;people.syncMembers([member(100,48)],'self');people.update(.016,{x:100,z:0});assert.equal(person.x,100,'Metro/teleport never sweeps an avatar through walls');
people.syncMembers([],'self');assert(!people.get('remote'));assert(avatar.disposed,'Leaving removes avatar resources');

time=0;const phone=build(true);phone.syncMembers([member(0,1,{speed:0})],'self');const idle=avatars.at(-1);
for(let n=1;n<=60;n++){time=n*1000/60;phone.update(1/60,{x:0,z:0});}
assert(idle.updates.length>=9&&idle.updates.length<=11,'Stationary mobile NPCs use 10 animation updates instead of 60');
assert(idle.updates.reduce((sum,p)=>sum+p.dt,0)>.9,'LOD preserves elapsed animation time');
console.log('Rendered people passed: smooth remote positions, walking/jump/wave state, stable DOM tags, teleport/leave cleanup and 10 Hz mobile idle animation.');
