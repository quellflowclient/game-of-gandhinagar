import {h,toast} from '../ui/dom.js';
import {createRenderAudio} from './voice-relay-audio.js';
import {createVoiceFocus} from './voice-focus.js';

// Render-only voice uses the existing call permissions and signalling records.
export function createRenderVoice(app,{media=globalThis.navigator?.mediaDevices,Audio=createRenderAudio}={}){
  const backend=app.backend;if(!backend.startCall)return null;
  const focus=createVoiceFocus(app);
  let call=null,owner=null,stream=null,audio=null,opening=null,epoch=0,starting=false,muted=false,seen=new Set(),queue=Promise.resolve(),polling=false,lastPoll=0,lastBeat=0,deadline=0,state={},offered=false;
  const bar=h('div',{class:'voice-call',hidden:true,'aria-label':'Voice call'});document.body.append(bar);
  const me=()=>app.session?.userId;
  function render(message){
    app.alerts?.call(starting?null:call,me());
    focus.hold(!!call||starting);focus.output(value=>audio?.setOutputMuted?.(value));
    bar.hidden=!call;document.body.classList.toggle('voice-ui-open',!!call||!!app.voiceRoom?.room);if(!call)return;
    const incoming=call.status==='ringing'&&call.callee===me();
    bar.replaceChildren(h('span',{},message||(incoming?'Incoming voice call':state.peers?.length?'Connected · Voice call':'Connecting voice…')),
      ...(state.needsAudio?[h('button',{type:'button',onclick:()=>audio?.resume().catch(()=>toast('Enable audio dobara tap karo.'))},'Enable audio')]:[]),
      ...(incoming?[h('button',{type:'button',disabled:starting,onclick:accept},starting?'Opening mic…':'Accept'),h('button',{type:'button',onclick:()=>end('declined')},'Decline')]:[
        h('button',{type:'button',onclick:()=>{muted=!muted;stream?.getAudioTracks().forEach(t=>t.enabled=!muted);audio?.mute(muted);render(muted?'Mic muted':undefined);}},muted?'Unmute mic':'Mute mic'),
        h('button',{type:'button',onclick:()=>end()},'End call')]));
  }
  function cleanup(){
    epoch++;const old=audio;audio=null;opening=null;void old?.close();stream?.getTracks().forEach(t=>t.stop());stream=null;
    call=null;owner=null;starting=false;muted=false;seen.clear();queue=Promise.resolve();lastPoll=lastBeat=deadline=0;state={};offered=false;render();
  }
  async function end(status='ended'){const id=call?.id;cleanup();if(id)try{await backend.setCall(id,status);}catch{}}
  function fail(error){toast(error?.name==='NotAllowedError'?'Microphone permission allow karo.':error?.message||'Voice connect nahi hui. Dobara try karo.','bad',6500);void end();}
  async function mic(ticket){
    if(stream)return stream;
    if(!media?.getUserMedia)throw Error('Voice needs HTTPS and microphone support.');
    const acquired=await media.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
    if(ticket!==epoch){acquired.getTracks().forEach(t=>t.stop());throw Error('Call cancelled.');}stream=acquired;return stream;
  }
  async function transport(){
    if(audio)return audio;if(opening)return opening;
    const ticket=epoch,currentId=call?.id;
    const task=Audio({backend,userId:me(),kind:'call',id:currentId,stream,onState:next=>{
      if(ticket!==epoch)return;state=next;if(next.peers?.length)deadline=0;render();
    }}).then(result=>{
      if(ticket!==epoch||call?.id!==currentId){void result.close();throw Error('Call cancelled.');}
      audio=result;audio.mute(muted);return result;
    });
    opening=task;try{return await task;}finally{if(ticket===epoch)opening=null;}
  }
  async function signal(s){
    if(!call||call.status!=='accepted'||s.call_id!==call.id||s.sender===me()||![call.caller,call.callee].includes(s.sender)||seen.has(s.id))return;
    const p=s.payload;if(!['offer','answer'].includes(p?.type)){seen.add(s.id);return;}
    if(p.transport!=='render-v1'||!p.publicKey)throw Error('Voice update ke liye dono players game reload karo.');
    if(p.type==='offer'&&call.callee!==me())return;
    const ticket=epoch,session=await transport();if(ticket!==epoch)return;
    await session.addPeer(s.sender,p.publicKey);if(ticket!==epoch)return;
    if(p.type==='offer')await backend.sendVoiceSignal(call.id,{type:'answer',transport:'render-v1',publicKey:session.publicKey});
    seen.add(s.id);
  }
  function enqueue(s){const ticket=epoch;queue=queue.then(()=>ticket===epoch?signal(s):null).catch(e=>{if(ticket===epoch)fail(e);});}
  async function sync(c){
    if(!c?.id||![c.caller,c.callee].includes(me()))return;
    if(!call){
      if(c.status!=='ringing'||c.callee!==me()||Date.now()-Date.parse(c.created_at)>45000)return;
      call=c;owner=me();deadline=Date.now()+45000;render();return;
    }
    if(c.id!==call.id)return;call=c;
    if(['ended','declined'].includes(c.status)){cleanup();return;}
    if(c.status==='accepted'&&c.caller===me()&&!offered){
      offered=true;deadline=Date.now()+110000;const ticket=epoch,session=await transport();if(ticket!==epoch)return;
      await backend.sendVoiceSignal(c.id,{type:'offer',transport:'render-v1',publicKey:session.publicKey});render();
    }
  }
  async function accept(){
    if(starting||!call)return;if(app.voiceRoom?.room)return toast('Pehle table voice se leave karo.');
    starting=true;render();const ticket=epoch,id=call.id;
    try{
      await mic(ticket);if(ticket!==epoch||call?.id!==id)return;
      const accepted=await backend.setCall(id,'accepted');if(ticket!==epoch)return;
      if(accepted?.status!=='accepted')throw Error('Call unavailable.');
      call=accepted;deadline=Date.now()+110000;await transport();if(ticket!==epoch)return;
      for(const s of await backend.voiceSignals(id))enqueue(s);
    }catch(e){if(ticket===epoch)fail(e);}finally{if(ticket===epoch){starting=false;render();}}
  }
  backend.onCall(c=>{const ticket=epoch;sync(c).catch(e=>{if(ticket===epoch)fail(e);});});backend.onVoiceSignal(enqueue);
  async function poll(){
    if(call&&owner!==me())return end();if(polling||!me()||document.hidden&&!call)return;
    polling=true;const ticket=epoch;
    try{
      if(!call){if(Date.now()-lastPoll<5000)return;lastPoll=Date.now();const incoming=await backend.incomingCall?.();if(ticket===epoch)await sync(incoming);return;}
      if(deadline&&Date.now()>deadline)throw Error(call.status==='ringing'?'Call ka jawab nahi aaya.':'Voice relay connect nahi hua. Thodi der baad try karo.');
      if(Date.now()-lastPoll<1500)return;lastPoll=Date.now();const id=call.id,c=await backend.getCall(id);
      if(ticket!==epoch)return;if(!c)return end();await sync(c);
      if(ticket!==epoch||!call)return;
      if(call.status==='accepted'){
        if(Date.now()-lastBeat>15000){lastBeat=Date.now();await backend.setCall(id,'accepted');}
        for(const s of await backend.voiceSignals(id))enqueue(s);
        if(state.peers?.length)deadline=0;else if(!deadline)deadline=Date.now()+90000;
      }
    }catch(e){if(ticket===epoch)fail(e);}finally{polling=false;}
  }
  const timer=setInterval(()=>void poll(),1500);window.addEventListener('pagehide',()=>{clearInterval(timer);void end();});
  return {get active(){return !!call;},async start(target){
    if(!app.requireSignIn('voice chat'))return;if(app.voiceRoom?.room)return toast('Pehle table voice se leave karo.');
    if(call||starting)return toast('Pehle current call finish karo.');if(!target?.id||target.id===me())return;
    starting=true;owner=me();render();const ticket=epoch;
    try{await mic(ticket);const c=await backend.startCall(target.id);
      if(ticket!==epoch){void backend.setCall(c.id,'ended');return;}call=c;deadline=Date.now()+45000;render('Calling '+(target.name||'Player')+'…');void poll();
    }catch(e){if(ticket===epoch)fail(e);}finally{if(ticket===epoch)starting=false;}
  },end,updateDistance(){}};
}

