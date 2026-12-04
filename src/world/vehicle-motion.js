// Metres, seconds and radians. The same distance accumulator drives all tyres,
// including reverse, so a stopped vehicle never has spinning wheels.
export function createVehicleMotion(){return{distance:0,steer:0,roll:0,pitch:0,lastSpeed:0,wheelbase:2.6};}
export function advanceVehicleMotion(state,{dt,distance,speed,steer=0,type='car',wheelbase=2.6}){
 if(!(dt>0))return state;
 state.distance+=distance;state.steer=steer;state.wheelbase=wheelbase;
 state.type=type;
 const acceleration=(speed-state.lastSpeed)/dt;
 const lateral=speed*speed*Math.tan(steer)/wheelbase;
 const two=type==='bike'||type==='scooter';
 const targetRoll=two?Math.max(-.36,Math.min(.36,-Math.atan(lateral/9.81))):Math.max(-.025,Math.min(.025,lateral*.006));
 const targetPitch=two?Math.max(-.012,Math.min(.012,-acceleration*.003)):Math.max(-.025,Math.min(.025,-acceleration*.004));
 const blend=1-Math.exp(-7*dt);
 state.roll+=(targetRoll-state.roll)*blend;state.pitch+=(targetPitch-state.pitch)*blend;
 state.lastSpeed=speed;return state;
}
export function steeringAngle(input,speed,type,wheelbase=2.6){
 const max=type==='car'?.56:type==='auto'?.58:.65;
 const grip=type==='auto'?2.4:type==='car'?3.8:4.6;
 const limit=Math.min(max,Math.atan(wheelbase*grip/Math.max(1,speed*speed)));
 return -Math.max(-1,Math.min(1,input))*limit;
}
