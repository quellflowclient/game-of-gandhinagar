import * as THREE from 'three';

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
  return target.makeTranslation(0,.65,0).multiply(new THREE.Matrix4().makeRotationX(state.pitch||0)).multiply(new THREE.Matrix4().makeRotationZ(state.roll||0)).multiply(new THREE.Matrix4().makeTranslation(0,-.65,0));
 }
 const steer=wheelSteering(motion,state.steer||0,state.wheelbase||2.6);
 if(motion.kind==='steering-wheel')return target.makeTranslation(...motion.center)
  .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...motion.axis),-(state.steer||0)*12))
  .multiply(new THREE.Matrix4().makeTranslation(-motion.center[0],-motion.center[1],-motion.center[2]));
 const pivot=motion.steeringCenter||motion.center,axis=new THREE.Vector3(...(motion.steeringAxis||[0,1,0]));
 target.makeTranslation(...pivot).multiply(new THREE.Matrix4().makeRotationAxis(axis,steer))
  .multiply(new THREE.Matrix4().makeTranslation(-pivot[0],-pivot[1],-pivot[2]));
 if(motion.kind!=='steer')target.multiply(new THREE.Matrix4().makeTranslation(...motion.center))
  .multiply(new THREE.Matrix4().makeRotationX((state.distance||0)/motion.radius))
  .multiply(new THREE.Matrix4().makeTranslation(-motion.center[0],-motion.center[1],-motion.center[2]));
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
