import assert from 'node:assert/strict';
import {once} from 'node:events';
import WebSocket from 'ws';
import {movementPose} from '../src/systems/movement-protocol.js';
import {createRemoteMotion} from '../src/world/remote-motion.js';
import {createPhoneFramePacer} from '../src/world/phone-frame-pacer.js';
import {subtractRoadSurfaces} from '../src/world/road-surfaces.js';
import {createVoiceRelay} from '../relay/server.mjs';
import {createMovementAccess} from '../relay/movement-access.mjs';
import {createMovementClient} from '../src/backend/movement-client.js';
const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003'];
const pose=(x=0,extra={})=>({x,y:.26,z:0,heading:0,vehicle:'walk',place:'ldrp',speed:1.8,activity:null,wave:0,pitch:0,...extra});
const until=async(fn,label)=>{for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('Timed out: '+label);};
assert.equal(movementPose(pose(Infinity)),null);
assert.equal(movementPose(pose(0,{place:'arbitrary'})),null);
assert.equal(movementPose(pose(0,{vehicle:'plane'})),null);
assert.equal(movementPose(pose(0,{y:500})),null);
assert.equal(movementPose({...pose(),userId:ids[1]}).userId,undefined,'A client cannot select another identity');
assert.equal(movementPose(pose(0,{speed:1e9})).speed,65);
assert.equal(movementPose(pose(0,{activity:'jump',vehicle:'scooter'})).activity,'jump');

for(const fps of [10,15,30,60]){
 const motion=createRemoteMotion(),dt=1000/fps;let next=0,previous=null,walking=0;
 for(let t=0;t<6000;t+=dt){
  while(next<=t){motion.push(pose(next/1000*1.8),next);next+=125;}
  const p=motion.sample(t);assert(p);
  if(previous&&t>400){assert(p.x>=previous.x-1e-8,'Remote walk never moves backwards');
   assert(p.x-previous.x<1.8/fps*2+.05,'No packet-sized position jumps');}
  if(t>500&&p.speed>.1)walking++;
  previous=p;
 }
 assert.ok(walking>fps*4.5,'Walk animation stays active between network frames');
 assert(!motion.push(pose(100),0),'Late packets cannot rewind motion');
 motion.push(pose(100),7000);assert.equal(motion.sample(7100).x,100,'Teleports reset interpolation');
}
const turn=createRemoteMotion();turn.push(pose(0,{heading:Math.PI-.02}),0);turn.push(pose(1,{heading:-Math.PI+.02}),125);
assert(Math.abs(Math.abs(turn.sample(202.5).heading)-Math.PI)<.03,'Facing crosses angle wrap along the short arc');
const stopping=createRemoteMotion();stopping.push(pose(0),0);stopping.push(pose(.225),125);
assert.equal(stopping.sample(1000).speed,0,'Missing updates cannot keep a walk animation running forever');
assert(stopping.sample(1000).x<=.225+.18*1.8+1e-8,'Prediction remains bounded');
assert(stopping.sample(1000).x>=stopping.sample(400).x,'A lost packet never snaps back when prediction stops');
console.log('Remote motion passed: continuous walking at 10–60 FPS, packet gaps, stale samples, heading wrap and teleport reset.');

const pacing=createPhoneFramePacer();assert.equal(pacing.fps,30);
for(let i=0;i<96;i++)pacing.sample(5,1000/30);assert.equal(pacing.fps,60,'Measured headroom enables 60 Hz');
for(let i=0;i<32;i++)pacing.sample(14,28);assert.equal(pacing.fps,30,'Overloaded phones recover a stable 30 Hz target');
for(let i=0;i<160;i++)pacing.sample(4,33);assert.equal(pacing.fps,30,'Cooldown prevents rapid cadence oscillation');
const slow=createPhoneFramePacer();for(let i=0;i<320;i++)slow.sample(30,80);assert.equal(slow.fps,30);
console.log('Phone pacing passed: sustained-headroom promotion, overload fallback and cooldown.');

const ringArea=ring=>Math.abs(ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+p[0]*q[1]-q[0]*p[1];},0))/2;
const area=polys=>polys.reduce((n,p)=>n+ringArea(p[0])-p.slice(1).reduce((a,h)=>a+ringArea(h),0),0);
const ramp=[[[[0,-7],[6,-7],[6,9],[0,9],[0,-7]]]];
const road={kind:'tertiary',width:10,pts:[[-50,0],[50,0]]},cut=subtractRoadSurfaces(ramp,[road]);
assert.equal(area(cut),36,'Ramp concrete is removed from the entire asphalt footprint');
assert.equal(area(subtractRoadSurfaces(cut,[road])),36,'Cutting is idempotent');
assert.equal(area(subtractRoadSurfaces(ramp,[{...road,bridge:true}])),96,'Elevated roads do not erase ground paving');
const loop={kind:'secondary',width:4,pts:[[0,0],[20,0],[20,20],[0,20],[0,0]]};
const island=[[[[7,7],[13,7],[13,13],[7,13],[7,7]]]];
assert.equal(area(subtractRoadSurfaces(island,[loop])),36,'A roundabout island remains available for paving');
console.log('Road patch passed: no coplanar ramp/asphalt area, bridge separation and preserved islands.');

