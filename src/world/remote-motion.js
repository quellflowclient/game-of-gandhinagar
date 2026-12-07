const angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
// Use packet arrival time, not unsynchronised device clocks. A small playout
// buffer absorbs jitter; short bounded prediction handles a missing packet.
export function createRemoteMotion({delay=100,maxPrediction=180,now=()=>performance.now()}={}){
 const samples=[];
 return {get samples(){return samples;},
  push(p,received=now()){
   if(![p.x,p.y??0,p.z,p.heading??0,received].every(Number.isFinite))return false;
   const last=samples.at(-1);
   if(last&&received<=last.at)return false;
   const sample={...p,y:p.y??0,heading:p.heading??0,at:received};
   if(last&&(p.place&&last.place&&p.place!==last.place||Math.hypot(p.x-last.x,p.z-last.z)>35||Math.abs(sample.y-last.y)>6))samples.length=0;
   samples.push(sample);while(samples.length>24)samples.shift();return true;
  },
  sample(time=now()){
   if(!samples.length)return null;
   const target=time-delay;while(samples.length>2&&samples[1].at<target)samples.shift();
   const a=samples[0],b=samples[1];
   if(!b||target<=a.at)return {...a,speed:a.speed??0};
   if(target<=b.at){const t=Math.max(0,Math.min(1,(target-a.at)/(b.at-a.at))),speed=b.speed??Math.hypot(b.x-a.x,b.z-a.z)/((b.at-a.at)/1000);
    return {...(t<.5?a:b),x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,heading:angle(a.heading,b.heading,t),pitch:angle(a.pitch||0,b.pitch||0,t),speed};}
   const last=samples.at(-1),previous=samples.at(-2)||last,age=Math.max(0,target-last.at);
   const inferred=Math.hypot(last.x-previous.x,last.z-previous.z)/Math.max(.001,(last.at-previous.at)/1000),speed=last.speed??inferred;
   const dt=Math.min(age,maxPrediction)/1000;
   const span=Math.max(1,last.at-previous.at),predict=speed>.08;
   return {...last,x:last.x+(predict?(last.x-previous.x)/span*dt*1000:0),z:last.z+(predict?(last.z-previous.z)/span*dt*1000:0),speed:predict&&age<=maxPrediction?speed:0};
  },
  clear(){samples.length=0;}
 };
}
