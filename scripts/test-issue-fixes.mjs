import assert from 'node:assert/strict';
import './load-parking-test-assets.mjs';
import fs from 'node:fs';
import * as THREE from 'three';
import {buildLdrp} from '../src/world/sites/ldrp.js';
import {buildSwarnim} from '../src/world/sites/swarnim.js';
import {createLiveMap} from '../src/world/live-map.js';
import {alignMetroRoads} from '../src/world/metro-road-clearance.js';
import {buildMetro} from '../src/world/metro.js';
import {buildMetroGarden} from '../src/world/metro-garden.js';
import {createNavigation} from '../src/world/navigation.js';
import {createDrivingSurface} from '../src/world/driving.js';
import {createCameraCollision} from '../src/world/camera-collision.js';
import {placePos,placeById} from '../src/data/places.js';
import {marketPoint,MARKET_SHOPS,shopPoint,toMarket} from '../src/world/sites/ldrp-market-layout.js';
import {CAMPUS_BOUNDARY,INSIDE_PARKING,pointIn,PHOTO_YAW} from '../src/world/sites/ldrp-reference.js';
import {fromCivic,toCivic,applySwarnimRoads,underpassLaneV,UNDERPASS_ID,UNDERPASS_IDS,UNDERPASS,GUNDERPASS_ID,GUNDERPASS_IDS,GUNDERPASS,UNDERPASS_FRONTAGE_IDS,SURFACE_SIDE_ROAD_IDS,underpassHeight} from '../src/world/swarnim-layout.js';
import {applyGameContent} from '../src/systems/apply-game-content.js';
import {defaultContent,migrateSceneContent} from '../src/systems/game-content.js';
import {segDist} from '../src/world/sites/kit.js';
import {insideWithMargin} from '../src/world/geographic-polygons.js';
import {prepareTrafficRoutes,roadPose} from '../src/world/traffic-routes.js';

