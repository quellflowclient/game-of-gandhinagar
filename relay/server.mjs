import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {WebSocketServer,WebSocket} from 'ws';
import {createAccess,UUID} from './access.mjs';
import {createMovementHub} from './movement-hub.mjs';

// Voice routes encrypted audio; movement relays authenticated virtual poses.
// No audio, tokens or room IDs are logged.
export function createVoiceRelay({env=process.env,authorize=createAccess(env),movementAuthorize,now=Date.now}={}){
  const origins=new Set((env.VOICE_ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean));
  if(!origins.size)throw Error('Set VOICE_ALLOWED_ORIGINS to the game HTTPS origin.');
  const movement=createMovementHub({env,authorize:movementAuthorize,now});
  const maxClients=Math.max(2,Math.min(500,Number(env.VOICE_MAX_CLIENTS)||80));
  const rooms=new Map(),sockets=new Set(),pendingByIp=new Map();
  const server=createServer((req,res)=>{
    const origin=String(req.headers.origin||'');
    if(origins.has(origin)){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
    res.setHeader('Cache-Control','no-store');
    res.writeHead(req.url==='/health'?200:404,{'Content-Type':'application/json'});
    res.end(req.url==='/health'?'{"ok":true,"movement":1}':'{"error":"Not found"}');
  });
  const wss=new WebSocketServer({noServer:true,maxPayload:12000,perMessageDeflate:false});
  const send=(ws,value)=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(value));};
  function roster(scope){
    const members=rooms.get(scope);if(!members)return;
    const ids=[...members.keys()];for(const ws of members.values())send(ws,{type:'peers',ids});
  }
  function releasePending(ws){
    if(!ws.pending)return;ws.pending=false;
    const count=(pendingByIp.get(ws.ip)||1)-1;
    if(count>0)pendingByIp.set(ws.ip,count);else pendingByIp.delete(ws.ip);
  }
  function remove(ws){
    if(!sockets.delete(ws))return;
    releasePending(ws);
    clearTimeout(ws.authTimer);
    if(ws.access){const members=rooms.get(ws.access.scope);
      if(members?.get(ws.access.userId)===ws){members.delete(ws.access.userId);
        if(!members.size)rooms.delete(ws.access.scope);else roster(ws.access.scope);}}
  }
  function close(ws,reason){remove(ws);ws.close(1008,reason);}
  async function auth(ws,message){
    if(ws.authBusy)return close(ws,'Authentication busy');
    ws.authBusy=true;
    try{
      const access=await authorize(message);
      if(!sockets.has(ws)||ws.readyState!==WebSocket.OPEN)return;
      if(ws.access&&(access.userId!==ws.access.userId||access.scope!==ws.access.scope))return close(ws,'Session changed');
      if(!UUID.test(access.userId)||!access.scope)return close(ws,'Invalid identity');
      const members=rooms.get(access.scope)||new Map();
      if(!members.has(access.userId)&&members.size>= (access.scope.startsWith('call:')?2:6))return close(ws,'Room full');
      const prior=members.get(access.userId);if(prior&&prior!==ws)close(prior,'Opened on another device');
      rooms.set(access.scope,members);members.set(access.userId,ws);
      releasePending(ws);ws.access=access;ws.authAt=now();ws.requestedAuth=false;clearTimeout(ws.authTimer);
      send(ws,{type:'ready',userId:access.userId});roster(access.scope);
    }catch{close(ws,'Sign in and join the call or table again');}
    finally{ws.authBusy=false;}
  }
  server.on('upgrade',(req,socket,head)=>{
    if(req.url==='/movement'){movement.handleUpgrade(req,socket,head);return;}
    const ip=String(req.socket.remoteAddress||'unknown');
    if(req.url!=='/voice'||!origins.has(req.headers.origin)||sockets.size>=maxClients||
       (pendingByIp.get(ip)||0)>=12){
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
    }
    // Count before the asynchronous upgrade to bound unauthenticated sockets.
    pendingByIp.set(ip,(pendingByIp.get(ip)||0)+1);
    const reservation={ip,pending:true};let upgraded=false;
    socket.once('close',()=>{if(!upgraded)releasePending(reservation);});
    wss.handleUpgrade(req,socket,head,ws=>{
      upgraded=true;reservation.pending=false;
      ws.ip=ip;ws.pending=true;ws.authAt=0;ws.authBusy=false;ws.alive=true;ws.windowAt=now();ws.packets=0;ws.bytes=0;
      sockets.add(ws);ws.authTimer=setTimeout(()=>close(ws,'Authentication timeout'),12000);ws.authTimer.unref?.();
      ws.on('pong',()=>{ws.alive=true;});
      ws.on('error',()=>remove(ws));ws.on('close',()=>remove(ws));
      ws.on('message',(data,binary)=>{
        if(!sockets.has(ws))return;
        if(now()-ws.windowAt>=1000){ws.windowAt=now();ws.packets=0;ws.bytes=0;}
        ws.packets++;ws.bytes+=data.length;
        if(ws.packets>180||ws.bytes>90000)return close(ws,'Voice rate exceeded');
        if(!binary){
          let m;try{m=JSON.parse(data.toString());}catch{return close(ws,'Invalid message');}
          if(m?.type==='auth'){
            if(ws.access&&now()-ws.authAt<10000)return close(ws,'Authentication rate exceeded');
            void auth(ws,m);
          }else close(ws,'Invalid message');
          return;
        }
        if(!ws.access||now()-ws.authAt>45000)return close(ws,'Session expired');
        // Target UUID (16 bytes), random AES-GCM nonce (12), encrypted ADPCM frame.
        if(data.length<64||data.length>1100)return close(ws,'Invalid voice frame');
        const hex=data.subarray(0,16).toString('hex');
        const target=hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
        if(target===ws.access.userId||ws.access.allowed&&!ws.access.allowed.includes(target))return;
        const peer=rooms.get(ws.access.scope)?.get(target);
        if(!peer||peer.readyState!==WebSocket.OPEN||peer.access.allowed&&!peer.access.allowed.includes(ws.access.userId))return;
        // Never accumulate old audio while a phone's network is stalled.
        if(peer.bufferedAmount>24000)return;
        const packet=Buffer.from(data);Buffer.from(ws.access.userId.replaceAll('-',''),'hex').copy(packet,0);
        peer.send(packet,{binary:true});
      });
    });
  });
  const timer=setInterval(()=>{
    for(const ws of sockets){
      if(!ws.alive){remove(ws);ws.terminate();continue;}ws.alive=false;ws.ping();
      if(ws.access){
        if(now()-ws.authAt>45000){close(ws,'Session expired');continue;}
        if(now()-ws.authAt>=20000&&!ws.requestedAuth){ws.requestedAuth=true;send(ws,{type:'reauth'});}
      }
    }
  },10000);timer.unref?.();
  return {server,rooms,sockets,movement,async stop(){
    clearInterval(timer);await movement.stop();for(const ws of [...sockets]){remove(ws);ws.terminate();}
    await new Promise(resolve=>wss.close(resolve));
    if(server.listening)await new Promise(resolve=>server.close(resolve));
  }};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const app=createVoiceRelay();
  app.server.listen(Number(process.env.PORT)||10000,'0.0.0.0',()=>console.log('BRO voice relay listening.'));
  const shutdown=()=>app.stop().finally(()=>process.exit(0));
  process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
}
