// Keep movement tied to elapsed seconds at 10/15/30/60 FPS. A long browser
// stall gets a bounded recovery step rather than seconds of catch-up work.
export function frameTime(elapsed,timeScale=1){
 const seconds=Number.isFinite(elapsed)?Math.max(0,elapsed):0;
 return {elapsed:seconds,dt:Math.min(seconds,.25)*Math.max(0,Math.min(1,timeScale))};
}
