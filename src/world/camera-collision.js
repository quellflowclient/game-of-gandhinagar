import * as THREE from 'three';

// Protect the lens as well as its centre. A single ray lets the near plane
// clip corners when the player rotates close to a wall.
export function createCameraCollision(obstacles) {
  const ray=new THREE.Raycaster(),direction=new THREE.Vector3(),right=new THREE.Vector3(),up=new THREE.Vector3(),start=new THREE.Vector3();
  return (anchor,desired)=>{
    direction.copy(desired).sub(anchor);const length=direction.length();
    if(length<.001||!obstacles.length)return desired;
    direction.normalize();right.crossVectors(direction,new THREE.Vector3(0,1,0)).normalize();up.crossVectors(right,direction).normalize();
    let safe=length;
    for(const [x,y] of [[0,0],[-.22,0],[.22,0],[0,-.22],[0,.22]]){
      start.copy(anchor).addScaledVector(right,x).addScaledVector(up,y);
      ray.set(start,direction);ray.far=length+.25;
      const hit=ray.intersectObjects(obstacles,false)[0];
      if(hit)safe=Math.min(safe,Math.max(.04,hit.distance-.28));
    }
    return desired.copy(anchor).addScaledVector(direction,safe);
  };
}
