import * as THREE from 'three';
const spinMatrix=new THREE.Matrix4(),bodyMatrix=new THREE.Matrix4(),steerAxis=new THREE.Vector3();
function pivotRotation(matrix,x,y,z){const e=matrix.elements;e[12]=x-e[0]*x-e[4]*y-e[8]*z;e[13]=y-e[1]*x-e[5]*y-e[9]*z;e[14]=z-e[2]*x-e[6]*y-e[10]*z;return matrix;}

// +Z is forward. Positive X axle rotation rolls a tyre forward; steering is
// around Y. Rear wheels never inherit the front steering angle.
export function wheelSteering(motion,angle,wheelbase=2.6){
 if(!motion?.front||Math.abs(angle)<1e-5)return 0;
 const radius=wheelbase/Math.tan(angle);
 return Math.atan(wheelbase/(radius-motion.center[0]));
}
export function vehiclePartMatrix(part,state={},target=new THREE.Matrix4()){
 const motion=part.motion;
 if(!motion){
  if(state.type==='bike'||state.type==='scooter')return target.identity();
  target.makeRotationX(state.pitch||0).multiply(bodyMatrix.makeRotationZ(state.roll||0));return pivotRotation(target,0,.65,0);
 }
 const steer=wheelSteering(motion,state.steer||0,state.wheelbase||2.6);
 if(motion.kind==='steering-wheel')return pivotRotation(target.makeRotationAxis(steerAxis.fromArray(motion.axis),-(state.steer||0)*12),...motion.center);
 const pivot=motion.steeringCenter||motion.center;
 if(motion.steeringAxis)steerAxis.fromArray(motion.steeringAxis);else steerAxis.set(0,1,0);
 pivotRotation(target.makeRotationAxis(steerAxis,steer),...pivot);
 if(motion.kind!=='steer')target.multiply(pivotRotation(spinMatrix.makeRotationX((state.distance||0)/motion.radius),...motion.center));
 return target;
}
export function createVehicleRig(model,color){
 const root=new THREE.Group(),moving=[];
 for(const part of model.parts){
  const mesh=new THREE.Mesh(part.geometry,part.material);
  if(part.paint&&color!=null)part.material.color.setHex(color);
  mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
  mesh.matrixAutoUpdate=false;vehiclePartMatrix(part,{},mesh.matrix);moving.push({mesh,part});
 }
 root.userData.rider=model.rider;
 root.userData.physics=model.physics;
 root.userData.updateMotion=state=>{for(const {mesh,part} of moving){vehiclePartMatrix(part,state,mesh.matrix);mesh.matrixWorldNeedsUpdate=true;}};
 return root;
}
