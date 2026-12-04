import * as THREE from 'three';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';

// Protect the lens as well as its centre. A single ray lets the near plane
// clip corners when the player rotates close to a wall.
export function createCameraCollision(obstacles) {
  const ray=new THREE.Raycaster(),direction=new THREE.Vector3(),right=new THREE.Vector3(),up=new THREE.Vector3(),start=new THREE.Vector3();
  const vertical=new THREE.Vector3(0,1,0),hits=[],candidates=[],sweep=new THREE.Box3(),offsets=[[0,0],[-.22,0],[.22,0],[0,-.22],[0,.22]],prepared=new WeakMap();
  ray.firstHitOnly=true;
  const prepare=mesh=>{
    if(prepared.has(mesh))return prepared.get(mesh);
    // Small walls are cheap already. Accelerate only static merged geometry;
    // local-space trees stay valid when a door or its parent moves.
    const geometry=mesh.geometry;
    if(!geometry)return null;
    geometry.computeBoundingBox();const record={matrix:new THREE.Matrix4().copy(mesh.matrixWorld),bounds:geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)};prepared.set(mesh,record);
    if(!mesh.isSkinnedMesh&&!mesh.isInstancedMesh&&(geometry.index?.count||geometry.attributes.position.count)>=900){
      geometry.boundsTree??=new MeshBVH(geometry,{indirect:true});mesh.raycast=acceleratedRaycast;
      if(!geometry.userData.cameraBVH){geometry.userData.cameraBVH=true;geometry.addEventListener('dispose',()=>{geometry.boundsTree=null;});}
    }
    return record;
  };
  obstacles.forEach(prepare);
  return (anchor,desired)=>{
    direction.copy(desired).sub(anchor);const length=direction.length();
    if(length<.001||!obstacles.length)return desired;
    direction.normalize();right.crossVectors(direction,vertical).normalize();up.crossVectors(right,direction).normalize();
    sweep.min.copy(anchor).min(desired).addScalar(-.3);sweep.max.copy(anchor).max(desired).addScalar(.3);candidates.length=0;
    for(const mesh of obstacles){const record=prepare(mesh);if(!record){candidates.push(mesh);continue;}if(!record.matrix.equals(mesh.matrixWorld)){record.matrix.copy(mesh.matrixWorld);record.bounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);}if(record.bounds.intersectsBox(sweep))candidates.push(mesh);}
    let safe=length;
    for(const [x,y] of offsets){
      start.copy(anchor).addScaledVector(right,x).addScaledVector(up,y);
      ray.set(start,direction);ray.far=length+.25;
      hits.length=0;ray.intersectObjects(candidates,false,hits);const hit=hits[0];
      if(hit)safe=Math.min(safe,Math.max(.04,hit.distance-.28));
    }
    return desired.copy(anchor).addScaledVector(direction,safe);
  };
}
