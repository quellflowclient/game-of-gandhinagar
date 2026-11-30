import * as THREE from 'three';
import * as K from './kit.js';
import {fromCivic,underpassHeight,UNDERPASS,underpassApproaches} from '../swarnim-layout.js';
import {buildParkBorder} from './swarnim-border.js';

const screenHalfX=11.6,screenHalfZ=17.6;

export function planParkActivityAreas(f,{inPark,insideBorder,onPath,blockedBuilding}){
 const result=[],corners=[[-8,-14],[8,-14],[8,14],[-8,14]];
 for(const [side,preferredV] of [[-1,1290],[1,2140]]){
  let best=null,bestScore=Infinity;
  for(let dv=0;dv<=400;dv+=4)for(const sign of dv?[1,-1]:[1])for(const edge of [40,36,32,28,24])for(const yaw of [0,Math.PI/2]){
   const cu=side*edge,cv=preferredV+dv*sign,w=fromCivic(cu,cv),p=f.toLocal(w.x,w.z),c=Math.cos(yaw),s=Math.sin(yaw),at=(x,z)=>[p.u+x*c+z*s,p.v-x*s+z*c];
   const score=dv+Math.abs(edge-36)*2+(yaw?8:0);if(score>=bestScore||result.some(p=>Math.abs(p.civic[1]-cv)<550))continue;
   const poly=corners.map(q=>at(...q)),screenPoly=[[-screenHalfX,-screenHalfZ],[screenHalfX,-screenHalfZ],[screenHalfX,screenHalfZ],[-screenHalfX,screenHalfZ]].map(q=>at(...q));
   if(!screenPoly.every(([u,v])=>insideBorder(u,v,1.5)))continue;
   let clear=true;
   for(let ix=0;ix<=12&&clear;ix++)for(let iz=0;iz<=18;iz++){const [u,v]=at(-screenHalfX+ix*screenHalfX/6,-screenHalfZ+iz*screenHalfZ/9);if(!inPark(u,v,.5)||onPath(u,v,1)||blockedBuilding(u,v,1)){clear=false;break;}}
   if(!clear)continue;
   // The opening faces into the garden, never directly onto the side road.
   const entranceSide=yaw?1:-side,entrance={side:entranceSide,z:-10.5,width:3.8,inner:at(entranceSide*6.8,-10.5),outer:at(entranceSide*13.8,-10.5)};
   if(!inPark(...entrance.outer,2))continue;
   best={u:p.u,v:p.v,yaw,poly,screenPoly,entrance,civic:[cu,cv]};bestScore=score;
  }
  if(!best)throw new Error('No path-free side lawn fits the gym/play area');result.push(best);
 }
 return result;
}

