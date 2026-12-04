import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createStreetlightLayout} from '../src/world/streetlight-layout.js';
import {roadClearance,alignMetroRoads} from '../src/world/metro-road-clearance.js';
import {createLiveMap} from '../src/world/live-map.js';
const road={id:1,kind:'primary',width:18,pts:[[0,0],[0,220]],surfaceHeight:.4};
const crossing={id:2,kind:'secondary',width:13,pts:[[-50,70],[50,70]]};
const map={roads:[road,crossing],water:[],parks:[]};
const clearings=[{contains:(x,z)=>z>=95&&z<=120}];
const nearBuilding=(x,z)=>x<0&&z>130&&z<170;
const layout=createStreetlightLayout(map,map.roads,{clearings,nearBuilding});
assert(layout.spots.length>3);
for(const p of layout.spots){assert(roadClearance(map)(p.x,p.z,.4));assert(!clearings[0].contains(p.x,p.z));assert(!nearBuilding(p.x,p.z));if(p.roadId===1)assert.equal(p.y,.5,'Pole bases sit on the raised pavement');}
assert(layout.spots.some(p=>p.x>0&&p.z>130&&p.z<170),'Use the clear opposite kerb beside a building');
const blocked={...map,parks:[{pts:[[-60,-20],[60,-20],[60,240],[-60,240],[-60,-20]]}]};
assert.equal(createStreetlightLayout(blocked).spots.length,0,'Authored gardens keep their own lighting');
const underpass={...road,underpass:true};assert.equal(createStreetlightLayout({roads:[underpass]}).spots.length,0,'No tall poles inside a tunnel');
// Real-map audit, including deduplication across 500 m rendering chunks.
const live=alignMetroRoads(createLiveMap(JSON.parse(fs.readFileSync(new URL('../public/data/gandhinagar-map.json',import.meta.url)))));
const actual=createStreetlightLayout(live),offRoad=roadClearance(live);assert(actual.spots.length>30);
for(let i=0;i<actual.spots.length;i++){const p=actual.spots[i];assert(offRoad(p.x,p.z,.4));assert(Number.isFinite(p.y));for(let j=0;j<i;j++)assert(Math.hypot(p.x-actual.spots[j].x,p.z-actual.spots[j].z)>=9,'No duplicate poles at chunk boundaries');}
console.log(`Streetlight layout passed: ${actual.spots.length} real-map kerb positions, junction clearance, raised bases, site/garden exclusions and alternate-kerb relocation.`);
