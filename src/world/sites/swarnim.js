import * as THREE from 'three';
import * as K from './kit.js';
import geography from '../../data/destination-geography.json' with {type:'json'};
import {districtFrame} from '../exploration-areas.js';
import {placePos,placeById} from '../../data/places.js';
import {siteToWorld} from '../mahatma-layout.js';
import {polygonIndex,buildingBlocks,insideWithMargin} from '../geographic-polygons.js';
import {swarnimWorld,underpassAt,underpassOpenAt,underpassHeight,underpassLaneAt,underpassBlocked,underpassWalkHeight,underpassCuts,roadElevation,SURFACE_SIDE_ROAD_IDS,fromCivic} from '../swarnim-layout.js';
import {buildParkDetails,planParkActivityAreas} from './swarnim-details.js';
import {planParkBorder} from './swarnim-border.js';

// Preserve the mapped paths and join the garden sections over the underpass.
export function buildSwarnim(scene,map,origin){
  const f=districtFrame('swarnim'),g=new THREE.Group();g.name='Swarnim Park · Full Central Vista';g.position.set(origin.x,0,origin.z);g.rotation.y=f.yaw;scene.add(g);
  const local=([x,z])=>{const p=f.toLocal(x,z);return [p.u,p.v];};
  const plots=[{id:'continuous-central-vista',pts:swarnimWorld.map(local)}];
  const paths=geography.swarnim.paths.map(p=>({...p,pts:p.pts.map(local),width:p.kind==='pedestrian'?6:3}));
  paths.push({id:'swarnim-continuous-walk',width:4,pts:[732,1200,1700,1850,2360,2630,2875].map(v=>{const p=fromCivic(5,v);return local([p.x,p.z]);})});
  const plotAt=polygonIndex(plots),buildings=map.buildings.map(b=>({...b,pts:b.pts.map(local),holes:(b.holes||[]).map(r=>r.map(local))})),buildingAt=polygonIndex(buildings);
  const inPark=(u,v,margin=0)=>plotAt(u,v).some(p=>insideWithMargin(u,v,p.pts,margin));
  const onPath=(u,v,margin=0)=>paths.some(p=>p.pts.some((b,i)=>i&&K.segDist(u,v,p.pts[i-1],b)<p.width/2+margin));
  const blockedBuilding=(u,v,r)=>buildingAt(u,v).some(b=>buildingBlocks(u,v,b,r));
  const border=planParkBorder(f,paths),insideBorder=(u,v,margin=0)=>insideWithMargin(u,v,border.ring,margin);
  const activityAreas=planParkActivityAreas(f,{inPark,insideBorder,onPath,blockedBuilding});
  const solids=[],pools=[],seats=[],pavers=K.mat(K.greyPavers(),{roughness:.9}),grass=K.mat(K.lawnTex(),{roughness:1});
  for(const p of plots){K.slab(g,p.pts,.065,grass,0,5);}
  for(const p of paths)K.strip(g,p.pts,p.width,.125,pavers,{tile:3});
  // Tree and furniture bays are fitted around the mapped paths and buildings.
  const free=(u,v,r=2)=>insideBorder(u,v,r+.5)&&!onPath(u,v,r)&&!blockedBuilding(u,v,r)&&!border.gates.some(g=>K.segDist(u,v,g.a,g.b)<r+3)&&!activityAreas.some(p=>K.nearPolygon(u,v,p.screenPoly,r+1)||K.segDist(u,v,p.entrance.inner,p.entrance.outer)<p.entrance.width/2+r)&&!solids.some(s=>s.circle?Math.hypot(u-s.circle[0],v-s.circle[1])<r+s.circle[2]:s.rect?(()=>{const[x,z,w,d,yaw=0]=s.rect,dx=u-x,dz=v-z;return Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw))<w/2+r&&Math.abs(dx*Math.sin(yaw)+dz*Math.cos(yaw))<d/2+r;})():false);
  let trees=0,benches=0,lights=0;
  for(const plot of [{pts:border.ring}]){const [cu,cv]=K.centroid(plot.pts);
    for(let i=1;i<plot.pts.length;i++){const a=plot.pts[i-1],b=plot.pts[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);for(let d=12;d<len;d+=24){let u=a[0]+(b[0]-a[0])*d/len,v=a[1]+(b[1]-a[1])*d/len;const towards=Math.hypot(cu-u,cv-v)||1;u+=(cu-u)*4/towards;v+=(cv-v)*4/towards;if(!free(u,v,2.8))continue;K.tree(g,u,v,.85+(trees%3)*.08);solids.push({circle:[u,v,.4]});trees++;}}
  }
  const poolTex=K.canvasTex(96,96,(c,w,h)=>{const glow=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);glow.addColorStop(0,'rgba(255,218,144,.45)');glow.addColorStop(1,'rgba(255,204,125,0)');c.fillStyle=glow;c.fillRect(0,0,w,h);});
  const poolMat=new THREE.MeshBasicMaterial({map:poolTex,transparent:true,depthWrite:false,toneMapped:false,opacity:.75});
  let sequence=0;
  for(const path of paths){let carry=0;for(let i=1;i<path.pts.length;i++){const a=path.pts[i-1],b=path.pts[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(!len)continue;
    for(let d=(55-carry)%55;d<len;d+=55){const side=(sequence++%2?1:-1),u=a[0]+dx*d/len-dz/len*side*(path.width/2+3.5),v=a[1]+dz*d/len+dx/len*side*(path.width/2+3.5);if(!free(u,v,2))continue;
      K.streetLight(g,u,v,Math.atan2(dx,dz),{h:4.6});solids.push({circle:[u,v,.15]});lights++;
      const bu=u-dz/len*side*2.6,bv=v+dx/len*side*2.6;if(!free(bu,bv,1.5))continue;
      const yaw=Math.atan2(-dz,dx);const bench=new THREE.Group();bench.position.y=.073;g.add(bench);K.bench(bench,bu,bv,yaw);solids.push({rect:[bu,bv,2.1,.8,yaw]});const w=f.toWorld(bu,bv);seats.push({id:`swarnim-bench-${benches}`,x:w.x,y:.073,z:w.z,yaw:f.yaw+yaw,kind:'bench'});benches++;
      if(sequence%4===0&&free(u+dx/len*8,v+dz/len*8,5)){
        const su=u+dx/len*8,sv=v+dz/len*8;K.cyl(g,.12,.18,4.5,0xb8b7ae,su,.1,sv,12);solids.push({circle:[su,sv,.2]});
        const shade=new THREE.Mesh(new THREE.ConeGeometry(4.6,2.1,24,1,true),K.mat(0xf2eee2,{side:THREE.DoubleSide,roughness:.6}));shade.position.set(su,5.5,sv);g.add(shade);
        K.cyl(g,1,1,.08,K.mat(0xffedba,{emissive:0xffd997,emissiveIntensity:.25}),su,4.25,sv,20);
        const pool=new THREE.Mesh(new THREE.PlaneGeometry(16,16),poolMat);pool.rotation.x=-Math.PI/2;pool.position.set(su,.145,sv);pool.visible=false;g.add(pool);pools.push(pool);
      }
    }carry=(carry+len)%55;
  }}
  const details=buildParkDetails(g,f,{solids,inPark,onPath,free,grass,pavers,activityAreas,border});
  K.mergeStatic(g);
  // Flat lawns and paving receive shadows; casting them causes broad patches
  // of self-shadowing where the park crosses the desktop shadow-map bounds.
  g.traverse(o=>{if(o.isMesh&&(o.material===grass||o.material===pavers))o.castShadow=false;});
  details.underpass.installLights();
  const points=plots.flatMap(p=>p.pts),minU=Math.min(...points.map(p=>p[0])),maxU=Math.max(...points.map(p=>p[0])),minV=Math.min(...points.map(p=>p[1])),maxV=Math.max(...points.map(p=>p[1]));
  const area=[[minU,minV],[maxU,minV],[maxU,maxV],[minU,maxV]];
  const zone=K.createSiteZone({id:'swarnim-park',f,area,solids,groundY:(u,v)=>details.height(u,v),vehicleFree:plots.map(p=>p.pts)});
  zone.activityAreas=activityAreas;zone.border=border;zone.underpass=details.underpass;
  const baseHeights=zone.heights,baseBlocks=zone.blocksMovement;
  const onLawn=(x,z)=>{const p=f.toLocal(x,z);return inPark(p.u,p.v);},below=(x,z,y)=>underpassOpenAt(x,z)||y<-.2&&underpassAt(x,z);
  const crossingRoads=map.roads.filter(r=>SURFACE_SIDE_ROAD_IDS.has(r.id)),deckHeight=(x,z)=>{let h=-.042;for(const road of crossingRoads){const width=road.width||10,d=Math.min(...road.pts.slice(1).map((b,i)=>K.segDist(x,z,road.pts[i],b)));if(d<width/2)h=Math.max(h,roadElevation(road,x,z)+.008);else if(d<width/2+2.6)h=Math.max(h,roadElevation(road,x,z)+.108);}return h;};
  zone.blocksMovement=(x,z,r,y=0)=>below(x,z,y)?underpassBlocked(x,z,r):baseBlocks(x,z,r);
  zone.heights=(x,z,r=.38,y=0)=>below(x,z,y)?underpassBlocked(x,z,r)?[]:[underpassWalkHeight(x,z)]:onLawn(x,z)?baseHeights(x,z,r):[deckHeight(x,z)];
  zone.roadHeight=(x,z,y=0)=>below(x,z,y)&&underpassLaneAt(x,z,.12)?underpassHeight(x,z):null;
  zone.forbidsVehicles=(x,z,r,type,y=0)=>below(x,z,y)?!underpassLaneAt(x,z,r):plots.some(p=>{const q=f.toLocal(x,z);return K.nearPolygon(q.u,q.v,p.pts,r);});
  zone.seatAt=(position,yaw)=>{if(!onLawn(position.x,position.z)||position.y<-1)return null;const bench=seats.filter(s=>Math.hypot(s.x-position.x,s.z-position.z)<2.1).sort((a,b)=>Math.hypot(a.x-position.x,a.z-position.z)-Math.hypot(b.x-position.x,b.z-position.z))[0];if(bench)return bench;const p=f.toLocal(position.x,position.z);if(zone.blocked(p.u,p.v,.55))return null;return{id:'swarnim-grass-ground',x:position.x,y:details.height(p.u,p.v),z:position.z,yaw,kind:'ground'};};
  zone.contains=(x,z)=>onLawn(x,z)||underpassAt(x,z);
  const world=[...points.map(p=>f.toWorld(...p)),...underpassCuts.flat().map(([x,z])=>({x,z}))];
  zone.clearing={contains:onLawn,replacesParkPolygon:p=>geography.swarnim.plots.some(q=>q.id===p.id||q.pts.length===p.pts.length&&Math.hypot(q.pts[0][0]-p.pts[0][0],q.pts[0][1]-p.pts[0][1])<2),replacesBuilding:()=>false,replacesPark:(x,z)=>{const p=f.toLocal(x,z);return plots.some(plot=>K.nearPolygon(p.u,p.v,plot.pts,.15));},roadBounds:{minX:Math.min(...world.map(p=>p.x)),maxX:Math.max(...world.map(p=>p.x)),minZ:Math.min(...world.map(p=>p.z)),maxZ:Math.max(...world.map(p=>p.z))},replacesRoad:(x,z,road)=>!road?.underpass&&(onLawn(x,z)||underpassOpenAt(x,z)),replacesWalk:(x,z)=>onLawn(x,z)||underpassOpenAt(x,z)};
  const civicOrigin=placePos(placeById('dandi'));
  const residents=[[0,780],[0,860],[0,1100],[0,1360],[0,1600],[0,2020],[0,2400],[0,2750]].map(([u,v])=>({...siteToWorld(civicOrigin,u,v),r:3}));
  return {group:g,zone,frame:f,plots,paths,seats,details,border,counts:{trees,benches,lights,...details.counts},spawn:{...siteToWorld(civicOrigin,0,780),yaw:f.yaw+Math.PI,residents},setNight(on){for(const p of pools)p.visible=on;},update(t,p){details.underpass.update(t,p);}};
}
