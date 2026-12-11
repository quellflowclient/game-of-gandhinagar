export const MOVEMENT_INTERVAL=100;
export const MOVEMENT_PLACES=new Set(['ldrp','dandi','gift','swagat']);
const vehicles=new Set(['walk','cycle','bike','scooter','car','auto','sleigh']);
const activities=new Set(['sit','ground-sit','carry','jump','eat','eat-standing','pay','helmet','yes','no']);
export function movementPose(value){
 if(!value||!MOVEMENT_PLACES.has(value.place)||!vehicles.has(value.vehicle||'walk'))return null;
 const {x,y=0,z,heading=0}=value;
 if(![x,y,z,heading].every(Number.isFinite)||Math.abs(x)>15000||Math.abs(z)>15000||y< -30||y>100||Math.abs(heading)>100)return null;
 return {x,y,z,heading,vehicle:value.vehicle||'walk',place:value.place,
  speed:Number.isFinite(value.speed)?Math.max(0,Math.min(65,value.speed)):0,
  activity:activities.has(value.activity)?value.activity:null,
  wave:Number.isSafeInteger(value.wave)&&value.wave>=0?value.wave:0,
  pitch:Number.isFinite(value.pitch)?Math.max(-1,Math.min(1,value.pitch)):0};
}
