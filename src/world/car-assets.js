import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {isMobileDevice} from './device-tier.js';

const sources=new Map();
export const CAR_ASSETS=['premium','sedan','hatch','suv'];
export const CAR_PHYSICS={
 premium:{width:2.16,length:4.71,wheelbase:2.85,frontAxleZ:1.41,rearAxleZ:-1.44},
 sedan:{width:2.12,length:4.96,wheelbase:2.83,frontAxleZ:1.475,rearAxleZ:-1.355},
 hatch:{width:2.05,length:4.14,wheelbase:2.6,frontAxleZ:1.22,rearAxleZ:-1.38},
 suv:{width:2.16,length:4.69,wheelbase:2.75,frontAxleZ:1.385,rearAxleZ:-1.365},
};
export function carRider(type){
 const gt=type==='premium',suv=type==='suv';
 return {pelvis:[-.37,gt?.39:suv?.66:.52,gt?-.91:suv?-.48:-.55],lean:suv?.2:.1,
  gripCenterX:-.37,gripX:.13,barY:gt?.8:suv?1.08:.92,barZ:gt?-.38:suv?.06:-.015,
  foot:[.12,gt?.15:suv?.37:.24,gt?-.3:.05]};
}

export function installCarModel(type,root,detail='ride'){
 root.updateMatrixWorld(true);
 const bounds=new THREE.Box3().setFromObject(root),center=bounds.getCenter(new THREE.Vector3());
 // Mirror the entire interior as well as the shell for right-hand drive.
 const frame=new THREE.Matrix4().makeScale(-1,1,1);
 frame.setPosition(center.x,-bounds.min.y,-center.z);
 const buckets=new Map();
 root.traverse(object=>{
  if(!object.isMesh||!object.visible)return;
  let ancestor=object,axle=null;
  while(ancestor&&ancestor!==root){if(/^wheel_(FL|FR|RL|RR)$/.test(ancestor.name)){axle=ancestor;break;}ancestor=ancestor.parent;}
  let motion=null;
  if(axle){
   const pivot=axle.getWorldPosition(new THREE.Vector3()).applyMatrix4(frame);
   const wheelBounds=new THREE.Box3().setFromObject(axle);
   motion={id:axle.name,center:pivot.toArray(),radius:(wheelBounds.max.y-wheelBounds.min.y)/2,front:/wheel_F/.test(axle.name)};
  }
  if(!motion){let steering=object;while(steering&&steering!==root&&steering.name!=='steering_wheel')steering=steering.parent;
   if(steering?.name==='steering_wheel'){const center=steering.getWorldPosition(new THREE.Vector3()).applyMatrix4(frame),axis=new THREE.Vector3(0,0,1).transformDirection(steering.matrixWorld).transformDirection(frame);motion={id:'steering-wheel',kind:'steering-wheel',center:center.toArray(),axis:axis.toArray()};}
  }
  let geometry=object.geometry.clone();
  for(const [name,attribute] of Object.entries(geometry.attributes)){
   if(!['position','normal','uv'].includes(name)){geometry.deleteAttribute(name);continue;}
   if(attribute.normalized||attribute.isInterleavedBufferAttribute){const data=new Float32Array(attribute.count*attribute.itemSize);for(let i=0;i<attribute.count;i++)for(let j=0;j<attribute.itemSize;j++)data[i*attribute.itemSize+j]=attribute.getComponent(i,j);geometry.setAttribute(name,new THREE.BufferAttribute(data,attribute.itemSize));}
  }
  geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(frame,object.matrixWorld));
  if(geometry.index){const flat=geometry.toNonIndexed();geometry.dispose();geometry=flat;}
  if(!geometry.attributes.uv)geometry.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*2),2));
  // The mirror is baked into geometry, so reverse triangle winding explicitly.
  for(const attribute of Object.values(geometry.attributes))for(let i=0;i<attribute.count;i+=3)for(let j=0;j<attribute.itemSize;j++){const a=(i+1)*attribute.itemSize+j,b=(i+2)*attribute.itemSize+j,temp=attribute.array[a];attribute.array[a]=attribute.array[b];attribute.array[b]=temp;}
  const material=object.material;
  const key=`${material.uuid}:${motion?.id||'body'}`;
  if(!buckets.has(key))buckets.set(key,{material,motion,geometries:[]});buckets.get(key).geometries.push(geometry);
 });
 const parts=[];
 for(const {material,motion,geometries} of buckets.values()){
  const geometry=mergeGeometries(geometries,false);geometries.forEach(g=>g.dispose());
  parts.push({geometry,material,paint:/^paint(?:_|$)/.test(material.name),motion});
 }
 sources.set(`${type}:${detail}`,parts);
}
export function carModel(type,{detail='ride'}={}){
 const source=sources.get(`${type}:${detail}`)||sources.get(`${type}:traffic`);if(!source)return null;
 const lamps=[];
 const parts=source.map(p=>{
  const material=p.material.clone(),name=material.name;
  if(/light_front|projector/.test(name)){material.emissive.setHex(0xe0edff);lamps.push(material);}
  else if(/light_rear|lamp_red/.test(name)){material.emissive.setHex(0xe81812);lamps.push(material);}
  if(name==='glass'){material.transparent=true;material.opacity=.48;material.depthWrite=false;material.roughness=.12;}
  return {...p,geometry:p.geometry.clone(),material};
 });
 return{parts,rider:carRider(type),physics:CAR_PHYSICS[type],setNight(on){for(const material of lamps)material.emissiveIntensity=on?1.5:.06;}};
}
export async function preloadCarModels(loader,renderer){
 await Promise.all(CAR_ASSETS.flatMap(type=>(isMobileDevice()?['traffic']:['ride','traffic']).map(async detail=>{
  const gltf=await loader.loadAsync(`/models/vehicles/${type}-${detail}.glb`);
  gltf.scene.traverse(o=>{for(const m of [].concat(o.material||[]))if(m.map)m.map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());});
  installCarModel(type,gltf.scene,detail);
 })));
}
