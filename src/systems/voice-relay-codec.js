// Independent IMA ADPCM blocks: a lost frame never corrupts the next one.
export const VOICE_RATE=16000,FRAME_SAMPLES=640;
const steps=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767];
const indices=[-1,-1,-1,-1,2,4,6,8],clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function encodeVoice(samples){
  if(samples.length!==FRAME_SAMPLES)throw Error('Invalid voice frame');
  const out=new Uint8Array(4+Math.ceil((samples.length-1)/2)),v=new DataView(out.buffer);
  let value=clamp(Math.round(samples[0]*32767),-32768,32767),index=40;
  v.setInt16(0,value,true);out[2]=index;
  for(let i=1;i<samples.length;i++){
    const target=clamp(Math.round(samples[i]*32767),-32768,32767),step=steps[index];
    let diff=target-value,code=diff<0?8:0,change=step>>3;diff=Math.abs(diff);
    if(diff>=step){code|=4;diff-=step;change+=step;}
    if(diff>=(step>>1)){code|=2;diff-=step>>1;change+=step>>1;}
    if(diff>=(step>>2)){code|=1;change+=step>>2;}
    value=clamp(value+(code&8?-change:change),-32768,32767);
    index=clamp(index+indices[code&7],0,88);
    const n=i-1;out[4+(n>>1)]|=code<<((n&1)*4);
  }return out;
}
export function decodeVoice(bytes){
  if(bytes.length!==324||bytes[2]>88||bytes[3]!==0)throw Error('Invalid voice frame');
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),out=new Float32Array(FRAME_SAMPLES);
  let value=v.getInt16(0,true),index=bytes[2];out[0]=value/32768;
  for(let i=1;i<out.length;i++){
    const n=i-1,code=(bytes[4+(n>>1)]>>((n&1)*4))&15,step=steps[index];
    let change=step>>3;if(code&4)change+=step;if(code&2)change+=step>>1;if(code&1)change+=step>>2;
    value=clamp(value+(code&8?-change:change),-32768,32767);
    index=clamp(index+indices[code&7],0,88);out[i]=value/32768;
  }return out;
}