let verified=true,visible=true,denyRoster=false,legacy=false,queries=[];
const authorize=createMovementAccess({},async(url,init)=>{
 queries.push(url);
 let data,status=200;
 if(url.endsWith('/auth/v1/user'))data={id:ids[0],email_confirmed_at:verified?'2026-01-01':null};
 else if(url.includes('/public_profiles?'))data=visible?[{id:ids[0],name:'QA A',resident_no:1001,look:'casual'}]:[];
 else if(url.endsWith('/online_players_near')){
  if(legacy){status=404;data={code:'PGRST202',message:'Could not find the function'};}
  else if(denyRoster){status=403;data={code:'42501',message:'Permission denied'};}
  else data={players:[{userId:ids[0],name:'QA A'},{userId:ids[1],name:'QA B'}]};
 }else if(url.endsWith('/online_players'))data=[{userId:ids[0],name:'QA A'}];
 else throw Error('Unexpected request '+url);
 return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
});
const auth=()=>authorize({token:'test',kind:'movement',pose:pose()});
assert.equal((await auth()).userId,ids[0]);
verified=false;await assert.rejects(auth);verified=true;
visible=false;await assert.rejects(auth);visible=true;
denyRoster=true;await assert.rejects(auth,'Permission errors cannot fall back to a less restrictive query');denyRoster=false;
legacy=true;assert.equal((await auth()).allowed.size,1,'Existing database works without a SQL migration');
console.log('Movement authorization passed: verified identity, visible profile, recipient roster and strict permission failures.');

const origin='https://game.example';
const profiles=ids.map((id,i)=>({userId:id,residentNo:1001+i,name:'QA '+i,look:'casual',skin:0xc58c63}));
let authDelay=0;
const app=createVoiceRelay({env:{VOICE_ALLOWED_ORIGINS:origin},movementAuthorize:async m=>{
 const i=Number(m.token);if(![0,1,2].includes(i))throw Error('Denied');
 const result={userId:ids[i],profile:profiles[i],allowed:new Map(profiles.slice(0,2).map(p=>[p.userId,p])),pose:movementPose(m.pose)};
 if(authDelay)await new Promise(resolve=>setTimeout(resolve,authDelay));return result;
}});
await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
const endpoint='ws://127.0.0.1:'+app.server.address().port+'/movement';
class Socket extends WebSocket{constructor(url){super(url,{origin});}}
const received=[[],[]],status=[false,false];
const clients=[0,1].map(i=>createMovementClient({url:endpoint,Socket,token:async()=>String(i),limit:16,
 onStatus:value=>{status[i]=value;},onPacket:players=>received[i].push({at:Date.now(),players})}));
let intruder;
try{
 for(const invalid of ['null','[]','42','"move"']){
  const probe=new Socket(endpoint);await once(probe,'open');probe.send(invalid);
  const [code]=await once(probe,'close');assert.equal(code,1008,'Malformed JSON values close safely without crashing the relay');
 }
 clients[0].start(ids[0],pose(0));clients[1].start(ids[1],pose(2));
 await until(()=>status.every(Boolean),'two authenticated clients');
 await until(()=>received.every(list=>list.some(p=>p.players.length===1)),'both players visible');
 const started=Date.now();clients[0].update(pose(3.4,{activity:'jump',wave:1,y:.9}));
 await until(()=>received[1].some(p=>p.players.some(v=>v.x===3.4&&v.activity==='jump'&&v.wave===1&&v.y===.9)),'jump and wave update');
 const latency=received[1].find(p=>p.players.some(v=>v.x===3.4)).at-started;
 assert(latency<1000,'Realtime updates do not wait for database polling');
 clients[0].update(pose(4,{vehicle:'scooter',speed:8,pitch:.08}));
 await until(()=>received[1].some(p=>p.players.some(v=>v.vehicle==='scooter'&&v.pitch===.08)),'vehicle pose update');
 // Reauth must not rewind moves which arrive while Supabase checks are pending.
 const socket=app.movement.players.get(ids[0]);authDelay=250;socket.requestedAuth=true;socket.send(JSON.stringify({type:'reauth'}));
 await until(()=>socket.authBusy,'reauth started');clients[0].update(pose(5));
 await until(()=>socket.pose.x===5,'move during reauth');await until(()=>!socket.authBusy,'reauth finished');
 assert.equal(socket.pose.x,5,'A slow auth refresh preserves the newest movement');authDelay=0;
 socket.terminate();await until(()=>!status[0],'network disconnect');
 clients[0].update(pose(6));await until(()=>status[0]&&app.movement.players.get(ids[0])!==socket,'automatic reconnect');
 await until(()=>received[1].at(-1)?.players.some(p=>p.x===6),'latest pose after reconnect');
 // A signed-in player cannot publish a packet as another user, or bypass a block.
 intruder=new Socket(endpoint);await once(intruder,'open');
 intruder.send(JSON.stringify({type:'auth',token:'2',kind:'movement',pose:pose(0),userId:ids[0]}));
 await until(()=>app.movement.players.size===3,'third connection');
 intruder.send(JSON.stringify({type:'move',userId:ids[0],pose:pose(999)}));
 await new Promise(resolve=>setTimeout(resolve,200));
 assert(!received[1].some(p=>p.players.some(v=>v.userId===ids[2]||v.x===999)),'Unapproved identities cannot leak into another roster');
 clients[0].update(pose(1000));
 await until(()=>received[1].at(-1)?.players.length===0,'out-of-range removal');
 clients[1].exclude(ids[0]);clients[0].update(pose(0));
 await new Promise(resolve=>setTimeout(resolve,250));
 assert.equal(received[1].at(-1).players.length,0,'Client block is immediate');
 console.log('Realtime movement passed: two sessions, '+latency+' ms local update, jump/wave, scooter pose, identity spoof rejection, recipient privacy and range removal.');
}finally{for(const client of clients)client.close();intruder?.close();await app.stop();}
assert.equal(app.movement.sockets.size,0,'Leaving/sign-out closes every movement socket');
assert.equal(app.movement.players.size,0);
console.log('Movement cleanup passed. These local synthetic checks are not a real-device latency/FPS certification.');
