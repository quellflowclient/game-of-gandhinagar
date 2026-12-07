import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request as httpRequest} from 'node:http';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import WebSocket from 'ws';
import {createVoiceCipher,uuidBytes} from '../src/systems/voice-relay-crypto.js';
import {encodeVoice,decodeVoice,FRAME_SAMPLES} from '../src/systems/voice-relay-codec.js';
import {createAccess} from '../relay/access.mjs';
import {createVoiceRelay} from '../relay/server.mjs';
import {createRenderAudio,validRelayURL} from '../src/systems/voice-relay-audio.js';
const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003'];
const callId='10000000-0000-4000-8000-000000000001',scope='call:'+callId;
const flush=async()=>{for(let i=0;i<15;i++)await new Promise(r=>setImmediate(r));};
async function until(fn,label){for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('Timed out: '+label);}
const samples=Float32Array.from({length:FRAME_SAMPLES},(_,i)=>.5*Math.sin(i*Math.PI*2*440/16000));
const packed=encodeVoice(samples),decoded=decodeVoice(packed);
assert.equal(packed.length,324);
const rms=Math.sqrt(decoded.reduce((sum,x,i)=>sum+(x-samples[i])**2,0)/samples.length);
assert.ok(rms<.045,'ADPCM fidelity '+rms);
assert.throws(()=>decodeVoice(new Uint8Array(10)));
const bad=packed.slice();bad[2]=255;assert.throws(()=>decodeVoice(bad));
const a=await createVoiceCipher(ids[0],scope,webcrypto),b=await createVoiceCipher(ids[1],scope,webcrypto);
await a.addPeer(ids[1],b.publicKey);await b.addPeer(ids[0],a.publicKey);
const packet=await a.encrypt(ids[1],samples);
assert.equal(packet.length,372);
const routed=packet.slice();routed.set(uuidBytes(ids[0]));
assert.ok((await b.decrypt(routed)).samples.some(x=>x!==0));
assert.equal(await b.decrypt(routed),null,'replay rejected');
const tampered=routed.slice();tampered[40]^=1;await assert.rejects(()=>b.decrypt(tampered));
const wrongScope=await createVoiceCipher(ids[1],'table:table-masi-circle-0',webcrypto);
await wrongScope.addPeer(ids[0],a.publicKey);await assert.rejects(()=>wrongScope.decrypt(routed));
const later=await a.encrypt(ids[1],samples);later.set(uuidBytes(ids[0]));
assert.ok(await b.decrypt(later),'next independent frame still works after a damaged frame');
console.log('Codec/encryption: fidelity, bounded frames, replay, tampering and room separation passed.');

let fetchCount=0,record={id:callId,caller:ids[0],callee:ids[1],status:'accepted',updated_at:new Date().toISOString()};
let seat={id:'masi-seat-4',owner:ids[0],mode:'sit',expires:new Date(Date.now()+30000).toISOString(),moved:false};
const auth=createAccess({},async url=>{
  fetchCount++;
  if(url.includes('/auth/'))return {ok:true,json:async()=>({id:ids[0],email_confirmed_at:new Date().toISOString()})};
  return {ok:true,json:async()=>[url.includes('voice_calls')?record:seat]};
});
assert.equal((await auth({token:'test',kind:'call',id:callId})).userId,ids[0]);
record={...record,caller:ids[2]};await assert.rejects(()=>auth({token:'test',kind:'call',id:callId}));
record={...record,caller:ids[0],status:'ended'};await assert.rejects(()=>auth({token:'test',kind:'call',id:callId}));
record={...record,status:'accepted',updated_at:new Date(Date.now()-70000).toISOString()};await assert.rejects(()=>auth({token:'test',kind:'call',id:callId}));
assert.equal((await auth({token:'test',kind:'table',id:'table-masi-circle-1'})).scope,'table:table-masi-circle-1');
await assert.rejects(()=>auth({token:'test',kind:'table',id:'table-masi-circle-2'}));
seat={...seat,expires:new Date(Date.now()-1).toISOString()};await assert.rejects(()=>auth({token:'test',kind:'table',id:'table-masi-circle-1'}));
seat={...seat,expires:new Date(Date.now()+30000).toISOString(),moved:true};await assert.rejects(()=>auth({token:'test',kind:'table',id:'table-masi-circle-1'}));
const before=fetchCount;await assert.rejects(()=>auth({token:'test',kind:'call',id:'x&caller=eq.anybody'}));assert.equal(fetchCount,before);
const unverified=createAccess({},async()=>({ok:true,json:async()=>({id:ids[0]})}));
await assert.rejects(()=>unverified({token:'test',kind:'call',id:callId}));
console.log('Authorization: verified account, accepted call, participants, table circle and live sitting lease passed.');

