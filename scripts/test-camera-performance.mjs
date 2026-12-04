import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createCameraCollision} from '../src/world/camera-collision.js';
const geometry=new THREE.PlaneGeometry(200,100,300,200),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),mesh=new THREE.Mesh(geometry,material);mesh.position.z=-5;mesh.updateMatrixWorld(true);
const ray=new THREE.Raycaster(),origin=new THREE.Vector3(0,1.6,0),directions=Array.from({length:100},(_,i)=>new THREE.Vector3(Math.sin(i*.1)*.3,Math.cos(i*.2)*.1,-1).normalize());
const start=performance.now(),expected=directions.map(direction=>{ray.set(origin,direction);return ray.intersectObject(mesh,false)[0].distance;});const plainMs=performance.now()-start;
const constrain=createCameraCollision([mesh]);assert(geometry.boundsTree,'Dense static world meshes get a spatial acceleration tree');
const accelerated=performance.now();for(const [i,direction]of directions.entries()){ray.set(origin,direction);assert(Math.abs(ray.intersectObject(mesh,false)[0].distance-expected[i])<1e-6,'Acceleration preserves exact wall hits');}const bvhMs=performance.now()-accelerated;
for(let i=0;i<120;i++){const target=new THREE.Vector3(Math.sin(i*.1),2,-9);constrain(origin,target);assert(target.z>-5&&target.z<0,'All five lens probes stay on the safe side of the wall');}
// Trees remain in geometry space when an obstacle is moved.
mesh.position.z=-7;mesh.updateMatrixWorld(true);const target=new THREE.Vector3(0,1.6,-12);constrain(origin,target);assert(target.z>-7&&target.z<-6);
geometry.dispose();assert.equal(geometry.boundsTree,null,'Disposed scenes release camera acceleration memory');
console.log(`Camera performance passed: 120,000-triangle wall, 100 matching rays and 120 lens sweeps; baseline ${plainMs.toFixed(1)} ms → accelerated ${bvhMs.toFixed(1)} ms on this CPU.`);
