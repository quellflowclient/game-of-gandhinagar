// One consented audio stream, available before the 3D game initializes.
(() => {
 const audio=document.getElementById('gog-theme'),dialog=document.getElementById('music-choice');
 const toggle=document.getElementById('music-mute'),retry=document.getElementById('music-enable');
 const files={general:'/audio/gog-theme.mp3',campus:'/audio/ldrp-campus.mp3',gift:'/audio/gift-city-entry.mp3',swarnim:'/audio/swarnim%20park.mp3'};
 const positions={general:0,campus:0,gift:0,swarnim:0,venue:0};
 let settings={welcomeVolume:1,walkingVolume:.25,vehicleVolume:1,campusVolume:1,parkVolume:1};
 const needsGain=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const sourceUrl=name=>files[name].startsWith('/audio/')?files[name]+'?v=20261126-volume2':files[name];
 let dialogueDucked=false,venue=null;
 const holds=new Set();
 const canPlay=()=>choice===true&&!muted&&master&&!document.hidden&&!holds.size;
 const venueTime=()=>venue?.clock?.()??Date.now();
 const venueActive=()=>entered&&venue&&venue.url&&venueTime()>=venue.startAt&&venueTime()<venue.endAt;
 const seekVenue=()=>{if(track!=='venue'||!venue)return;const elapsed=Math.max(0,(venueTime()-venue.startAt)/1000),duration=audio.duration;let at=elapsed;if(Number.isFinite(duration)&&duration>0)at=venue.loop?elapsed%duration:Math.min(elapsed,Math.max(0,duration-.03));if(Number.isFinite(at)&&Math.abs(audio.currentTime-at)>.7)try{audio.currentTime=at;}catch{}};
 let choice=null,muted=false,master=true,entered=false,inside=false,vehicle='walk',place=null,giftEntryPending=false;
 let track='general',desired='general',switchTimer=0,pending=false,ticket=0,blocked=false;
 let context=null,gain=null,source=null,lastVolume=-1,resolveReady;
 const ready=new Promise(resolve=>{resolveReady=resolve;});
 const baseVolume=()=>!master||muted||choice!==true?0:track==='venue'?Math.max(0,Math.min(1,venue?.volume??.8)):!entered||track==='gift'?settings.welcomeVolume:track==='swarnim'?settings.parkVolume:inside?settings.campusVolume:vehicle!=='walk'?settings.vehicleVolume:settings.walkingVolume;
 const volume=()=>baseVolume()*(dialogueDucked?.2:1);
 function setVolume(value){
  if(value===lastVolume)return;lastVolume=value;
  if(gain){const now=context.currentTime;gain.gain.cancelScheduledValues(now);gain.gain.setTargetAtTime(value,now,.22);}
  else audio.volume=value;
  audio.dataset.musicVolume=String(value);audio.dataset.musicContext=context?.state||'native';audio.dataset.musicTrack=track;
 }
 function play(){
  if(!canPlay()||pending)return;
  pending=true;const current=ticket;
  audio.play().then(()=>{if(current===ticket){blocked=!!context&&context.state!=='running';retry.hidden=!blocked;}}).catch(()=>{
   if(current===ticket){blocked=true;retry.hidden=choice!==true||muted||!master;}
  }).finally(()=>{if(current===ticket)pending=false;});
 }
 function refresh(){
  const next=venueActive()?'venue':entered&&place==='gift'&&giftEntryPending?'gift':entered&&place==='swarnim'?'swarnim':entered&&inside?'campus':'general';
  if(next!==desired){desired=next;clearTimeout(switchTimer);switchTimer=0;}
  const enabled=choice===true&&!muted&&master;
  toggle.hidden=choice===null;toggle.textContent=enabled?(holds.size?'♫ Paused':blocked?'♫ Resume':'♫ On'):'♫ Off';
  toggle.setAttribute('aria-label',enabled?(blocked?'Resume music':'Mute music'):'Play music');toggle.setAttribute('aria-pressed',String(enabled));
  retry.textContent=desired==='venue'?'♪ Tap to hear event audio':desired==='gift'?'♪ Tap to hear GIFT City audio':desired==='swarnim'?'♪ Tap to hear Swarnim Park music':'♪ Tap to resume music';
  audio.muted=!canPlay();
  if(!canPlay()){clearTimeout(switchTimer);switchTimer=0;ticket++;pending=false;audio.pause();setVolume(0);if(gain){gain.gain.cancelScheduledValues(context.currentTime);gain.gain.setValueAtTime(0,context.currentTime);}retry.hidden=true;return;}
  if(track!==desired){
   if(!switchTimer){
    setVolume(0);
    switchTimer=setTimeout(()=>{
     switchTimer=0;
     positions[track]=Number.isFinite(audio.currentTime)?audio.currentTime:0;
     audio.pause();ticket++;pending=false;blocked=false;track=desired;
     audio.loop=track==='venue'?!!venue?.loop:track!=='gift';
     audio.src=sourceUrl(track);audio.load();lastVolume=-1;refresh();
    },220);
   }
   return;
  }
  if(track==='venue'){if(audio.ended&&!venue?.loop)return;seekVenue();}
  setVolume(volume());if(blocked)retry.hidden=false;else if(audio.paused)play();
 }
 function unlock(event){
  if(choice!==true||muted||!master)return;
  if(event?.isTrusted||navigator.userActivation?.isActive){
   // Create/resume only inside the user's activation, especially on iOS.
   try{
    // Native media playback avoids a second suspended audio graph on Android/desktop.
    // iOS needs a gain node because its HTML audio volume is not adjustable.
    if(needsGain&&!context){const AC=window.AudioContext||window.webkitAudioContext;if(AC){context=new AC();gain=context.createGain();source=context.createMediaElementSource(audio);source.connect(gain);gain.connect(context.destination);gain.gain.value=volume();audio.volume=1;lastVolume=-1;context.addEventListener('statechange',()=>{blocked=context.state!=='running';lastVolume=-1;refresh();});}}
    if(context&&context.state!=='running'&&context.state!=='closed')context.resume().then(()=>{blocked=false;lastVolume=-1;refresh();}).catch(()=>{blocked=true;refresh();});
   }catch{/* Native HTML audio remains the fallback. */}
  }
  blocked=false;refresh();
 }
 function choose(on,event){
  const first=choice===null;choice=on;muted=!on;if(on){audio.preload='auto';}else{ticket++;pending=false;}
  if(dialog.open)dialog.close();
  if(on)unlock(event);else refresh();
  if(first){resolveReady();document.dispatchEvent(new Event('gog-music-choice'));}
 }
 audio.addEventListener('loadedmetadata',()=>{if(track==='venue'){seekVenue();return;}const saved=positions[track];if(saved>0&&saved<audio.duration)audio.currentTime=saved;});
 // The supplied recording plays once per visit, then the regular soundtrack resumes.
 audio.addEventListener('ended',()=>{if(track==='gift'){giftEntryPending=false;positions.gift=0;refresh();}});
 audio.addEventListener('playing',()=>{if(!canPlay()){audio.muted=true;audio.pause();return;}blocked=!!context&&context.state!=='running';retry.hidden=!blocked;});
 audio.addEventListener('error',()=>{blocked=true;refresh();});
 document.getElementById('music-yes').addEventListener('click',event=>choose(true,event));
 document.getElementById('music-no').addEventListener('click',event=>choose(false,event));
 dialog.addEventListener('cancel',event=>{event.preventDefault();choose(false,event);});
 toggle.addEventListener('click',event=>{if(blocked&&choice===true&&!muted&&master){if(audio.error)audio.load();unlock(event);}else choose(!(choice===true&&!muted&&master),event);});
 retry.addEventListener('click',event=>{if(audio.error)audio.load();unlock(event);});
 for(const event of ['pointerup','touchend','click','keydown'])document.addEventListener(event,e=>{if(!e.repeat&&blocked)unlock(e);},{capture:true,passive:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){ticket++;pending=false;}else if(!context){blocked=false;}else if(context.state!=='running'){blocked=true;}refresh();});
 window.addEventListener('focus',()=>{if(!context&&!audio.error)blocked=false;refresh();});
 window.addEventListener('pagehide',()=>audio.pause());window.addEventListener('pageshow',refresh);
 window.gogMusic={ready,hold(owner,on){if(on)holds.add(owner);else holds.delete(owner);refresh();},duck(on){if(dialogueDucked===on)return;dialogueDucked=on;refresh();},configure(config){settings={...settings,...config};files.general=config.general;files.campus=config.campus;audio.src=sourceUrl('general');document.getElementById('music-title').textContent=config.prompt;document.getElementById('music-description').textContent=config.description;document.getElementById('music-yes').textContent=config.yes;document.getElementById('music-no').textContent=config.no;if(choice===null&&!dialog.open)dialog.showModal();},update(state){
  const nextEntered=!!state.entered,nextInside=!!state.inside,nextVehicle=state.vehicle||'walk',nextPlace=state.place||null;
  if(entered===nextEntered&&inside===nextInside&&vehicle===nextVehicle&&place===nextPlace)return;
  if(nextEntered&&nextPlace==='gift'&&(!entered||place!=='gift')){
   giftEntryPending=true;positions.gift=0;
   if(track==='gift')audio.currentTime=0;
  }else if(!nextEntered||nextPlace!=='gift')giftEntryPending=false;
  if(nextEntered&&nextPlace==='swarnim'&&(!entered||place!=='swarnim')){
   positions.swarnim=0;
   if(track==='swarnim')audio.currentTime=0;
  }
  entered=nextEntered;inside=nextInside;vehicle=nextVehicle;place=nextPlace;refresh();
 },setVenue(next){
  const changed=(next?.key||null)!==(venue?.key||null)||(next?.url||null)!==(venue?.url||null);
  venue=next&&next.url?next:null;
  if(venue){files.venue=venue.url;positions.venue=0;}
  if(changed&&track==='venue'){ticket++;pending=false;clearTimeout(switchTimer);switchTimer=0;audio.pause();blocked=false;track='';}
  refresh();
 },setMaster(on){master=on;refresh();},get enabled(){return choice===true&&!muted&&master;}};
 refresh();
})();