const origin='https://game.example',relay=createVoiceRelay({env:{VOICE_ALLOWED_ORIGINS:origin,VOICE_MAX_CLIENTS:'80'},authorize:async m=>{
  const i=Number(m.token);if(!Number.isInteger(i)||!ids[i]||m.kind!=='call')throw Error('Denied');
  return {userId:ids[i],scope:m.id===callId?scope:'call:other',allowed:m.id===callId?ids.slice(0,2):[ids[2]]};
}});
await new Promise(r=>relay.server.listen(0,'127.0.0.1',r));
const url='ws://127.0.0.1:'+relay.server.address().port+'/voice';
function client(){return new WebSocket(url,{origin});}
async function connect(i,id=callId){
  const ws=client(),messages=[];ws.on('message',(data,binary)=>messages.push(binary?new Uint8Array(data):JSON.parse(data.toString())));
  await once(ws,'open');ws.send(JSON.stringify({type:'auth',token:String(i),kind:'call',id}));
  await until(()=>messages.some(m=>m.type==='ready'),'relay auth');return {ws,messages};
}
const clients=[];
try{
  const denied=client();await once(denied,'open');const deniedClose=once(denied,'close');denied.send(new Uint8Array(372));await deniedClose;
  const wrongOrigin=new WebSocket(url,{origin:'https://other.example'});await once(wrongOrigin,'error');
  for(let i=0;i<14;i++)await new Promise((resolve,reject)=>{
    const req=httpRequest(url.replace('ws:','http:'),{headers:{Origin:origin,Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':'invalid'}},res=>{res.resume();res.on('end',resolve);});
    req.on('error',reject);req.end();
  });await flush();
  const ca=await connect(0),cb=await connect(1),outsider=await connect(2,'other');clients.push(ca,cb,outsider);
  ca.ws.send(packet);await until(()=>cb.messages.some(m=>m instanceof Uint8Array),'encrypted routing');
  const received=cb.messages.find(m=>m instanceof Uint8Array);assert.deepEqual(received.subarray(0,16),uuidBytes(ids[0]));
  assert.equal(outsider.messages.filter(m=>m instanceof Uint8Array).length,0);
  const invalid=packet.slice();invalid.set(uuidBytes(ids[2]));ca.ws.send(invalid);await flush();
  assert.equal(outsider.messages.filter(m=>m instanceof Uint8Array).length,0,'cross-call delivery blocked');
  // Many players behind one campus Wi-Fi must not consume the pending-auth IP cap.
  for(let i=0;i<14;i++){const temp=await connect(2,'other');temp.ws.close();await once(temp.ws,'close');}
  const flooded=await connect(2,'other');const floodClosed=once(flooded.ws,'close');
  for(let i=0;i<200;i++)flooded.ws.send(new Uint8Array(372));await floodClosed;
  console.log('Relay: origin checks, pre-auth rejection, encrypted routing, room isolation, shared Wi-Fi and flood limits passed.');

  class Port{constructor(){this.sent=[];}postMessage(m){this.sent.push(m);}}
  const nodes=[],contexts=[];
  globalThis.AudioWorkletNode=class{constructor(){this.port=new Port();nodes.push(this);}connect(){}disconnect(){this.disconnected=true;}};
  class Context{
    constructor(){this.state='running';this.audioWorklet={addModule:async()=>{}};contexts.push(this);}
    resume(){this.state='running';return Promise.resolve();}close(){this.state='closed';return Promise.resolve();}
    createMediaStreamSource(){return {connect(){},disconnect(){}};}
  }
  class Socket extends WebSocket{constructor(address){super(address,{origin});}}
  let first,second;
  try{
    first=await createRenderAudio({backend:{accessToken:async()=> '0'},userId:ids[0],kind:'call',id:callId,stream:{},url,Socket,Context});
    second=await createRenderAudio({backend:{accessToken:async()=> '1'},userId:ids[1],kind:'call',id:callId,stream:{},url,Socket,Context});
    await first.addPeer(ids[1],second.publicKey);await second.addPeer(ids[0],first.publicKey);
    await until(()=>first.connected&&second.connected,'browser audio connections');
    const output=nodes[1].port;
    nodes[0].port.onmessage({data:{type:'capture',samples}});
    await until(()=>output.sent.some(m=>m.type==='audio'),'encrypted audio delivered and decoded');
    assert.ok(output.sent.find(m=>m.type==='audio').samples.some(n=>n!==0));
    const n=output.sent.length;first.mute(true);nodes[0].port.onmessage({data:{type:'capture',samples}});await flush();assert.equal(output.sent.length,n,'mute stops sending');
    assert.ok(validRelayURL('wss://relay.example/voice'));assert.ok(!validRelayURL('ws://relay.example/voice'));
    assert.ok(!validRelayURL('wss://relay.example/voice?token=secret'));
  }finally{await first?.close();await second?.close();}
  assert.ok(nodes.every(n=>n.disconnected));assert.ok(contexts.every(c=>c.state==='closed'));
  // A blocked mobile autoplay promise must not prevent the Enable audio UI.
  class BlockedContext extends Context{resume(){this.state='suspended';return new Promise(()=>{});}}
  const blocked=await createRenderAudio({backend:{accessToken:async()=> '0'},userId:ids[0],kind:'call',id:callId,stream:{},url,Socket,Context:BlockedContext});
  await blocked.close();
  console.log('Browser audio: end-to-end encrypted delivery, decode, mute, autoplay recovery and cleanup passed.');
}finally{
  for(const c of clients)c.ws.close();await relay.stop();
}

let Processor;
class WorkletBase{constructor(){this.port=new PortForWorklet();}}
class PortForWorklet{constructor(){this.sent=[];}postMessage(m){this.sent.push(m);}}
const workletContext={AudioWorkletProcessor:WorkletBase,sampleRate:48000,Float32Array,Map,Math,registerProcessor(name,type){Processor=type;}};
vm.runInNewContext(await readFile(new URL('../src/systems/voice-relay-worklet.js',import.meta.url),'utf8'),workletContext);
const processor=new Processor(),out=new Float32Array(128);
for(let n=0;n<60;n++)processor.process([[new Float32Array(128).fill(.2)]],[[out]]);
assert.equal(processor.port.sent.length,4,'48 kHz input produces exact 16 kHz 40ms frames');
assert.ok(out.every(n=>n===0),'local microphone is never played back');
processor.port.onmessage({data:{type:'audio',id:ids[0],samples:new Float32Array(640).fill(.2)}});
processor.port.onmessage({data:{type:'audio',id:ids[0],samples:new Float32Array(640).fill(.2)}});
processor.process([[new Float32Array(128)]],[[out]]);assert.ok(out.some(n=>n>.1));
for(let n=0;n<100;n++)processor.port.onmessage({data:{type:'audio',id:ids[0],samples:new Float32Array(640)}});
assert.ok(processor.peers.get(ids[0]).length<=4800,'stale audio buffer remains bounded');
processor.port.onmessage({data:{type:'drop',id:ids[0]}});processor.process([[new Float32Array(128)]],[[out]]);assert.ok(out.every(n=>n===0));
const count=processor.port.sent.length;processor.port.onmessage({data:{type:'mute',muted:true}});
for(let n=0;n<30;n++)processor.process([[new Float32Array(128)]],[[out]]);
assert.equal(processor.port.sent.length,count);
console.log('Audio worklet: resampling, no self-monitoring, playback, bounded jitter buffer, drop and mute passed.');

// Lifecycle checks exercise the selected Render controllers without real accounts or microphones.
class Element{
  constructor(tag='div'){this.tag=tag;this.children=[];this.listeners={};this.attrs={};this.classList={toggle(){}};}
  append(...c){this.children.push(...c);}replaceChildren(...c){this.children=c;}setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,fn){this.listeners[k]=fn;}remove(){}
}
globalThis.Node=Element;const body=new Element();
globalThis.document={body,createElement:t=>new Element(t),createTextNode:t=>Object.assign(new Element('text'),{text:t}),getElementById:()=>new Element()};
const musicHolds=new Set();globalThis.window={addEventListener(){},gogMusic:{hold(owner,on){if(on)musicHolds.add(owner);else musicHolds.delete(owner);}}};
const {createRenderVoice,createRenderVoiceRoom}=await import('../src/systems/voice-render.js');
let micCount=0,stopped=0,closed=0,callHandler,signalHandler,pendingMic,offered=[],audioSessions=[];
const media={async getUserMedia(){micCount++;if(pendingMic)return pendingMic;const track={enabled:true,stop(){stopped++;}};return {getTracks:()=>[track],getAudioTracks:()=>[track]};}};
const Audio=async options=>{
  const session={publicKey:{test:'key'},peers:new Set(),async addPeer(id){this.peers.add(id);options.onState({ready:true,peers:[...this.peers]});},
    removePeer(id){this.peers.delete(id);},mute(){},setOutputMuted(value){this.outputMuted=value;},resume:async()=>{},close:async()=>{closed++;}};
  audioSessions.push(session);return session;
};
let current={id:callId,caller:ids[0],callee:ids[1],status:'ringing',created_at:new Date().toISOString()};
const backend={onCall(fn){callHandler=fn;},onVoiceSignal(fn){signalHandler=fn;},startCall:async()=>({...current}),setCall:async(id,status)=>(current={...current,status}),
  getCall:async()=>({...current}),voiceSignals:async()=>[],sendVoiceSignal:async(id,p)=>offered.push(p),incomingCall:async()=>null};
const soundListeners=[];const sound={state:{on:true},onChange(fn){soundListeners.push(fn);}};
const app={backend,session:{userId:ids[0]},requireSignIn:()=>true,sound};
const voice=createRenderVoice(app,{media,Audio});
assert.equal(micCount,0);await voice.start({id:ids[1]});assert.equal(micCount,1);
await callHandler(current={...current,status:'accepted'});await flush();
assert.equal(offered[0].transport,'render-v1');
await signalHandler({id:1,call_id:callId,sender:ids[1],payload:{type:'answer',transport:'render-v1',publicKey:{test:'other'}}});await flush();
assert.equal(audioSessions[0].peers.size,1);assert.equal(musicHolds.size,1,'Call pauses music');sound.state.on=false;for(const fn of soundListeners)fn();assert.equal(audioSessions[0].outputMuted,true,'Master sound mutes received voice');await voice.end();assert.equal(musicHolds.size,0,'Hangup releases the music hold');assert.equal(stopped,1);assert.equal(closed,1);
current={...current,caller:ids[1],callee:ids[0],status:'ringing'};await callHandler(current);await flush();
assert.equal(micCount,1,'incoming ring does not open microphone');await voice.end('declined');assert.equal(micCount,1);
let resolveMic;pendingMic=new Promise(r=>{resolveMic=r;});const starting=voice.start({id:ids[1]});await flush();await voice.end();
const lateTrack={stop(){stopped++;}};resolveMic({getTracks:()=>[lateTrack]});await starting;pendingMic=null;
assert.equal(stopped,2,'cancelled pending microphone is stopped');
app.requireSignIn=()=>false;const beforeMic=micCount;await voice.start({id:ids[1]});assert.equal(micCount,beforeMic);

const hub=new Map();
function roomBackend(){return {voiceRoom(room,who,{onPeers,onSignal}){
  if(!hub.has(room))hub.set(room,new Map());const members=hub.get(room);members.set(who.userId,{onPeers,onSignal});
  const sync=()=>{for(const m of members.values())m.onPeers([...members.keys()]);};queueMicrotask(sync);
  return {send(p){queueMicrotask(()=>members.get(p.to)?.onSignal(p));},leave(){members.delete(who.userId);sync();}};
}};}
const rooms=ids.map(id=>createRenderVoiceRoom({backend:roomBackend(),session:{userId:id},requireSignIn:()=>true},{media,Audio,mount:false}));
for(const room of rooms){assert.ok(await room.join('table-masi-circle-1'));await flush();}
assert.equal(musicHolds.size,3,'Each table client owns an independent music hold');
for(const room of rooms){assert.equal(room.members.length,3);assert.equal(room.peers.size,2);}
rooms[0].toggleMute();assert.ok(rooms[0].muted);await rooms[2].leave(true);await flush();assert.equal(rooms[0].peers.size,1);
for(const room of rooms.slice(0,2))await room.leave(true);assert.equal(musicHolds.size,0,'Every table music hold is cleaned up');
console.log('Render controllers: call key exchange, consent, cancellation, visitor rejection, table join/mute/leave and cleanup passed.');
process.exit(0);
