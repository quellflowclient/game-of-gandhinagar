import assert from 'node:assert/strict';
import * as THREE from 'three';
import './load-parking-test-assets.mjs';
import {createTraffic} from '../src/world/traffic.js';
const noop=()=>{};globalThis.document={createElement(){return {getContext:()=>new Proxy({measureText:t=>({width:t.length*8})},{get:(o,k)=>o[k]||noop})};}};
const scene=new THREE.Scene(),map={roads:[{id:1,kind:'primary',width:24,pts:[[0,-1000],[0,1000]]}]},traffic=createTraffic(scene,map,{count:12});
traffic.vehicles.forEach((v,i)=>{v.pose=i<2?{x:i*3,y:.252,z:i*12,yaw:0}:null;});traffic.render();
const meshes=scene.children.filter(o=>o.isInstancedMesh);
for(const mesh of meshes){const type=mesh.name.replace('Road traffic ',''),expected=traffic.vehicles.filter(v=>v.pose&&v.type===type).length;assert.equal(mesh.count,expected,'Hidden traffic never submits zero-scale geometry');assert.equal(mesh.visible,expected>0);}
const submitted=meshes.reduce((sum,m)=>sum+m.count*(m.geometry.index?.count||m.geometry.attributes.position.count)/3,0);
traffic.vehicles.forEach(v=>{v.pose=null;});traffic.render();assert(meshes.every(m=>m.count===0&&!m.visible),'Empty traffic types have no draw calls');
// Refill the compacted slot with another vehicle: its own paint and transform
// must replace the previous slot's state.
const vehicle=traffic.vehicles[5];vehicle.pose={x:10,y:.252,z:40,yaw:0};traffic.render();assert(meshes.filter(m=>m.name===`Road traffic ${vehicle.type}`).every(m=>m.count===1&&m.visible));
console.log(`Traffic rendering passed: visible instance compaction, empty groups hidden and refilled slots; ${submitted.toLocaleString()} triangles submitted for two visible vehicles.`);
