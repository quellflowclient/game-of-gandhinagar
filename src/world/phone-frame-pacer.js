// Prefer a stable cadence. Try 60 only after measured CPU/GPU headroom; fall
// back to 30 when a sustained 60 Hz attempt cannot meet its frame deadline.
export function createPhoneFramePacer(){
 let fps=30,count=0,work=0,elapsed=0,good=0,cooldown=0;
 return {get fps(){return fps;},reset(){count=work=elapsed=good=0;},
  sample(workMs,elapsedMs){
   if(!Number.isFinite(workMs)||!Number.isFinite(elapsedMs)||workMs<0||elapsedMs<=0)return;
   count++;work+=Math.min(100,workMs);elapsed+=Math.min(150,elapsedMs);
   if(count<32)return;
   const cpu=work/count,frame=elapsed/count;count=work=elapsed=0;
   if(fps===60&&(cpu>11||frame>22)){fps=30;cooldown=5;good=0;return;}
   if(cooldown>0){cooldown--;return;}
   if(fps===30&&cpu<7&&frame<40){if(++good>=3){fps=60;good=0;}}
   else good=0;
  }
 };
}
