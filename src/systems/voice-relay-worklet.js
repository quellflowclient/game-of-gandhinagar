// Runs capture and bounded playback away from the game's rendering thread.
class BroVoiceProcessor extends AudioWorkletProcessor{
  constructor(){
    super();this.outputMuted=false;this.capture=true;this.sum=0;this.count=0;this.phase=0;this.frame=new Float32Array(640);this.offset=0;this.peers=new Map();
    this.port.onmessage=({data:m})=>{
      if(m.type==='output-mute'){this.outputMuted=!!m.muted;return;}
      if(m.type==='mute'){this.capture=!m.muted;this.offset=0;return;}
      if(m.type==='drop'){this.peers.delete(m.id);return;}
      if(m.type!=='audio'||!(m.samples instanceof Float32Array)||m.samples.length!==640)return;
      let p=this.peers.get(m.id);if(!p){if(this.peers.size>=5)return;p={data:new Float32Array(6400),read:0,write:0,length:0,phase:0,started:false};this.peers.set(m.id,p);}
      if(p.length+m.samples.length>4800){p.read=0;p.write=0;p.length=0;p.phase=0;p.started=false;}
      for(const s of m.samples){p.data[p.write]=s;p.write=(p.write+1)%6400;p.length++;}
      if(p.length>=1280)p.started=true;
    };
  }
  process(inputs,outputs){
    const input=inputs[0]?.[0],output=outputs[0]?.[0];if(!output)return true;
    for(let i=0;i<output.length;i++){
      if(this.capture&&input){
        this.sum+=input[i]||0;this.count++;this.phase+=16000;
        if(this.phase>=sampleRate){this.phase-=sampleRate;this.frame[this.offset++]=this.sum/this.count;this.sum=0;this.count=0;
          if(this.offset===640){const frame=this.frame;this.port.postMessage({type:'capture',samples:frame},[frame.buffer]);this.frame=new Float32Array(640);this.offset=0;}
        }
      }
      let mixed=0;
      for(const p of this.peers.values()){
        if(!p.started||p.length<2){p.started=false;continue;}
        const a=p.data[p.read],b=p.data[(p.read+1)%6400];mixed+=a+(b-a)*p.phase;
        p.phase+=16000/sampleRate;
        while(p.phase>=1&&p.length>0){p.phase--;p.read=(p.read+1)%6400;p.length--;}
      }
      output[i]=this.outputMuted?0:Math.max(-1,Math.min(1,mixed));
    }return true;
  }
}
registerProcessor('bro-render-voice',BroVoiceProcessor);