const noop=()=>{};globalThis.matchMedia=()=>({matches:false});
globalThis.document={createElement(){const canvas={width:1,height:1};const context=new Proxy({canvas,createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop}),measureText:t=>({width:String(t).length*8}),createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(o,k)=>k in o?o[k]:noop});canvas.getContext=()=>context;return canvas;}};
const legacy=defaultContent();Object.assign(legacy.stalls.find(s=>s.id==='ajit'),{u:28,v:-21});assert.equal(migrateSceneContent(legacy).stalls.find(s=>s.id==='ajit').u,55);
applyGameContent();
const map=alignMetroRoads(createLiveMap(JSON.parse(fs.readFileSync(new URL('../public/data/gandhinagar-map.json',import.meta.url))))),scene=new THREE.Scene(),origin=placePos(placeById('ldrp'));
const ldrp=buildLdrp(scene,map,origin),campus=ldrp.campus,metro=buildMetro(scene,map,{lowEnd:true});campus.entry.allowed=true;
campus.decorateMetroPiers(metro.piers);
assert(campus.pillarMarkings.length>=2,'All actual campus piers get centred paint');
for(const p of campus.pillarMarkings){assert(metro.piers.some(q=>Math.hypot(p.x-q[0],p.z-q[1])<.001));const q=campus.frame.toLocal(p.x,p.z);assert(pointIn(q.u,q.v,CAMPUS_BOUNDARY));assert(p.y>campus.groundHeight(p.x,p.z));}
const zones=[ldrp.zone,...ldrp.extraZones],nav=createNavigation(zones,{roads:map.roads}),drive=createDrivingSurface(map.roads,zones);
// Thin compound walls must block the capsule before its centre is inside.
let shells=0;
for(let i=0;i<CAMPUS_BOUNDARY.length;i++){
 const a=CAMPUS_BOUNDARY[i],b=CAMPUS_BOUNDARY[(i+1)%CAMPUS_BOUNDARY.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
 if(len<5)continue;const u=(a[0]+b[0])/2,v=(a[1]+b[1])/2;
 if(Math.hypot(u,v)<15)continue;
 for(const side of [-1,1]){const p=campus.frame.toWorld(u-(b[1]-a[1])/len*.3*side,v+(b[0]-a[0])/len*.3*side);assert.equal(nav.surface(p.x,p.z,0,.38,Infinity),undefined,'Wall blocks from either side');shells++;}
}
const ajit=MARKET_SHOPS.find(s=>s.id==='ajit'),approach=marketPoint(origin,...shopPoint(ajit,0,4));
assert.equal(ajit.u,55,'Ajit occupies the white-marked space beside his old plot');assert(Math.abs(ajit.v+21)<.01);assert.equal(ajit.yaw,0);
for(const [u,v] of [[0,0],...[[ -7,-10],[7,-10],[7,5],[-7,5]]]){const p=marketPoint(origin,...shopPoint(ajit,u,v));assert(!campus.zone.contains(p.x,p.z),'Ajit and his customers stay outside the college wall');}assert(nav.surface(approach.x,approach.z,.33)!==undefined,'Ajit has an open public approach');
const inside=campus.parking.find(l=>l.inside),free=inside.slots.filter(s=>!s.occupied);assert(free.length>=3);
const aisleV=Math.max(...INSIDE_PARKING.map(p=>p[1]))+.5;
for(const slot of free){assert(drive.pose(slot.x,slot.z,slot.yaw,'bike'),'Bike fits each free bay');const p=campus.frame.toLocal(slot.x,slot.z),exit=campus.frame.toWorld(p.u,p.v+2);assert(nav.surface(exit.x,exit.z,.16)!==undefined,'Bay has room to dismount forward');for(let v=p.v;v<=aisleV;v+=.15){const w=campus.frame.toWorld(p.u,v);assert(drive.pose(w.x,w.z,PHOTO_YAW,'bike'),'Bay connects to the aisle');}}
let rampSamples=0;
for(const ramp of campus.parkingRamps){for(let t=.1;t<1;t+=.1){const a=ramp.poly[0],b=ramp.poly[1],c=ramp.poly[3],u=a[0]+(b[0]-a[0])*t+(c[0]-a[0])*.5,v=a[1]+(b[1]-a[1])*t+(c[1]-a[1])*.5,w=campus.frame.toWorld(u,v),height=ramp.height(u,v);const y=nav.surface(w.x,w.z,height,.52,.18);assert(y!==undefined&&Math.abs(y-height-.008)<.025,'Cycle follows rendered ramp height');rampSamples++;}}
assert(rampSamples>20);
for(const driveway of campus.driveways){let checked=0;for(let d=-.3;d<=3.3;d+=.08){const u=driveway.roadEdge[0]+driveway.normal[0]*d,v=driveway.roadEdge[1]+driveway.normal[1]*d,p=campus.frame.toWorld(u,v),h=driveway.height(u,v);if(campus.zone.contains(p.x,p.z))continue;const y=nav.surface(p.x,p.z,h,.52,.18);assert(y!==undefined&&Math.abs(y-h-.008)<.03,`Cycle driveway d=${d} h=${h} y=${y} zone=${zones.find(z=>z.contains(p.x,p.z))?.id} u=${u} v=${v}`);checked++;}assert(checked>15);const start=campus.frame.toWorld(driveway.roadEdge[0]-driveway.normal[0]*.3,driveway.roadEdge[1]-driveway.normal[1]*.3),end=campus.frame.toWorld(driveway.roadEdge[0]+driveway.normal[0]*3.3,driveway.roadEdge[1]+driveway.normal[1]*3.3);const rider={...start,y:nav.surface(start.x,start.z,.25,.52,Infinity)};nav.move(rider,end.x-start.x,end.z-start.z,.52);assert(Math.hypot(rider.x-end.x,rider.z-end.z)<.05,'Cycle enters parking through the sloped driveway');nav.move(rider,start.x-end.x,start.z-end.z,.52);assert(Math.hypot(rider.x-start.x,rider.z-start.z)<.05,'Cycle exits parking through the same driveway');}


const crossing=map.roads.find(r=>r.id==='ldrp-median-crossover');assert(crossing);
for(let v=-12;v<=12;v+=.2){const p=marketPoint(origin,-110.5,v);assert(drive.pose(p.x,p.z,Math.PI*5/6,'bike'),'Divider gap is fully drivable asphalt');}
const park=buildSwarnim(scene,map,placePos(placeById('swarnim'))),parkNav=createNavigation([park.zone],{roads:map.roads}),parkDrive=createDrivingSurface(map.roads,[park.zone]);
assert.equal(park.plots.length,1);for(const source of map.parks.filter(p=>p.pts.some(([x,z])=>park.zone.contains(x,z))))if(source.id&&[62548014,337381924,337381923,338493096].includes(source.id))assert(park.zone.clearing.replacesParkPolygon(source),'Authored lawn replaces the source park layer');assert.equal(park.counts.playAreas,2);assert.equal(park.counts.gyms,2);assert(park.details.activityAreas[0].civic[0]*park.details.activityAreas[1].civic[0]<0);assert(Math.abs(park.details.activityAreas[0].civic[1]-park.details.activityAreas[1].civic[1])>500);assert(park.counts.mounds>=3);assert(park.counts.fencePanels>500);
for(let v=745;v<2870;v+=.5){const p=fromCivic(5,v);assert(park.zone.contains(p.x,p.z));assert(parkNav.surface(p.x,p.z,.133)!==undefined,`Continuous garden walk at ${v}`);}
for(const area of park.details.activityAreas){const c=Math.cos(area.yaw),s=Math.sin(area.yaw);for(let x=-8;x<=8;x++)for(let z=-14;z<=14;z++){const u=area.u+x*c+z*s,v=area.v-x*s+z*c;for(const path of park.paths)for(let i=1;i<path.pts.length;i++){const a=path.pts[i-1],b=path.pts[i],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((u-a[0])*dx+(v-a[1])*dz)/(dx*dx+dz*dz||1)));assert(Math.hypot(u-a[0]-t*dx,v-a[1]-t*dz)>path.width/2+.65,'Whole gym/play pad clears every path');}}}
park.group.updateMatrixWorld(true);
const border=park.border,length=([a,b])=>Math.hypot(b[0]-a[0],b[1]-a[1]),perimeter=border.ring.reduce((sum,a,i)=>sum+length([a,border.ring[(i+1)%border.ring.length]]),0);
assert(Math.abs(border.runs.reduce((s,r)=>s+length(r),0)+border.gates.reduce((s,g)=>s+g.width,0)-perimeter)<.001,'Net covers the complete perimeter except its exact gate openings');
assert(border.gates.length>=6);
for(const gate of border.gates){const dx=(gate.b[0]-gate.a[0])/gate.width,dz=(gate.b[1]-gate.a[1])/gate.width,from=park.frame.toWorld(gate.centre[0]-dz*2,gate.centre[1]+dx*2),to=park.frame.toWorld(gate.centre[0]+dz*2,gate.centre[1]-dx*2),p={...from,y:.133};parkNav.move(p,to.x-from.x,to.z-from.z,.38);assert(Math.hypot(p.x-to.x,p.z-to.z)<.05,'Every garden gate stays open for walking');}
for(const [a,b]of border.runs){const len=length([a,b]);for(let d=.2;d<len;d+=2){const t=d/len,u=a[0]+(b[0]-a[0])*t,v=a[1]+(b[1]-a[1])*t,p=park.frame.toWorld(u,v);assert.equal(parkNav.surface(p.x,p.z,.133),undefined,'Net border physically blocks walking through a panel');for(const area of park.details.activityAreas)for(const tree of area.screenTrees)assert(Math.hypot(u-tree.point[0],v-tree.point[1])>tree.radius+.3,'Fence panels clear the gym tree canopies');for(const path of park.paths)for(let i=1;i<path.pts.length;i++)assert(segDist(u,v,path.pts[i-1],path.pts[i])>path.width/2+.15,'Fence mesh never cuts across a walking path');}}
for(const area of park.details.activityAreas)assert(area.screenPoly.every(p=>insideWithMargin(...p,border.ring,1.4)),'The whole gym and tree belt fit inside the net boundary');
assert(park.counts.screenTrees>=180,'Both gym pockets have dense double rows of trees');
for(const area of park.details.activityAreas){
 const c=Math.cos(area.yaw),s=Math.sin(area.yaw),at=(x,z)=>park.frame.toWorld(area.u+x*c+z*s,area.v-x*s+z*c),entry=area.entrance;
 for(const tree of area.screenTrees){const p=park.frame.toWorld(...tree.point);assert(park.zone.contains(p.x,p.z),'Tree screen stays inside the garden');for(const path of park.paths)for(let i=1;i<path.pts.length;i++){const a=path.pts[i-1],b=path.pts[i],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((tree.point[0]-a[0])*dx+(tree.point[1]-a[1])*dz)/(dx*dx+dz*dz||1)));assert(Math.hypot(tree.point[0]-a[0]-t*dx,tree.point[1]-a[1]-t*dz)>tree.radius+path.width/2+.3,'Tree canopies clear the walking paths');}}
 for(const offset of [-1,0,1]){
  const start=park.frame.toWorld(entry.outer[0]+offset*s,entry.outer[1]+offset*c),end=park.frame.toWorld(entry.inner[0]+offset*s,entry.inner[1]+offset*c),p={...start,y:.133};
  parkNav.move(p,end.x-start.x,end.z-start.z,.38);assert(Math.hypot(p.x-end.x,p.z-end.z)<.05,'The entrance admits pedestrians across its width');
  parkNav.move(p,start.x-end.x,start.z-end.z,.38);assert(Math.hypot(p.x-start.x,p.z-start.z)<.05,'The same opening allows an unobstructed exit');
 }
 for(const side of [-1,1])for(const z of [-10,0,10]){
  if(side===entry.side&&Math.abs(z-entry.z)<3)continue;
  const a=at(side*16,z),b=at(0,z),origin=new THREE.Vector3(a.x,1.65,a.z),direction=new THREE.Vector3(b.x-a.x,0,b.z-a.z).normalize(),hit=new THREE.Raycaster(origin,direction,0,12).intersectObject(park.group,true)[0];assert(hit&&hit.distance<8,'Foliage hides the gym at eye level from both side edges');
  const q=at(side*9.75,z);assert.equal(parkNav.surface(q.x,q.z,.073),undefined,'Walking through the planted belt is blocked');
 }
 for(const side of [-1,1])for(const x of [-5,0,5]){const a=at(x,side*23),b=at(x,0),origin=new THREE.Vector3(a.x,1.65,a.z),direction=new THREE.Vector3(b.x-a.x,0,b.z-a.z).normalize();assert(new THREE.Raycaster(origin,direction,0,10).intersectObject(park.group,true).length,'Foliage hides the gym at both end edges');}
}
for(const id of UNDERPASS_FRONTAGE_IDS)assert(!map.roads.some(r=>r.id===id),'No duplicate surface frontage over the black-marked tunnel');
for(const id of SURFACE_SIDE_ROAD_IDS){const road=map.roads.find(r=>r.id===id);assert(road&&!road.underpass,'Red-marked side roads remain on the surface');}
for(const u of [-56.1,80.1]){const p=fromCivic(u,1782),top=parkDrive.pose(p.x,p.z,1.04,'car',.25),bottom=parkDrive.pose(p.x,p.z,1.04+Math.PI/2,'car',-5.7);assert(top&&top.y>.2,'Traffic stays on the red bridge');assert(bottom&&bottom.y<-5,'Traffic stays in the black tunnel below');assert(parkNav.surface(p.x,p.z,.25)>.2);assert(parkNav.surface(p.x,p.z,-5.7)<-5);}
console.log('Gym lawns',park.details.activityAreas.map(p=>({civic:p.civic,yaw:p.yaw})));
for(const id of [...UNDERPASS_IDS,...GUNDERPASS_IDS]){const road=map.roads.find(r=>r.id===id);assert(road?.underpass,'Every carriageway of both crossings belongs to the underground bores');assert.equal(road.sidewalkSides.length,0);for(let i=1;i<road.pts.length;i++){const p=road.pts[i],q=toCivic(...p);if(Math.abs(q.u)>200)continue;const prev=road.pts[i-1],yaw=Math.atan2(p[0]-prev[0],p[1]-prev[1]),expected=underpassHeight(...p),pose=parkDrive.pose(...p,yaw,'car',expected);assert(pose&&Math.abs(pose.y-expected)<.03,`Carriageway ${id} follows the trench at u=${q.u.toFixed(1)}`);}}
assert(UNDERPASS.roofTop<-.05,'The tunnel roof is buried below the city ground, avoiding an exposed slab');
assert(GUNDERPASS.roofTop<-.05,'The G Road tunnel roof is buried below the city ground too');
const underpass=map.roads.find(r=>r.id===UNDERPASS_ID);assert(underpass.underpass);
assert.equal(park.zone.underpass.portals.length,4,'Both crossings have two portals each');
for(const [key,ids] of [['gh',UNDERPASS_IDS],['g',GUNDERPASS_IDS]]){
 const portalSet=park.zone.underpass.portals.filter(p=>p.trench===key);assert.equal(portalSet.length,2,`${key} underpass has two portals`);
 assert(portalSet.every(p=>p.openings.length===2&&p.openings.every(o=>ids.has(o.roadId)&&o.clearHeight>4.6)),`${key} portals contain two openings with bus clearance`);
}
const tunnelMeshes=[];park.group.traverse(o=>{if(o.isMesh&&o.userData.cameraSolid)tunnelMeshes.push(o);});
const tunnelCamera=createCameraCollision(tunnelMeshes),routes=prepareTrafficRoutes(map).filter(r=>UNDERPASS_IDS.has(r.id)||GUNDERPASS_IDS.has(r.id));
for(const id of [...UNDERPASS_IDS,...GUNDERPASS_IDS]){
 const road=map.roads.find(r=>r.id===id);assert.deepEqual(applySwarnimRoads([road])[0].pts,road.pts,'Reapplying the map does not drift the tunnel alignment');
 for(let u=-205;u<=229;u+=2)for(const offset of [-2,0,2])for(const type of ['car','bike','auto']){const w=fromCivic(u,underpassLaneV(id)+offset),h=underpassHeight(w.x,w.z),pose=parkDrive.pose(w.x,w.z,1.04+Math.PI/2,type,h);assert(pose&&Math.abs(pose.y-h)<.03,`Both lanes carry ${type} through the bore and its ramps`);}
 const route=routes.find(r=>r.id===id);for(let s=20;s<route.length-20;s+=2){const pose=roadPose(route,s,1,{type:'bus',id:2,width:2.45,length:10.8},[park.zone]);assert(pose,'Buses fit the complete aligned road, divider and retaining walls');}
 const w=fromCivic(0,underpassLaneV(id)),floor=underpassHeight(w.x,w.z),hit=new THREE.Raycaster(new THREE.Vector3(w.x,floor+2,w.z),new THREE.Vector3(0,1,0),0,6).intersectObjects(tunnelMeshes,false)[0];assert(hit&&hit.point.y>floor+4.6&&hit.point.y<0,'Each bore has a solid roof with sufficient clearance');
}
for(const t of [UNDERPASS,GUNDERPASS])for(const u of [-180,-66,-56,0,80,90,200]){
 const median=fromCivic(u,t.centreV),floor=underpassHeight(median.x,median.z);assert.equal(parkDrive.pose(median.x,median.z,1.04+Math.PI/2,'car',floor),null,'A car cannot cross the median or jump to the road above');assert.equal(parkNav.surface(median.x,median.z,floor),undefined,'Pedestrians cannot pass through the central divider and pier');
 for(const side of [-1,1]){const wall=fromCivic(u,t.centreV+side*(t.halfWidth-.1));assert.equal(parkNav.surface(wall.x,wall.z,floor),undefined,'Retaining walls block both sides of the capsule');const walk=fromCivic(u,t.centreV+side*10.5);assert(Math.abs(parkNav.surface(walk.x,walk.z,floor+.188)-(floor+.188))<.02,'Walking ledges match the rendered surface');assert.equal(parkDrive.pose(walk.x,walk.z,1.04+Math.PI/2,'bike',floor+.18),null,'Vehicles cannot drive on the tunnel walking ledges');}
}
for(const [t,westId,eastId] of [[UNDERPASS,UNDERPASS_ID,326048215],[GUNDERPASS,GUNDERPASS_ID,386748566]])for(const u of [-64,0,88]){const a=fromCivic(u,underpassLaneV(eastId)),b=fromCivic(u,underpassLaneV(westId)),anchor=new THREE.Vector3(a.x,-4,a.z),wanted=new THREE.Vector3(b.x,-4,b.z);tunnelCamera(anchor,wanted);const q=toCivic(wanted.x,wanted.z);assert(q.v<t.centreV-t.pierWidth/2,'The camera cannot rotate through the central support wall');}
for(let u=-190;u<=210;u+=1){const p=fromCivic(u,1782),yaw=1.04+Math.PI/2;assert(parkDrive.pose(p.x,p.z,yaw,'car',underpassHeight(p.x,p.z)),`Car passes below garden at ${u}`);
 const g=fromCivic(u,underpassLaneV(GUNDERPASS_ID)),gy=underpassHeight(g.x,g.z);assert(parkDrive.pose(g.x,g.z,yaw,'car',gy),`Car passes below the garden on G Road at ${u}`);}
