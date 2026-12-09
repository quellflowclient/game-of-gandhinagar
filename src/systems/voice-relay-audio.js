import {createVoiceCipher} from './voice-relay-crypto.js';
export const renderVoiceURL=()=>String(import.meta.env?.VITE_VOICE_RELAY_URL||'').trim();
export function validRelayURL(raw){
  try{const u=new URL(raw);return u.pathname==='/voice'&&!u.username&&!u.password&&!u.search&&!u.hash&&
    (u.protocol==='wss:'||(u.protocol==='ws:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)));
  }catch{return false;}
}
export function renderHealthURL(raw){
 try{const u=new URL(raw);u.protocol=u.protocol==='wss:'?'https:':'http:';u.pathname='/health';u.search='';u.hash='';return u.href;}catch{return '';}
}
// A free Render service can be asleep when the first call starts. A normal
// HTTPS health request wakes it before the WebSocket handshake, avoiding a
// confusing "call accepted but never connected" timeout on phones.
export async function wakeRelay(raw,fetcher=globalThis.fetch){
 const health=renderHealthURL(raw);if(!health||typeof fetcher!=='function')return false;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
 try{const response=await fetcher(health,{cache:'no-store',signal:controller.signal});return !!response?.ok;}
 catch{return false;}finally{clearTimeout(timer);}
}
// A microphone stream is supplied only after the user starts/accepts/joins.
export async function createRenderAudio({backend,userId,kind,id,stream,onState=()=>{},url=renderVoiceURL(),
  Socket=globalThis.WebSocket,Context=globalThis.AudioContext||globalThis.webkitAudioContext}){
  if(!validRelayURL(url))throw Error('Voice relay URL is missing or invalid.');
  if(!Context||!Socket||!globalThis.AudioWorkletNode)throw Error('Is browser mein voice supported nahi hai. Browser update karo.');
  await wakeRelay(url);
  const scope=kind+':'+id.toLowerCase(),cipher=await createVoiceCipher(userId,scope);
  let closed=false,socket=null,retry=null,attempt=0,ready=false,muted=false,roster=[],context=null,node=null,source=null,receive=Promise.resolve(),connectionEpoch=0,socketTimer=null,receiving=0;
  const active=()=>roster.filter(peer=>peer!==userId&&cipher.peers.has(peer));
  function report(){onState({ready,peers:ready?active():[],needsAudio:context?.state==='suspended'});}
  function retryLater(){
    if(closed||retry)return;retry=setTimeout(()=>{retry=null;connect();},Math.min(10000,1000*2**Math.min(attempt++,4)));
  }
  async function authenticate(ws){
    const token=await backend.accessToken?.();
    if(closed||ws!==socket||ws.readyState!==1)return;
    if(!token)throw Error('Sign in again to use voice.');
    ws.send(JSON.stringify({type:'auth',token,kind,id}));
  }
  function connect(){
    if(closed)return;
    const ticket=++connectionEpoch;ready=false;roster=[];report();
    let ws;try{ws=new Socket(url);socket=ws;ws.binaryType='arraybuffer';}catch{retryLater();return;}
    clearTimeout(socketTimer);
    const openTimeout=socketTimer=setTimeout(()=>{if(ws===socket&&ws.readyState!==1)ws.close();},65000);
    ws.onopen=()=>{clearTimeout(openTimeout);authenticate(ws).catch(()=>ws.close());};
    ws.onmessage=({data})=>{
      if(closed||ws!==socket)return;
      if(typeof data==='string'){
        let m;try{m=JSON.parse(data);}catch{return;}
        if(m.type==='ready'){
          if(m.userId!==userId){ws.close();return;}ready=true;attempt=0;report();
        }else if(m.type==='reauth')authenticate(ws).catch(()=>ws.close());
        else if(m.type==='peers'&&Array.isArray(m.ids)&&m.ids.length<=6){
          roster=m.ids;report();
        }return;
      }
      // Dropping stale receive work bounds latency during main-thread stalls.
      if(!(data instanceof ArrayBuffer)||data.byteLength!==372||receiving>=12)return;
      receiving++;
      receive=receive.then(async()=>{
        try{
          if(closed||ticket!==connectionEpoch)return;
          const result=await cipher.decrypt(data);
          if(result&&!closed&&ticket===connectionEpoch&&roster.includes(result.id))
            node?.port.postMessage({type:'audio',id:result.id,samples:result.samples},[result.samples.buffer]);
        }catch{/* Malformed, stale or unauthenticated audio is ignored. */}
        finally{receiving--;}
      });
    };
    ws.onclose=()=>{clearTimeout(openTimeout);if(closed||socket!==ws)return;ready=false;roster=[];report();retryLater();};
    ws.onerror=()=>{/* onclose owns reconnect scheduling. */};
  }
  const session={publicKey:cipher.publicKey,
    async addPeer(peer,key){if(closed)return;await cipher.addPeer(peer,key);if(!closed)report();},
    removePeer(peer){cipher.removePeer(peer);node?.port.postMessage({type:'drop',id:peer});report();},
    mute(value){muted=!!value;node?.port.postMessage({type:'mute',muted});},
    setOutputMuted(value){node?.port.postMessage({type:'output-mute',muted:!!value});},
    async resume(){if(closed)return;await context?.resume();report();},
    get connected(){return ready&&active().length>0;},
    async close(){
      if(closed)return;closed=true;connectionEpoch++;clearTimeout(retry);clearTimeout(socketTimer);
      const ws=socket;socket=null;if(ws){ws.onclose=ws.onmessage=ws.onopen=null;ws.onerror=()=>{};ws.close();}
      if(node){node.port.onmessage=null;node.disconnect();}source?.disconnect();cipher.peers.clear();roster=[];
      if(context)context.onstatechange=null;
      try{await context?.close();}catch{}
    }
  };
  try{
    context=new Context({latencyHint:'interactive'});
    // Resume while the start/accept/join gesture is still in flight.
    void context.resume().then(report).catch(report);
    let moduleTimer;
    try{await Promise.race([
      context.audioWorklet.addModule(new URL('./voice-relay-worklet.js',import.meta.url)),
      new Promise((_,reject)=>{moduleTimer=setTimeout(()=>reject(Error('Voice audio load nahi hua. Dobara try karo.')),10000);})
    ]);}finally{clearTimeout(moduleTimer);}
    node=new AudioWorkletNode(context,'bro-render-voice',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
    source=context.createMediaStreamSource(stream);source.connect(node);node.connect(context.destination);
    node.port.onmessage=({data})=>{
      if(closed||muted||data.type!=='capture'||!ready||socket?.readyState!==1||socket.bufferedAmount>12000)return;
      const ws=socket,ticket=connectionEpoch;
      for(const peer of active()){
        void cipher.encrypt(peer,data.samples).then(packet=>{
          if(packet&&!closed&&ticket===connectionEpoch&&socket===ws&&ws.readyState===1&&ws.bufferedAmount<12000)ws.send(packet);
        }).catch(()=>{});
      }
    };
    context.onstatechange=()=>{if(!closed)report();};connect();return session;
  }catch(e){await session.close();throw e;}
}
