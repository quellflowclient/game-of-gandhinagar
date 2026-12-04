import assert from 'node:assert/strict';
import * as THREE from 'three';
import './load-parking-test-assets.mjs';
import {createVehicleModel} from '../src/world/vehicle-models.js';
import {createVehicleMotion,advanceVehicleMotion,steeringAngle} from '../src/world/vehicle-motion.js';
import {vehiclePartMatrix,wheelSteering} from '../src/world/vehicle-rig.js';
import {createRideTwoWheeler} from '../src/world/parked-models.js';
const noop=()=>{};
globalThis.document={createElement(){const canvas={};canvas.getContext=()=>new Proxy({canvas,measureText:t=>({width:t.length*8})},{get:(o,k)=>o[k]||noop});return canvas;}};
const near=(a,b,message)=>assert(Math.abs(a-b)<1e-6,message);
for(const type of ['premium','sedan','hatch','suv','bike','scooter','auto','bus']){
 const model=createVehicleModel(type,{occupied:false}),wheels=[...new Map(model.parts.filter(p=>p.motion&&!p.motion.kind).map(p=>[p.motion.id,p])).values()];
 assert.equal(wheels.length,['bike','scooter'].includes(type)?2:type==='auto'?3:4,`${type}: each tyre has its own axle`);
 for(const part of wheels){
  const {center,radius}=part.motion;
  const mark=new THREE.Vector3(center[0],center[1]+radius,center[2]);
  const oneTurn=vehiclePartMatrix(part,{distance:2*Math.PI*radius}).clone();
  assert(mark.clone().applyMatrix4(oneTurn).distanceTo(mark)<1e-5,`${type}: one circumference is one wheel revolution`);
  const forward=vehiclePartMatrix(part,{distance:.2}),reverse=vehiclePartMatrix(part,{distance:-.2});
  assert(new THREE.Matrix4().multiplyMatrices(forward,reverse).equals(new THREE.Matrix4())||mark.clone().applyMatrix4(forward).applyMatrix4(reverse).distanceTo(mark)<1e-5,`${type}: reversing rolls tyres backwards`);
  near(vehiclePartMatrix(part,{distance:0}).elements[0],1,`${type}: stopped wheels stay still`);
 }
 const rear=wheels.find(p=>!p.motion.front),front=wheels.find(p=>p.motion.front);
 near(wheelSteering(rear.motion,.4,2.6),0,`${type}: rear tyres do not steer`);
 assert(wheelSteering(front.motion,.4,2.6)>0,`${type}: front tyres follow steering`);
}
for(const type of ['bike','scooter','auto','car']){
 assert(Math.abs(steeringAngle(1,22,type))<Math.abs(steeringAngle(1,1,type)),'High-speed turns respect lateral grip');
 const motion=createVehicleMotion();
 for(let i=0;i<60;i++)advanceVehicleMotion(motion,{dt:1/60,distance:5/60,speed:5,steer:.2,type});
 near(motion.distance,5,'Wheel distance follows metres travelled');
 const distance=motion.distance;
 for(let i=0;i<60;i++)advanceVehicleMotion(motion,{dt:1/60,distance:0,speed:0,steer:0,type});
 near(motion.distance,distance,'Stopping never spins tyres');
 if(type==='bike'||type==='scooter'){
  const lean=createVehicleMotion();for(let i=0;i<60;i++)advanceVehicleMotion(lean,{dt:1/60,distance:.1,speed:5,steer:.2,type});assert(lean.roll<0,'A two-wheeler leans into its left turn');
 }
}
for(const type of ['bike','scooter']){
 const root=createRideTwoWheeler(type),front=root.getObjectByName('wheel_F'),fork=root.getObjectByName('fork'),rear=root.getObjectByName('wheel_R');
 const before=[front.quaternion.clone(),fork.quaternion.clone(),rear.quaternion.clone()];
 root.userData.updateMotion({distance:1,steer:.3});
 assert(!front.quaternion.equals(before[0])&&!rear.quaternion.equals(before[2]),'Imported motorcycle and scooter tyres roll');
 assert(!fork.quaternion.equals(before[1]),'Imported forks and handlebars steer');
}
console.log('Vehicle motion passed: independent rolling wheels, correct reverse rotation, front-only steering, grip limits, two-wheeler lean, and animated GLB forks.');
