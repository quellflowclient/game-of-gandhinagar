import {WebSocketServer,WebSocket} from 'ws';
import {movementPose,MOVEMENT_INTERVAL} from '../src/systems/movement-protocol.js';
import {createMovementAccess} from './movement-access.mjs';
export function createMovementHub({env=process.env,authorize=createMovementAccess(env),now=Date.now}={}){
 const origins=new Set((env.VOICE_ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean));
 const sockets=new Set(),players=new Map(),pending=new Map(),maxClients=Math.max(2,Math.min(1000,Number(env.MOVEMENT_MAX_CLIENTS)||200));
 const wss=new WebSocketServer({noServer:true,maxPayload:12000,perMessageDeflate:false});
 let revision=0;
 const send=(ws,m)=>{if(ws.readyState===WebSocket.OPEN&&ws.bufferedAmount<48000)ws.send(JSON.stringify(m));};
 function pendingDone(ws){if(!ws.pending)return;ws.pending=false;const n=(pending.get(ws.ip)||1)-1;if(n)pending.set(ws.ip,n);else pending.delete(ws.ip);}
 function remove(ws){if(!sockets.delete(ws))return;pendingDone(ws);clearTimeout(ws.authTimer);
  if(ws.access&&players.get(ws.access.userId)===ws){players.delete(ws.access.userId);for(const peer of players.values())peer.refresh=true;}revision++;}
 function close(ws,reason){remove(ws);ws.close(1008,reason);}
 async function auth(ws,m){
  if(ws.authBusy)return close(ws,'Authentication busy');ws.authBusy=true;
  try{
   const access=await authorize(m);
   if(!sockets.has(ws)||ws.readyState!==WebSocket.OPEN)return;
   if(ws.access&&access.userId!==ws.access.userId)return close(ws,'Account changed');
   const previous=players.get(access.userId);if(previous&&previous!==ws)close(previous,'Opened on another device');
   const first=!ws.access;ws.access=access;
   // Revalidation can finish after newer moves have arrived. Keep those poses.
   if(first){ws.pose=access.pose;ws.poseAt=now();}
   ws.authAt=now();ws.requestedAuth=false;ws.refresh=false;
   ws.limit=Math.max(1,Math.min(48,Number(m.limit)||40));ws.sequence=++revision;pendingDone(ws);clearTimeout(ws.authTimer);
   players.set(access.userId,ws);send(ws,{type:'ready',userId:access.userId});
   if(first)for(const peer of players.values())if(peer!==ws)peer.refresh=true;
  }catch{close(ws,'Sign in with a visible profile');}finally{ws.authBusy=false;}
 }
 function handleUpgrade(req,socket,head){
  const ip=String(req.socket.remoteAddress||'unknown');
  if(!origins.has(req.headers.origin)||sockets.size>=maxClients||(pending.get(ip)||0)>=12){socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;}
  pending.set(ip,(pending.get(ip)||0)+1);
  const reservation={ip,pending:true};let upgraded=false;socket.once('close',()=>{if(!upgraded)pendingDone(reservation);});
  wss.handleUpgrade(req,socket,head,ws=>{
   upgraded=true;reservation.pending=false;Object.assign(ws,{ip,pending:true,authAt:0,authBusy:false,windowAt:now(),packets:0,bytes:0,alive:true});
   sockets.add(ws);ws.authTimer=setTimeout(()=>close(ws,'Authentication timeout'),25000);ws.authTimer.unref?.();
   ws.on('close',()=>remove(ws));ws.on('error',()=>remove(ws));ws.on('pong',()=>{ws.alive=true;});
   ws.on('message',(data,binary)=>{
    if(!sockets.has(ws))return;
    if(now()-ws.windowAt>=1000){ws.windowAt=now();ws.packets=0;ws.bytes=0;}
    if(++ws.packets>24||(ws.bytes+=data.length)>26000||binary)return close(ws,'Movement rate exceeded');
    let m;try{m=JSON.parse(String(data));}catch{return close(ws,'Invalid movement message');}
    if(!m||typeof m!=='object'||Array.isArray(m))return close(ws,'Invalid movement message');
    if(m.type==='auth'){
     if(ws.access&&now()-ws.authAt<2500&&!ws.requestedAuth)return close(ws,'Authentication rate exceeded');
     void auth(ws,m);return;
    }
    if(!ws.access||m.type!=='move'||now()-ws.authAt>45000)return close(ws,'Sign in first');
    const pose=movementPose(m.pose);if(!pose)return close(ws,'Invalid player position');
    if(pose.place!==ws.pose.place)ws.refresh=true;
    ws.pose=pose;ws.poseAt=now();ws.sequence=++revision;
   });
  });
 }
 // Spatial cells avoid global fan-out. Only visible, unblocked nearby identities
 // from each recipient's authenticated Supabase roster can enter a snapshot.
 const tick=setInterval(()=>{
  const at=now(),cells=new Map(),cellSize=160;
  for(const ws of players.values()){
   if(at-ws.authAt>45000){close(ws,'Session expired');continue;}
   if((ws.refresh&&at-ws.authAt>3000||at-ws.authAt>12000)&&!ws.requestedAuth){ws.requestedAuth=true;send(ws,{type:'reauth'});}
   const p=ws.pose,key=p.place+':'+Math.floor(p.x/cellSize)+','+Math.floor(p.z/cellSize);
   if(!cells.has(key))cells.set(key,[]);cells.get(key).push(ws);
  }
  for(const ws of players.values()){
   const p=ws.pose,cx=Math.floor(p.x/cellSize),cz=Math.floor(p.z/cellSize),near=[];
   for(let x=cx-2;x<=cx+2;x++)for(let z=cz-2;z<=cz+2;z++)for(const peer of cells.get(p.place+':'+x+','+z)||[]){
    if(peer===ws||!ws.access.allowed.has(peer.access.userId)||!peer.access.allowed.has(ws.access.userId)||at-peer.poseAt>5000)continue;
    const d=(peer.pose.x-p.x)**2+(peer.pose.z-p.z)**2;if(d<=220**2)near.push({peer,d});
   }
   near.sort((a,b)=>a.d-b.d);near.length=Math.min(near.length,ws.limit);
   const signature=near.map(({peer})=>peer.access.userId+':'+peer.sequence).join('|');
   if(signature===ws.lastSignature&&at-(ws.snapshotAt||0)<1000)continue;
   const payload=near.map(({peer})=>({...ws.access.allowed.get(peer.access.userId),...peer.pose,userId:peer.access.userId,sequence:peer.sequence,updatedAt:new Date(at).toISOString()}));
   send(ws,{type:'positions',players:payload});ws.lastSignature=signature;ws.snapshotAt=at;
  }
 },MOVEMENT_INTERVAL/2);tick.unref?.();
 const heartbeat=setInterval(()=>{for(const ws of sockets){if(!ws.alive){remove(ws);ws.terminate();continue;}ws.alive=false;ws.ping();}},10000);heartbeat.unref?.();
 return {handleUpgrade,players,sockets,async stop(){clearInterval(tick);clearInterval(heartbeat);for(const ws of [...sockets]){remove(ws);ws.terminate();}await new Promise(resolve=>wss.close(resolve));}};
}
