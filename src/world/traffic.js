import * as THREE from 'three';
import { createTrafficSimulation,roadPose } from './traffic-routes.js';
import { createVehicleModel } from './vehicle-models.js';
import {damageVehicle} from './vehicle-damage.js';
import {overlaps} from './collision.js';
import {createDrivingSurface} from './driving.js';
import {createVehicleRig,vehiclePartMatrix} from './vehicle-rig.js';
import {createVehicleMotion,advanceVehicleMotion} from './vehicle-motion.js';

export function createTraffic(scene,map,{count=40,zones=[]}={}) {
  const simulation=createTrafficSimulation(map,zones,{count}),surface=createDrivingSurface(map.roads,zones);
  const palette=[0xe8e5db,0xa6b0b6,0x374b5c,0x743c36,0x33586d,0x565c60,0x242a2b,0xb6aea0];
  const models=new Map(),entries=new Map();
  const hidden=new THREE.Matrix4().makeScale(0,0,0);
  const designFor=v=>v.type==='bike'?(Math.floor(v.id/4)%2?'roadster':'commuter'):v.type==='scooter'?(Math.floor(v.id/4)%2?'classic':'activa'):null;
  const modelKey=v=>`${v.type}:${designFor(v)||''}`;
  for(const key of new Set(simulation.vehicles.map(modelKey))) {
    const members=simulation.vehicles.filter(v=>modelKey(v)===key),type=members[0].type,model=createVehicleModel(type,{design:designFor(members[0]),detail:'traffic'}),instances=[];
    for(const part of model.parts) {
      const mesh=new THREE.InstancedMesh(part.geometry,part.material,members.length);
      mesh.name=`Road traffic ${type}`;mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
      mesh.userData.paint=part.paint;mesh.userData.part=part;
      mesh.userData.paintSlots=[];
      members.forEach((vehicle,i)=>{mesh.setMatrixAt(i,hidden);if(part.paint)mesh.setColorAt(i,new THREE.Color(type==='auto'?0x2f7a3c:type==='bus'?0xd6a21e:palette[vehicle.id%palette.length]));});
      scene.add(mesh);instances.push(mesh);
    }
    members.forEach((v,i)=>entries.set(v.id,{i,instances,motion:createVehicleMotion(),previous:null}));models.set(key,model);
  }
  const instanceMeshes=[...new Set([...entries.values()].flatMap(e=>e.instances))];
  const grade=new THREE.Euler(0,0,0,'YXZ');
  const matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion(),position=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),scale=new THREE.Vector3(1,1,1);
  const partTransform=new THREE.Matrix4(),instanceTransform=new THREE.Matrix4();
  const instanceColor=new THREE.Color();
  function update(dt,center,options) {
    simulation.update(dt,center,options);
    for(const v of simulation.vehicles){
      const entry=entries.get(v.id),previous=entry.previous;
      if(v.pose&&previous&&dt>0){
        const dx=v.pose.x-previous.x,dz=v.pose.z-previous.z,travel=dx*Math.sin(v.pose.yaw)+dz*Math.cos(v.pose.yaw);
        if(Math.hypot(dx,dz)<8){
          const yaw=Math.atan2(Math.sin(v.pose.yaw-previous.yaw),Math.cos(v.pose.yaw-previous.yaw)),wheelbase=v.wheelbase||(['bike','scooter'].includes(v.type)?1.29:v.type==='auto'?1.74:6.6);
          const steer=Math.abs(travel)>.001?Math.max(-.6,Math.min(.6,Math.atan(wheelbase*yaw/travel))):entry.motion.steer;
          advanceVehicleMotion(entry.motion,{dt,distance:travel,speed:travel/dt,steer,type:v.type,wheelbase});
        }
      }
      entry.previous=v.pose?{...v.pose}:null;
    }
    if(!options?.deferRender)render();
  }
  function render() {
    // Zero-scale instances still execute their vertex shaders. Compact only
    // visible traffic into the GPU buffers, then set the actual draw count.
    for(const mesh of instanceMeshes){mesh.count=0;mesh.visible=false;}
    for(const v of simulation.vehicles) {
      const {instances,motion}=entries.get(v.id);
      if(v.damageRoot&&(!v.pose||(v.damageLast&&Math.hypot(v.pose.x-v.damageLast.x,v.pose.z-v.damageLast.z)>25))){scene.remove(v.damageRoot);v.damageRoot.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});v.damageRoot=null;}
      if(v.pose&&v.damageRoot){v.damageRoot.position.set(v.pose.x,v.pose.y,v.pose.z);v.damageRoot.rotation.y=v.pose.yaw;v.damageRoot.rotation.z=v.crashTime>20?Math.sin(v.crashTime*35)*.025*Math.min(1,(v.crashTime-20)/4):0;v.damageLast={...v.pose};continue;}
      else if(v.pose){position.set(v.pose.x,v.pose.y,v.pose.z);grade.set(v.pose.pitch||0,v.pose.yaw,['bike','scooter'].includes(v.type)?motion.roll:0);rotation.setFromEuler(grade);matrix.compose(position,rotation,scale);}
      else continue;
      const damaged=(v.crashTime||0)>0;
      const slot=instances[0].count;
      for(const mesh of instances){mesh.setMatrixAt(slot,instanceTransform.multiplyMatrices(matrix,vehiclePartMatrix(mesh.userData.part,motion,partTransform)));mesh.count=slot+1;mesh.visible=true;
        if(mesh.userData.paint){const color=damaged?0x59534e:v.type==='auto'?0x2f7a3c:v.type==='bus'?0xd6a21e:palette[v.id%palette.length];if(mesh.userData.paintSlots[slot]!==color){mesh.setColorAt(slot,instanceColor.setHex(color));mesh.instanceColor.needsUpdate=true;mesh.userData.paintSlots[slot]=color;}}
      }
    }
    for(const mesh of instanceMeshes)if(mesh.count)mesh.instanceMatrix.needsUpdate=true;
  }
  return {update,render,
    recover(id){const v=simulation.vehicles.find(v=>v.id===id);if(!v?.pose)return;
      // Stay visible, straighten back into the lane, then pull away gently.
      v.departure={from:{...v.pose},t:0};v.crashMotion=null;v.crashTime=0;v.resumeOnExpiry=false;v.speed=0;v.departureSlow=3;
    },
    hold(id,seconds=24){const v=simulation.vehicles.find(v=>v.id===id);if(v){v.crashTime=seconds;v.resumeOnExpiry=true;v.speed=0;}},
    impact(id,hit){const v=simulation.vehicles.find(v=>v.id===id);if(!v?.pose)return;
      const from={...v.pose},dx=from.x-hit.x,dz=from.z-hit.z,len=Math.hypot(dx,dz)||1;
      let to={...from};
      const sign=(Math.sin(from.yaw)*dz-Math.cos(from.yaw)*dx)>=0?1:-1;
      for(const factor of [1,.65,.3]){
        const distance=Math.min(1.25,.35+hit.speed*.055)*factor,yaw=from.yaw+sign*Math.min(.42,.15+hit.speed*.013)*factor;
        const q=surface.pose(from.x+dx/len*distance,from.z+dz/len*distance,yaw,v.type==='auto'?'auto':v.type==='bike'?'bike':v.type==='scooter'?'scooter':'car',from.y);
        if(q){to={...q};break;}
      }
      v.crashMotion={from,to,t:0};v.resumeOnExpiry=true;
    },
    resume(id,delay=0){const v=simulation.vehicles.find(v=>v.id===id);if(v){v.crashTime=delay;v.resumeOnExpiry=delay>0;v.speed=0;}},
    backAway(id,distance){const v=simulation.vehicles.find(v=>v.id===id);if(!v?.route)return;const s=v.s-v.direction*distance,p=roadPose(v.route,s,v.direction,v,zones);if(p&&!simulation.vehicles.some(o=>o!==v&&o.pose&&overlaps({...p,width:v.width,length:v.length},{...o.pose,width:o.width,length:o.length}))){v.s=s;v.pose=p;}},
    damage(id,severity=1){const v=simulation.vehicles.find(v=>v.id===id);if(!v||v.damageRoot)return;const model=createVehicleModel(v.type,{design:designFor(v),detail:'traffic'}),root=createVehicleRig(model,v.type==='auto'?0x00894e:v.type==='bus'?0xd6a21e:palette[v.id%palette.length]);root.userData.updateMotion(entries.get(v.id).motion);damageVehicle(root,severity);scene.add(root);v.damageRoot=root;v.damageLast=v.pose?{...v.pose}:null;},
    stop(id,pose){const v=simulation.vehicles.find(v=>v.id===id);if(!v)return;v.pose={...pose};v.speed=0;if(!(v.crashTime>0)){v.crashTime=.8;v.resumeOnExpiry=true;}},
    setNight(on){for(const model of models.values())model.setNight(on);},
    get stats(){return {active:simulation.vehicles.filter(v=>v.pose).length,insideCompounds:simulation.vehicles.filter(v=>v.pose&&zones.some(z=>z.forbidsVehicles?.(v.pose.x,v.pose.z,0,v.type,v.pose.y))).length};},
    get vehicles(){return simulation.vehicles;},
  };
}
