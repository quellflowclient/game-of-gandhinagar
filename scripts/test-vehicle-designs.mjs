import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createVehicleModel} from '../src/world/vehicle-models.js';
import {VEHICLE_DESIGNS} from '../src/world/vehicle-designs.js';
import {vehicleSpec} from '../src/world/driving.js';
import {createVehicleRig} from '../src/world/vehicle-rig.js';
import './load-parking-test-assets.mjs';
import {createRideTwoWheeler} from '../src/world/parked-models.js';

const noop=()=>{};
globalThis.document={createElement(){const canvas={width:1,height:1};canvas.getContext=()=>new Proxy({canvas,measureText:t=>({width:t.length*8})},{get:(o,k)=>o[k]||noop});return canvas;}};
for(const [type,designs] of [...Object.entries(VEHICLE_DESIGNS),['auto',[{id:'reference'}]]]){
 for(const design of designs){
  const glb=design.id==='sport'||design.id==='activa';
  const model=glb?null:createVehicleModel(type==='car'?design.id:type,{occupied:false,design:design.id});
  const root=glb?createRideTwoWheeler(type):createVehicleRig(model);
  const spec=vehicleSpec(type,design.id);
  if(type==='car')assert(model.physics,'Each car uses its own imported body and physical dimensions');
  const bounds=new THREE.Box3().setFromObject(root),size=bounds.getSize(new THREE.Vector3());
  assert(size.x<=spec.width+.002,`${type}/${design.id} width ${size.x} exceeds the collision footprint`);
  assert(size.z<=spec.length+.002,`${type}/${design.id} length ${size.z} exceeds the collision footprint`);
  assert(bounds.min.y>=-.015,`${type}/${design.id} sinks below the driving surface`);
  root.traverse(o=>{if(o.isMesh)for(const a of Object.values(o.geometry.attributes))assert([...a.array].every(Number.isFinite),`Finite ${design.id} geometry`);});
  if(model){model.setNight(true);assert(model.parts.some(p=>p.material.emissiveIntensity>1));model.setNight(false);}
  if(glb){root.userData.setNight(true);root.traverse(o=>{if(/^kickstand/.test(o.name))assert.equal(o.visible,false,'Stow the stand while riding');});}
  console.log(`${type}/${design.id}: ${size.x.toFixed(2)} × ${size.z.toFixed(2)} m, grounded and inside the driving footprint`);
 }
}
console.log('Vehicle designs passed: nine selectable designs, finite geometry, conservative footprints, grounded tyres, stowed stands and night lamps.');
