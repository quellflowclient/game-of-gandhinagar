// Separate from music: a short message chime and a repeating incoming-call ring.
// Browsers unlock Web Audio after a tap/key; the OS owns closed-app push sounds.
export function createNotificationSounds({enabled=()=>true,Context=globalThis.AudioContext||globalThis.webkitAudioContext,now=Date.now,every=setInterval,cancel=clearInterval}={}){
 let context=null,ring=null,timer=null;const nodes=new Set();
 function tone(frequency,offset,duration,volume){
  if(!context||context.state!=='running'||!enabled())return;
  const oscillator=context.createOscillator(),gain=context.createGain(),start=context.currentTime+offset;
  oscillator.type='sine';oscillator.frequency.value=frequency;
  gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(volume,start+.015);gain.gain.setValueAtTime(volume,start+duration-.04);gain.gain.linearRampToValueAtTime(0,start+duration);
  oscillator.connect(gain);gain.connect(context.destination);nodes.add(oscillator);
  oscillator.onended=()=>{nodes.delete(oscillator);oscillator.disconnect();gain.disconnect();};oscillator.start(start);oscillator.stop(start+duration+.02);
 }
 function silence(){for(const node of nodes){try{node.stop();}catch{}node.disconnect();}nodes.clear();}
 function stop(){if(timer!==null)cancel(timer);timer=null;ring=null;silence();}
 function pulse(){
  if(!ring||now()>=ring.expires){stop();return;}
  if(!enabled()){silence();return;}
  for(const offset of [0,.6])for(const frequency of [440,554])tone(frequency,offset,.42,.12);
 }
 async function unlock(){
  if(!Context||!enabled())return;
  try{const wasRunning=context?.state==='running';context??=new Context();if(context.state==='suspended')await context.resume();if(ring&&!wasRunning)pulse();}catch{}
 }
 return {
  unlock,stop,
  message(){if(!enabled()||ring)return;void unlock().then(()=>{if(!enabled()||ring)return;tone(784,0,.14,.13);tone(1047,.14,.2,.1);});},
  call(value,userId){
   const expires=Date.parse(value?.created_at)+45000;
   if(!value||value.callee!==userId||value.status!=='ringing'||!Number.isFinite(expires)||expires<=now()){stop();return;}
   if(ring?.id===value.id)return;
   stop();ring={id:value.id,expires};if(context?.state==='running')pulse();else void unlock();timer=every(pulse,3600);
  },
  muteChanged(){if(!enabled())silence();},
  get ringing(){return !!ring;}
 };
}
