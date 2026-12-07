import {movementPose,MOVEMENT_INTERVAL} from '../systems/movement-protocol.js';
import {isMobileDevice} from '../world/device-tier.js';
export function movementRelayURL(){
 const explicit=String(import.meta.env?.VITE_MULTIPLAYER_URL||'').trim();
 if(explicit)return explicit;
 try{const u=new URL(String(import.meta.env?.VITE_VOICE_RELAY_URL||''));u.pathname='/movement';u.search='';u.hash='';return u.href;}catch{return '';}
}
export function createMovementClient({url=movementRelayURL(),token,onPacket=()=>{},onStatus=()=>{},Socket=globalThis.WebSocket,now=Date.now,limit=isMobileDevice()?16:40}={}){
 let socket=null,pose=null,owner=null,closed=false,ready=false,retry=null,timer=null,attempt=0,lastSent=0,lastValue='',pendingAuth=false;
 const blocked=new Set();
 function status(value){ready=value;onStatus(value);}
 async function auth(ws){
  if(pendingAuth)return;pendingAuth=true;
  try{const jwt=await token();if(ws!==socket||closed||ws.readyState!==1)return;
   if(!jwt)throw Error('Signed out');ws.send(JSON.stringify({type:'auth',token:jwt,kind:'movement',pose,limit}));
  }catch{if(ws===socket)ws.close();}finally{pendingAuth=false;}
 }
 function connect(){
  if(closed||!url||!pose||!owner)return;
  try{const u=new URL(url);if(!(u.protocol==='wss:'||u.protocol==='ws:'&&['localhost','127.0.0.1'].includes(u.hostname)))return;
   const ws=new Socket(url);socket=ws;
   const timeout=setTimeout(()=>{if(ws===socket&&!ready)ws.close();},70000);ws._movementTimeout=timeout;
   ws.onopen=()=>void auth(ws);
   ws.onmessage=({data})=>{
    if(closed||socket!==ws||typeof data!=='string'||data.length>100000)return;
    let m;try{m=JSON.parse(data);}catch{return;}
    if(!m||typeof m!=='object'||Array.isArray(m))return;
    if(m.type==='ready'&&m.userId===owner){clearTimeout(timeout);attempt=0;lastValue='';status(true);}
    else if(m.type==='reauth')void auth(ws);
    else if(m.type==='positions'&&ready&&Array.isArray(m.players)&&m.players.length<=48){
     const players=m.players.filter(p=>p.userId!==owner&&!blocked.has(p.userId)&&typeof p.name==='string'&&p.name.length<=120&&movementPose(p));
     onPacket(players);
    }
   };
   ws.onerror=()=>{};
   ws.onclose=()=>{
    clearTimeout(timeout);if(closed||socket!==ws)return;status(false);
    retry=setTimeout(()=>{retry=null;connect();},Math.min(15000,1000*2**Math.min(attempt++,4)));
   };
  }catch{status(false);retry=setTimeout(connect,5000);}
 }
 function send(){
  if(closed||!ready||!pose||socket?.readyState!==1||socket.bufferedAmount>8000)return;
  const current=JSON.stringify(pose),at=now();if(at-lastSent<MOVEMENT_INTERVAL||current===lastValue&&at-lastSent<1000)return;
  lastSent=at;lastValue=current;socket.send(JSON.stringify({type:'move',pose}));
 }
 return {
  get live(){return ready;},
  start(userId,initial){
   if(closed||owner)return;const clean=movementPose(initial);if(!clean)return;
   owner=userId;pose=clean;connect();timer=setInterval(send,MOVEMENT_INTERVAL);
  },
  update(next){const clean=movementPose(next);if(!clean)return;const changed=pose&&clean.place!==pose.place;pose=clean;if(changed&&socket?.readyState===1)void auth(socket);send();},
  exclude(id){blocked.add(id);},
  close(){
   closed=true;clearInterval(timer);clearTimeout(retry);status(false);
   if(socket){clearTimeout(socket._movementTimeout);socket.onopen=socket.onclose=socket.onmessage=null;socket.onerror=()=>{};socket.close();socket=null;}
  }
 };
}