export function createRenderVoiceRoom(app,{media=globalThis.navigator?.mediaDevices,mount=true,Audio=createRenderAudio}={}){
  const backend=app.backend;if(!backend.voiceRoom)return null;
  const focus=createVoiceFocus(app);
  const bar=mount?h('div',{class:'voice-call voice-room',hidden:true,'aria-label':'Table voice'}):null;if(bar)document.body.append(bar);
  let room=null,label='',ownerId=null,joining=false,stream=null,audio=null,link=null,muted=false,members=[],epoch=0,retry=null,state={},queue=Promise.resolve();
  const peers=new Map(),speaking=new Set(),me=()=>app.session?.userId;
  function render(){
    focus.hold(!!room||joining);focus.output(value=>audio?.setOutputMuted?.(value));
    if(!bar)return;bar.hidden=!room;document.body.classList.toggle('voice-ui-open',!!room||!!app.voice?.active);if(!room)return;
    bar.replaceChildren(h('span',{},label+' · '+members.length+' people · '+(state.peers?.length||0)+' connected'),
      ...(state.needsAudio?[h('button',{onclick:()=>audio?.resume().catch(()=>{})},'Enable audio')]:[]),
      h('button',{onclick:toggleMute},muted?'Unmute mic':'Mute mic'),h('button',{onclick:()=>leave()},'Leave'));
  }
  function announce(){
    if(!link||!audio)return;
    for(const id of members)if(id!==me())link.send({to:id,from:me(),type:'render-key',publicKey:audio.publicKey});
  }
  function onPeers(ids){
    if(!room)return;
    members=[...new Set(ids)].sort();
    if(members.length>6&&members.indexOf(me())>=6){toast('Is table par voice full hai.');void leave();return;}
    for(const id of [...peers.keys()])if(!members.includes(id)){peers.delete(id);audio?.removePeer(id);}
    announce();render();
  }
  function onSignal(s){
    const ticket=epoch;
    queue=queue.then(async()=>{
      if(ticket!==epoch||!room||s.to!==me()||s.from===me()||!members.includes(s.from)||s.type!=='render-key')return;
      await audio?.addPeer(s.from,s.publicKey);if(ticket===epoch)peers.set(s.from,{});
    }).catch(()=>{});
  }
  async function leave(silent=false){
    epoch++;joining=false;clearInterval(retry);link?.leave();link=null;
    const old=audio;audio=null;void old?.close();stream?.getTracks().forEach(t=>t.stop());stream=null;
    room=null;ownerId=null;muted=false;members=[];peers.clear();state={};queue=Promise.resolve();render();if(!silent)toast('Table voice band.');
  }
  async function join(id,name='Table voice',{ownerId:requestedOwner}={}){
    if(!app.requireSignIn?.('table voice'))return false;if(room===id)return true;if(joining)return false;
    if(app.voice?.active){toast('Pehle current call khatam karo.');return false;}
    await leave(true);const ticket=epoch,owner=me();joining=true;render();let acquired;
    try{
      if(!media?.getUserMedia)throw Error('Voice needs HTTPS and microphone support.');
      acquired=await media.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(ticket!==epoch){acquired.getTracks().forEach(t=>t.stop());return false;}stream=acquired;
      const session=await Audio({backend,userId:owner,kind:'table',id,stream,onState:next=>{if(ticket===epoch){state=next;render();}}});
      if(ticket!==epoch){void session.close();return false;}
      audio=session;room=id;ownerId=requestedOwner||owner;label=name;members=[owner];joining=false;
      link=backend.voiceRoom(id,{userId:owner,name:app.me?.name||'Player'},{onPeers,onSignal});
      retry=setInterval(()=>{if(me()!==owner){void leave(true);return;}announce();},6000);
      render();toast('Table voice on.');return true;
    }catch(e){
      if(ticket===epoch){await leave(true);toast(e?.name==='NotAllowedError'?'Microphone permission allow karo.':e?.message||'Voice start nahi hui.','bad');}
      else acquired?.getTracks().forEach(t=>t.stop());return false;
    }
  }
  function toggleMute(){muted=!muted;stream?.getAudioTracks().forEach(t=>t.enabled=!muted);audio?.mute(muted);render();}
  globalThis.addEventListener?.('pagehide',()=>void leave(true));
  async function invite(targetIds,tableLabel=label){if(!room||ownerId!==me())return false;const ids=[...new Set((Array.isArray(targetIds)?targetIds:[targetIds]).filter(id=>id&&id!==me()))];await Promise.all(ids.map(id=>backend.sendGroupCallEvent?.(id,{type:'invite',roomId:room,label:tableLabel,ownerId,ownerName:app.me?.name||'Player',expiresAt:Date.now()+45000})));return ids.length>0;}
  async function requestJoin(target,tableLabel=label){if(!target||!backend.sendGroupCallEvent)return false;await backend.sendGroupCallEvent(target,{type:'request',roomId:room,label:tableLabel,requesterId:me(),requesterName:app.me?.name||'Player',expiresAt:Date.now()+45000});return true;}
  return {join,leave,toggleMute,invite,requestJoin,get room(){return room;},get ownerId(){return ownerId;},get isOwner(){return !!room&&ownerId===me();},get members(){return members;},get muted(){return muted;},get peers(){return peers;},speaking};
}
