import assert from 'node:assert/strict';
import {VEHICLES,vehicleSpec,createDrivingSurface,moveDrivenVehicle,REVERSE_KMH} from '../src/world/driving.js';
import {frameTime} from '../src/world/frame-time.js';
const surface=createDrivingSurface([{kind:'primary',width:24,pts:[[0,-3000],[0,3000]]}]);
let checks=0;
for(const [type,design]of [['car','premium'],['car','sedan'],['car','hatch'],['car','suv'],['auto'],['bike'],['scooter']])for(const fps of [10,15,24,30,60,144])for(const reverse of [false,true]){
 const spec=vehicleSpec(type,design),kmh=reverse?-REVERSE_KMH[type]:VEHICLES[type].maxKmh,speed=kmh/3.6,duration=12,elapsed=1/fps;
 let pose={x:0,y:.264,z:0,yaw:0},travelled=0;
 for(let i=0;i<duration*fps;i++){
  const frame=frameTime(elapsed),next=moveDrivenVehicle(pose,{speed,dt:frame.dt,elapsed:frame.elapsed,type,spec,surface,wheelbase:spec.wheelbase});
  assert(Math.abs(next.actualSpeed*3.6-Math.abs(kmh))<1e-6,`${type}/${design||''} ${fps} FPS speedometer equals travelled metres per real second`);
  travelled+=Math.abs(next.distance);pose=next;
 }
 assert(Math.abs(travelled-Math.abs(speed)*duration)<1e-6);
 assert(Math.abs(pose.z-speed*duration)<1e-6,'Displayed 80 km/h covers 266.67 metres in 12 real seconds at every tested frame rate');checks++;
}
const blocked=createDrivingSurface([{kind:'primary',width:24,pts:[[0,0],[0,1000]]}],[{forbidsVehicles:(x,z)=>z>=20&&z<=20.2}]);
const stopped=moveDrivenVehicle({x:0,y:.264,z:15,yaw:0},{speed:80/3.6,dt:.25,elapsed:.25,type:'car',surface:blocked});
assert.equal(stopped.speed,0);assert(stopped.z<20-VEHICLES.car.length/2,'Swept footprint cannot tunnel through a thin obstruction at low FPS');assert(Math.abs(stopped.actualSpeed-(stopped.z-15)/.25)<1e-9,'Partial blocked travel produces a measured speed');
const stall=frameTime(2),recovered=moveDrivenVehicle({x:0,y:.264,z:0,yaw:0},{speed:80/3.6,dt:stall.dt,elapsed:stall.elapsed,type:'car',surface});
assert(recovered.z<6,'A multi-second browser stall never teleports a moving vehicle');assert(Math.abs(recovered.actualSpeed-recovered.z/2)<1e-9,'A recovery frame never reports theoretical speed as actual wall-clock motion');
const slow=frameTime(.1,.25),motion=moveDrivenVehicle({x:0,y:.264,z:0,yaw:0},{speed:80/3.6,dt:slow.dt,elapsed:slow.elapsed,type:'car',surface});assert(Math.abs(motion.actualSpeed*3.6-20)<1e-6,'Accident slow motion also reports actual visible movement');
console.log(`Speed/distance passed: ${checks} full-speed/reverse runs across 10–144 FPS, all car designs, bikes, scooters and rickshaw; measured metres, blocked travel, stall recovery and accident slow motion.`);
