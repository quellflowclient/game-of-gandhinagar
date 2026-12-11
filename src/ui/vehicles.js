import {h,openPanel,closePanel,toast} from './dom.js';
import {VEHICLE_DESIGNS} from '../world/vehicle-designs.js';
export function chooseRide(app,hud,id,design){
 if(app.player.speedKmh>1&&app.player.vehicle!=='walk'){closePanel();return toast('Pehle brake laga kar gaadi roko, phir ride badlo.','info',4500);}
 if(app.street?.service.meal?.item&&app.street.service.meal.phase!=='paid'){closePanel();return toast('Pehle apna order aur bill finish karo.','info',4500);}
 const result=app.setVehicle(id,design);if(result.error){closePanel();return toast(result.error,'bad',4500);}
 const name=VEHICLE_DESIGNS[id]?.find(d=>d.id===design)?.name||({car:'Car',auto:'Rickshaw',bike:'Bike',scooter:'Activa-style scooter',cycle:'Cycle'})[id];
 hud.setVehicle(id);closePanel();toast(id==='walk'?'Gaadi se utar gaye.':`${name} ready · ${['car','auto','bike','scooter'].includes(id)?'Race: aage · Brake hold: ruko, phir reverse':'Ride ready'}`);
}
export function openVehicles(app,hud){
 const body=h('div',{class:'ride-garage'},h('p',{class:'muted ride-instructions'},'Choose a design while stopped. W: accelerate · S: brake, then reverse · A / D: steer · Space: brake. On touch screens, use the driving controls.'));
 const choice=(id,name,detail,design)=>h('button',{type:'button',class:'camera-choice ride-choice','aria-pressed':String(app.player.vehicle===id&&(!design||app.player.vehicleDesign===design.id)),onclick:()=>chooseRide(app,hud,id,design?.id)},
   design?h('span',{class:'ride-paint','aria-hidden':'true',style:{'--ride-paint':`#${design.color.toString(16).padStart(6,'0')}`}}):null,
   h('b',{},name),h('span',{},detail));
 const group=(title,detail,choices)=>h('section',{class:'ride-category','aria-label':title},h('h3',{},title),h('p',{class:'muted small'},detail),h('div',{class:'ride-grid'},...choices));
 body.append(group('On foot and cycle','Explore gardens, campus grounds, and paths.',[
   choice('walk','Walk','Explore campus and stalls'),choice('cycle','Cycle','Up to 20 km/h · campus limit 15'),
 ]));
 for(const [id,title,limit] of [['bike','Motorcycles','Up to 45 km/h · campus limit 15'],['scooter','Scooters','Up to 35 km/h · campus limit 15'],['car','Cars','Up to 80 km/h · public roads and outside parking']]){
   body.append(group(title,limit,VEHICLE_DESIGNS[id].map(d=>choice(id,d.name,d.detail,d))));
 }
 body.append(group('Rickshaw','Public roads and outside parking.',[choice('auto','Auto rickshaw','Up to 35 km/h')]));
 openPanel('Choose your ride',body);
}
