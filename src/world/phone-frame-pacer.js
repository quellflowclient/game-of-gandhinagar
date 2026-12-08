// Keep phones at a stable 30 Hz target. A fixed cadence avoids the repeated
// 30↔60 Hz ramp that warms the device during long walks.
export function createPhoneFramePacer(){
 let fps=30,count=0,work=0,elapsed=0;
 return {get fps(){return fps;},reset(){count=work=elapsed=0;},
  sample(workMs,elapsedMs){
   if(!Number.isFinite(workMs)||!Number.isFinite(elapsedMs)||workMs<0||elapsedMs<=0)return;
   count++;work+=Math.min(100,workMs);elapsed+=Math.min(150,elapsedMs);
   if(count<32)return;
   count=work=elapsed=0;
  }
 };
}
