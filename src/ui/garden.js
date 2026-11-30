import {h} from './dom.js';

export function createGardenLife(app){
  const strip=h('div',{class:'campus-actions',hidden:true,'aria-label':'Garden sitting'});document.body.append(strip);let last='';
  return{update(){
    const p=app.player,standing=p.sitting?.startsWith('swarnim-'),seat=p.vehicle==='walk'&&!p.sitting?app.world.navigation.zones.find(z=>z.seatAt&&z.contains(p.position.x,p.position.z))?.seatAt(p.position,p.heading):null;
    const key=standing?'stand':seat?.id||'';strip.hidden=!key;if(key===last)return;last=key;strip.replaceChildren();
    if(standing)strip.append(h('button',{type:'button',onclick:()=>{p.stand();last='';}},'Utho'));
    else if(seat)strip.append(h('button',{type:'button',onclick:()=>{const current=app.world.navigation.zones.find(z=>z.seatAt&&z.contains(p.position.x,p.position.z))?.seatAt(p.position,p.heading);if(current)p.sit(current);last='';}},seat.kind==='bench'?'Bakde par baitho':'Grass par baitho'));
  }};
}