export function buildParkDetails(g,f,{solids,onPath,free,grass,pavers,activityAreas,border}){
  const local=(u,v)=>{const w=fromCivic(u,v),p=f.toLocal(w.x,w.z);return[p.u,p.v];};
  const metal=K.mat(0x477052,{metalness:.35,roughness:.7}),concrete=K.mat(0xbbb8a6),red=K.mat(0xd68149),blue=K.mat(0x5b8eac);
  const panels=buildParkBorder(g,border,solids),gates=border.gates.map(g=>g.centre),walls=border.runs;
  const mounds=[];
  for(const [cu,cv,r,h] of [[-25,1100,10,1.1],[39,1390,12,1.45],[-24,1590,9,.85],[38,1940,12,1.3],[-19,2230,10,1.15],[-140,2470,18,1.8],[170,2500,16,1.5]]){
    let spot=null;
    for(const radius of [r,8,6]){for(const du of [0,-8,8,-16,16]){for(const dv of [0,-10,10,-20,20]){const [u,v]=local(cu+du,cv+dv);if(free(u,v,radius+1)){spot={u,v,r:radius,h};break;}}if(spot)break;}if(spot)break;}
    if(!spot)continue;const {u,v}=spot;mounds.push(spot);
    const vertices=[],uvs=[],n=40,rings=12,at=(k,j)=>{const radius=spot.r*k/rings,a=j*Math.PI*2/n,x=u+Math.sin(a)*radius,z=v+Math.cos(a)*radius;return[x,.073+h*(1-(radius/spot.r)**2)**2,z];};
    for(let k=0;k<rings;k++)for(let j=0;j<n;j++)for(const p of [at(k,j),at(k+1,j),at(k+1,j+1),at(k,j),at(k+1,j+1),at(k,j+1)]){vertices.push(...p);uvs.push(p[0]/5,p[2]/5);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.computeVertexNormals();const mound=new THREE.Mesh(geo,grass);mound.name='Walkable grass hill';g.add(mound);
  }
  // Dense, staggered trees with foliage down to the ground screen the equipment
  // from outside. Keep a single clear entrance facing the garden's paths.
  // A continuous, tapered crown avoids stacked balls and gives the dense belt
  // the silhouette of columnar evergreen trees, with low shrubs underneath.
  const crownGeo=new THREE.SphereGeometry(1,9,8),evergreenGeo=new THREE.LatheGeometry([[0,.45],[.72,.7],[1.08,1.6],[1.1,3.1],[.96,4.8],[.62,6.4],[0,7.5]].map(p=>new THREE.Vector2(...p)),10),trunkGeo=new THREE.CylinderGeometry(.1,.18,3,7),wood=K.mat(0x665442);
  const crownPositions=evergreenGeo.attributes.position;
  for(let i=0;i<crownPositions.count;i++){
    const x=crownPositions.getX(i),y=crownPositions.getY(i),z=crownPositions.getZ(i),r=Math.hypot(x,z),a=Math.atan2(x,z),variation=1+.075*Math.sin(a*3+y*1.7)+.045*Math.cos(a*5-y*.8);
    if(r>0)crownPositions.setXYZ(i,x*variation,y,z*variation);
  }
  evergreenGeo.computeVertexNormals();
  const leafMats=[0x38612f,0x426d34,0x4b7739,0x355e2c].map(c=>K.mat(c,{roughness:1}));
  let screenTrees=0;
  // Separate activity pockets on opposite sides, staggered along the park.
  for(const plan of activityAreas){
    const {u,v,yaw}=plan,area=new THREE.Group();area.name='Open gym and children play area';area.position.set(u,.075,v);area.rotation.y=yaw;g.add(area);
    const pad=[[-8,-14],[8,-14],[8,14],[-8,14]];K.slab(area,pad,0,K.mat(0xd7bd91,{roughness:1}));
    const at=(x,z)=>[u+x*Math.cos(yaw)+z*Math.sin(yaw),v-x*Math.sin(yaw)+z*Math.cos(yaw)],entry=plan.entrance;
    K.strip(g,[entry.inner,entry.outer],entry.width,.125,pavers);
    plan.screenTrees=[];
    for(let row=0;row<2;row++){
      const hx=9.25+row,hz=15.25+row,ring=[[-hx,-hz],[hx,-hz],[hx,hz],[-hx,hz]];
      for(let i=0;i<4;i++){
        const a=ring[i],b=ring[(i+1)%4],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/1.7);
        for(let j=0;j<n;j++){
          const t=(j+.5)/n,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
          if(Math.abs(x-entry.side*hx)<.01&&Math.abs(z-entry.z)<entry.width/2+1.2)continue;
          const k=.86+(screenTrees%7)*.045,leaf=leafMats[screenTrees%leafMats.length],trunk=new THREE.Mesh(trunkGeo,wood);trunk.position.set(x,1.5,z);area.add(trunk);
          const crown=new THREE.Mesh(evergreenGeo,leaf);crown.position.set(x,0,z);crown.scale.set(.94,k,.94);crown.rotation.y=screenTrees*2.4;crown.castShadow=crown.receiveShadow=true;area.add(crown);
          const shrub=new THREE.Mesh(crownGeo,leafMats[(screenTrees+1)%leafMats.length]);shrub.position.set(x,.65,z);shrub.scale.set(1.08,.85,1.08);area.add(shrub);
          plan.screenTrees.push({point:at(x,z),radius:1.2,height:7.5*k});screenTrees++;
        }
      }
    }
    // The planted belt also blocks walking through its foliage, while the
    // opening remains wide enough for two people to enter and leave.
    const addScreenSolid=(x,z,w,d)=>{const p=at(x,z);solids.push({rect:[...p,w,d,yaw]});};
    for(const side of [-1,1]){
      if(side!==entry.side)addScreenSolid(side*9.75,0,3.3,34.8);
      else for(const [a,b] of [[-17.4,entry.z-entry.width/2],[entry.z+entry.width/2,17.4]])addScreenSolid(side*9.75,(a+b)/2,3.3,b-a);
      addScreenSolid(0,side*15.75,22.8,3.3);
    }
    // Twin swings, with chains and low seats.
    for(const x of [-4,2])for(const z of [-2,2]){const leg=K.box(area,.12,3.1,.12,blue,x,0,z);leg.rotation.x=z>0?-.19:.19;}
    K.box(area,6.4,.16,.16,blue,-1,3.05,0);
    for(const x of [-2.5,.5]){for(const dx of [-.28,.28])K.cyl(area,.013,.013,2.25,metal,x+dx,.7,0,6);K.box(area,.75,.08,.38,red,x,.65,0);}
    // Slide with a visible ladder and sloped chute.
    K.box(area,1.3,.12,1.2,red,5,1.9,-7);for(const x of [4.5,5.5]){K.box(area,.07,2.2,.07,blue,x,0,-7.4);K.box(area,.07,.65,1.2,blue,x,1.95,-7);}
    for(let y=.2;y<1.95;y+=.28)K.box(area,1.0,.045,.14,metal,5,y,-7.7);
    const slide=K.box(area,1.05,.07,3.9,red,5,1.0,-4.9);slide.rotation.x=.52;
    // Air walker, shoulder wheels, parallel bars and a sit-up bench.
    for(const x of [-6,-2,3])K.cyl(area,.09,.09,1.5,metal,x,0,8,10);
    for(const x of [-6.5,-5.5]){K.box(area,.045,1.0,.045,blue,x,.4,8);K.box(area,.35,.06,.65,red,x,.3,8);}
    for(const x of [-2.55,-1.45]){const wheel=new THREE.Mesh(new THREE.TorusGeometry(.4,.045,8,22),red);wheel.position.set(x,1.45,8);area.add(wheel);}
    for(const x of [2.4,3.6]){for(const z of [9,11])K.box(area,.08,1.05,.08,blue,x,0,z);K.box(area,.08,.08,2.4,metal,x,1.05,10);}
    const seat=K.box(area,1,.12,2.2,red,-1,.45,12);seat.rotation.x=-.16;
    for(const [x,z,w,d] of [[-1,0,7,4],[5,-5.5,2,6],[-6,8,2.2,2],[-2,8,2.5,1],[3,10,2.5,3],[-1,12,1.2,2.4]])solids.push({rect:[u+x*Math.cos(yaw)+z*Math.sin(yaw),v-x*Math.sin(yaw)+z*Math.cos(yaw),w,d,yaw]});
  }
  // Smooth trench walls follow the same height profile as both carriageways.
  // Bury the roof under the ground: no bare concrete rectangle in the aerial view.
  const {leftPortal,rightPortal,centreV,halfWidth,roofTop,roofThickness}=UNDERPASS;
  const floorAt=u=>{const w=fromCivic(u,centreV);return underpassHeight(w.x,w.z);};
  const point=(u,y,v)=>{const [x,z]=local(u,v);return[x,y,z];};
  const surface=(vertices,material,name)=>{const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();const mesh=new THREE.Mesh(geo,material);mesh.name=name;mesh.receiveShadow=true;g.add(mesh);};
  const start=underpassApproaches[0][0],end=underpassApproaches[1][1],floorVertices=[];
  for(let u=start;u<end;u+=2){const b=Math.min(end,u+2),a0=point(u,floorAt(u)-.025,centreV-halfWidth),a1=point(u,floorAt(u)-.025,centreV+halfWidth),b0=point(b,floorAt(b)-.025,centreV-halfWidth),b1=point(b,floorAt(b)-.025,centreV+halfWidth);floorVertices.push(...a0,...a1,...b0,...a1,...b1,...b0);}
  surface(floorVertices,K.mat(0x73766d),'Underpass shoulders and drainage bed');
  for(const side of [-1,1]){
    const v=centreV+side*halfWidth,vertices=[];
    for(let u=start;u<end;u+=2){const b=Math.min(end,u+2),a0=point(u,Math.min(.08,floorAt(u)-.1),v),b0=point(b,Math.min(.08,floorAt(b)-.1),v),a1=point(u,.12,v),b1=point(b,.12,v);vertices.push(...a0,...b0,...a1,...a1,...b0,...b1);}
    surface(vertices,concrete,'Continuous underpass retaining wall');
    for(const [a,b] of underpassApproaches){
      const path=[local(a,v),local(b,v)];K.strip(g,path,.5,.12,concrete,{height:.14});
      for(const h of [.65,1.05])K.strip(g,path,.055,h,metal,{height:.045});
      for(let u=a;u<=b;u+=5){const [x,z]=local(u,v);K.box(g,.07,1.05,.07,metal,x,.12,z);}
      const [x,z]=local((a+b)/2,v);solids.push({rect:[x,z,b-a,.5]});
    }
  }
  const [roofU,roofV]=local((leftPortal+rightPortal)/2,centreV);
  K.box(g,rightPortal-leftPortal,roofThickness,halfWidth*2,concrete,roofU,roofTop-roofThickness,roofV);
  for(const u of [leftPortal,rightPortal]){
    const [x,z]=local(u,centreV);K.box(g,.6,roofThickness,halfWidth*2+.6,concrete,x,roofTop-roofThickness,z);
    const path=[local(u,centreV-halfWidth),local(u,centreV+halfWidth)];
    for(const h of [.65,1.05])K.strip(g,path,.055,h,metal,{height:.045});
    for(let v=centreV-halfWidth;v<=centreV+halfWidth;v+=3){const [x,z]=local(u,v);K.box(g,.07,1.05,.07,metal,x,.12,z);}
    solids.push({rect:[x,z,.4,halfWidth*2]});
  }
  return{mounds,activityAreas,gates,walls,counts:{fencePanels:panels,mounds:mounds.length,playAreas:activityAreas.length,gyms:activityAreas.length,screenTrees},height(u,v){let h=onPath(u,v)||activityAreas.some(a=>K.segDist(u,v,a.entrance.inner,a.entrance.outer)<a.entrance.width/2)?.133:.073;for(const m of mounds){const d=Math.hypot(u-m.u,v-m.v);if(d<m.r)h=Math.max(h,.073+m.h*(1-(d/m.r)**2)**2);}return h;}};
}