const below=fromCivic(5,1782);assert(parkNav.surface(below.x,below.z,-5.7)<-5);assert(parkNav.surface(below.x,below.z,.13)>0);
const belowG=fromCivic(5,underpassLaneV(GUNDERPASS_ID));assert(parkNav.surface(belowG.x,belowG.z,-5.7)<-5,'G Road bore floor carries the car below the garden');assert(parkNav.surface(belowG.x,belowG.z,.13)>0,'The G Road lawn stays intact above the bore');
assert(park.zone.seatAt({...fromCivic(-15,1840),y:.073},0)?.kind==='ground');assert(park.seats.length>10);
for(const seat of park.seats.slice(0,10)){const front={x:seat.x+Math.sin(seat.yaw)*1.2,z:seat.z+Math.cos(seat.yaw)*1.2,y:.073};assert.equal(park.zone.seatAt(front,0)?.kind,'bench');}
// Rotate around a solid building; the camera lens must never pass its face.
const building=new THREE.Mesh(new THREE.BoxGeometry(6,10,6),new THREE.MeshBasicMaterial());building.position.set(0,5,-5);building.updateMatrixWorld(true);const constrain=createCameraCollision([building]),anchor=new THREE.Vector3(0,1.6,0);
for(let a=-Math.PI;a<Math.PI;a+=.025){const wanted=new THREE.Vector3(Math.sin(a)*8,2,Math.cos(a)*8);constrain(anchor,wanted);assert(!(Math.abs(wanted.x)<3&&wanted.z<-2&&wanted.z>-8),'Orbit camera stays outside buildings');}
console.log(`Issue regressions passed: ${shells} wall sides, ${free.length} parking exits, actual pillar markings, Ajit approach, asphalt crossover, continuous garden, underpass vehicles, benches/grass, opposite play/gym pockets, hills and camera orbit.`);
