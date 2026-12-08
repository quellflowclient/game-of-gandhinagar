// Bounded 3D render buffer. CSS text/UI remains at native device resolution.
// Default phone profile favours battery and sustained frame rate over forced HD.
export function hdPixelRatio(width,height,dpr=1,lowEnd=false){
 // Keep phones efficient, but do not undersample signs, stall names and faces.
 // The adaptive budget below can still step this down on slower devices.
 const cap=lowEnd?1.35:1.6,pixels=lowEnd?1_500_000:2_600_000;
 return Math.max(.5,Math.min(cap,dpr,Math.sqrt(pixels/Math.max(1,width*height))));
}

// Lower the GPU buffer after sustained expensive frames, then recover slowly.
// A single first-frame shader compile or one busy frame cannot change quality.
export function createAdaptiveQuality(lowEnd=false){
 let scale=1,samples=0,total=0,elapsedTotal=0,elapsedSamples=0,comfortable=0;
 const budget=1000/30;
 return {
  get scale(){return scale;},
  reset(){samples=0;total=0;elapsedTotal=0;elapsedSamples=0;comfortable=0;},
  sample(workMs,elapsedMs){
   if(!Number.isFinite(workMs)||workMs<0)return null;
   total+=Math.min(250,workMs);samples++;
   if(Number.isFinite(elapsedMs)&&elapsedMs>0){elapsedTotal+=Math.min(250,elapsedMs);elapsedSamples++;}
   if(samples<120)return null;
   const average=total/samples,elapsedAverage=elapsedSamples?elapsedTotal/elapsedSamples:0;total=0;samples=0;elapsedTotal=0;elapsedSamples=0;
   const previous=scale;
   if(average>budget*.8||elapsedAverage>budget*1.35){scale=Math.max(.65,Math.round((scale-.15)*100)/100);comfortable=0;}
   else if(average<budget*.35&&elapsedAverage<budget*1.15){if(++comfortable>=3){scale=Math.min(1,Math.round((scale+.05)*100)/100);comfortable=0;}}
   else comfortable=0;
   return scale===previous?null:scale;
  },
 };
}
