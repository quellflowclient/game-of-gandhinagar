import * as THREE from 'three';
import * as K from './kit.js';
import {fromCivic,underpassLaneV,underpassHeightAt,underpassMedianHalf,UNDERPASS,UNDERPASS_IDS,GUNDERPASS,GUNDERPASS_IDS} from '../swarnim-layout.js';

// Both Central Vista crossings — GH Road and G Road — share one design:
// two one-way bores, portals, painted murals, kerbs, walk ledges and buried
// lighting, so the second under-bridge reads exactly like the first.
const TRENCHES=[
 {t:UNDERPASS,ids:UNDERPASS_IDS,label:['સ્વર્ણિમ અંડરપાસ'],key:'gh'},
 {t:GUNDERPASS,ids:GUNDERPASS_IDS,label:['જી રોડ અંડરપાસ'],key:'g'},
];

export function buildSwarnimUnderpass(g,f,solids){
 const local=(u,v)=>{const w=fromCivic(u,v),q=f.toLocal(w.x,w.z);return[q.u,q.v];};
 const concrete=K.mat(0xb4ad99,{roughness:.95}),roof=K.mat(0x6a6b62,{roughness:1}),rail=K.mat(0x465c4c,{metalness:.35,roughness:.7});
 const stripe=K.canvasTex(128,32,(c,w,h)=>{c.fillStyle='#e3b932';c.fillRect(0,0,w,h);c.fillStyle='#252724';c.fillRect(0,0,w/2,h);}),kerb=K.mat(stripe,{roughness:.9});
 const muralTexture=K.canvasTex(2048,512,(c,w,h)=>{
  c.fillStyle='#bbae94';c.fillRect(0,0,w,h);
  const colors=['#427c7c','#c68d44','#963f44','#3d5578','#a86b71','#6e804f'];
  for(let panel=0;panel<8;panel++){
   const x=panel*256;c.save();c.beginPath();c.rect(x+5,12,246,h-24);c.clip();
   c.fillStyle=panel%2?'#c2ad8c':'#b9afa0';c.fillRect(x,0,256,h);
   if(panel%3===0){for(let r=190;r>30;r-=28){c.strokeStyle=colors[(panel+r/2)%colors.length|0];c.lineWidth=18;c.beginPath();c.arc(x+128,290,r,Math.PI*.05,Math.PI*1.95);c.stroke();}}
   else if(panel%3===1){for(let i=0;i<7;i++){c.strokeStyle=colors[(i+panel)%colors.length];c.lineWidth=22;c.beginPath();c.arc(x+128,420,70+i*26,Math.PI,Math.PI*2);c.stroke();}c.fillStyle='#b7773e';c.beginPath();c.arc(x+177,90,42,0,Math.PI*2);c.fill();}
   else{c.strokeStyle='#5c6350';c.lineWidth=9;c.beginPath();c.moveTo(x+125,500);c.quadraticCurveTo(x+155,300,x+115,40);c.stroke();for(let i=0;i<8;i++){c.save();c.translate(x+126+(i%2?16:-16),80+i*46);c.rotate(i%2?.7:-.7);c.fillStyle=colors[(i+panel)%colors.length];c.beginPath();c.ellipse(0,0,61,24,0,0,Math.PI*2);c.fill();c.restore();}}
   c.restore();
  }
  // Subtle weathering keeps the artwork part of the retaining wall.
  for(let i=0;i<4500;i++){const x=(i*139.7)%w,y=(i*71.3)%h;c.fillStyle=i%2?'#ffffff09':'#302f260b';c.fillRect(x,y,2,3);}
 });muralTexture.wrapT=THREE.ClampToEdgeWrapping;
 const mural=K.mat(muralTexture,{roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const paving=K.mat(K.greyPavers(),{roughness:1});
 const portals=[],lights=[];
 for(const spec of TRENCHES){
  const p=spec.t,start=p.leftPortal-p.ramp,end=p.rightPortal+p.ramp;
  const point=(u,y,v)=>{const [x,z]=local(u,v);return[x,y,z];};
  const floor=u=>{const w=fromCivic(u,p.centreV);return underpassHeightAt(p,w.x,w.z);};
  const quad=(vertices,uvs,a,b,c,d,tex)=>{for(const i of [0,1,2,0,2,3]){vertices.push(...[a,b,c,d][i]);uvs.push(...tex[i]);}};
  // Closed sloping prisms share the road's smooth elevation at every vertex.
  const prism=(a,b,v,width,bottom,top,material,name)=>{
   const vertices=[],uvs=[],w=typeof width==='function'?width:()=>width;
   for(let u=a;u<b-.001;u+=2){const q=Math.min(b,u+2),lo0=v-w(u)/2,hi0=v+w(u)/2,lo1=v-w(q)/2,hi1=v+w(q)/2,t0=top(u),t1=top(q),b0=bottom(u),b1=bottom(q),uv=[[u/2,0],[u/2,1],[q/2,1],[q/2,0]];
    quad(vertices,uvs,point(u,t0,lo0),point(u,t0,hi0),point(q,t1,hi1),point(q,t1,lo1),uv);
    quad(vertices,uvs,point(u,b0,lo0),point(u,t0,lo0),point(q,t1,lo1),point(q,b1,lo1),uv);
    quad(vertices,uvs,point(u,t0,hi0),point(u,b0,hi0),point(q,b1,hi1),point(q,t1,hi1),uv);
   }
   for(const u of [a,b]){const l=v-w(u)/2,r=v+w(u)/2;quad(vertices,uvs,point(u,bottom(u),l),point(u,top(u),l),point(u,top(u),r),point(u,bottom(u),r),[[0,0],[0,1],[1,1],[1,0]]);}
   return add(vertices,uvs,material,name);
  };
  const add=(vertices,uvs,material,name)=>{const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.computeVertexNormals();const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;g.add(mesh);return mesh;};
  prism(start,end,p.centreV,p.halfWidth*2,u=>floor(u)-.1,u=>floor(u)-.035,K.mat(0x72766f),`Underpass drainage bed ${spec.key}`);
  prism(start,end,p.centreV,u=>underpassMedianHalf(u,p)*2,u=>floor(u),u=>floor(u)+.3,kerb,`Raised black-yellow central divider ${spec.key}`);
  // Covered walls stop under the ground, so no concrete strips cut across the lawn.
  const wallTop=u=>u>=p.leftPortal&&u<=p.rightPortal?p.roofTop:Math.max(.12,floor(u)+.3);
  for(const side of [-1,1]){
   const v=p.centreV+side*p.halfWidth,faceV=v-side*.002,vertices=[],uvs=[];
   prism(start,end,v+side*.15,.3,u=>floor(u)-.08,wallTop,concrete,`Concrete retaining wall ${spec.key}`);
   for(let u=start;u<end;u+=2){const q=Math.min(end,u+2),a=floor(u)+.2,b=floor(q)+.2,topA=wallTop(u),topB=wallTop(q);quad(vertices,uvs,point(u,a,faceV),point(q,b,faceV),point(q,topB,faceV),point(u,topA,faceV),[[u/26,0],[q/26,0],[q/26,(topB-b)/5.5],[u/26,(topA-a)/5.5]]);}
   add(vertices,uvs,mural,`Painted geometric and botanical wall murals ${spec.key}`);
   prism(start,end,p.centreV+side*p.kerbOffset,.25,u=>floor(u),u=>floor(u)+.3,kerb,`Black-yellow roadside kerb ${spec.key}`);
   prism(start,end,p.centreV+side*(p.walkInner+p.halfWidth)/2,p.halfWidth-p.walkInner,u=>floor(u)-.03,u=>floor(u)+.18,paving,`Raised tunnel walking ledge ${spec.key}`);
   for(const [a,b] of [[start,p.leftPortal],[p.rightPortal,end]]){const path=[local(a,v),local(b,v)];for(const h of [.68,1.08])K.strip(g,path,.05,h,rail,{height:.045});for(let u=a;u<=b;u+=4){const [x,z]=local(u,v);K.box(g,.07,1.02,.07,rail,x,.12,z);}const [x,z]=local((a+b)/2,v);solids.push({rect:[x,z,b-a,.35]});}
  }
  const roofBottom=p.roofTop-p.roofThickness,[roofU,roofV]=local((p.leftPortal+p.rightPortal)/2,p.centreV);
  K.box(g,p.rightPortal-p.leftPortal,p.roofThickness,p.halfWidth*2+.6,roof,roofU,roofBottom,roofV);
  prism(p.leftPortal-.4,p.rightPortal+.4,p.centreV,p.pierWidth,u=>floor(u)+.3,()=>roofBottom,concrete,`Central structural support wall ${spec.key}`);
  for(const [u,side] of [[p.leftPortal,-1],[p.rightPortal,1]]){
   const [x,z]=local(u,p.centreV);K.box(g,.95,.9,p.halfWidth*2+.6,concrete,x,p.roofTop-.9,z);
   const [px,pz]=local(u+side*.15,p.centreV);K.box(g,1.25,roofBottom-floor(u)-.3,p.pierWidth,concrete,px,floor(u)+.3,pz);
   const path=[local(u,p.centreV-p.halfWidth),local(u,p.centreV+p.halfWidth)];for(const h of [.68,1.08])K.strip(g,path,.05,h,rail,{height:.045});
   for(let v=p.centreV-p.halfWidth;v<=p.centreV+p.halfWidth;v+=3){const [bx,bz]=local(u,v);K.box(g,.07,1.02,.07,rail,bx,.12,bz);}solids.push({rect:[x,z,.4,p.halfWidth*2]});
   const openings=[];
   for(const id of spec.ids){const v=underpassLaneV(id),[sx,sz]=local(u+side*.49,v);K.textPlane(g,spec.label,{bg:'#b4ad99',fg:'#315867',w:1024,h:128,font:'600 66px sans-serif'},8.3,.44,sx,p.roofTop-.43,sz,side*Math.PI/2);openings.push({roadId:id,centreV:v,roadWidth:p.roadWidth,clearHeight:p.roofTop-.9-floor(u)});}
   portals.push({u,trench:spec.key,openings});
  }
  const glow=K.mat(0xe6d8b9,{emissive:0xffe6b2,emissiveIntensity:1,roughness:.6});
  for(const id of spec.ids)for(let u=p.leftPortal+9;u<p.rightPortal-4;u+=18){const [x,z]=local(u,underpassLaneV(id));K.box(g,1.2,.05,.25,glow,x,roofBottom-.07,z);}
  for(const id of spec.ids)for(const u of [p.leftPortal+38,p.rightPortal-38]){const [x,z]=local(u,underpassLaneV(id)),light=new THREE.PointLight(0xffe1a8,65,55,2);light.position.set(x,roofBottom-.25,z);light.visible=false;g.add(light);lights.push(light);}
 }
 return{portals,medianWidth:UNDERPASS.medianWidth,roofBottom:UNDERPASS.roofTop-UNDERPASS.roofThickness,installLights(){for(const light of lights)light.visible=false;},update(t,position){let near=false;if(position&&position.y<-1)for(const spec of TRENCHES){const p=spec.t,q=f.toLocal(position.x,position.z),w=fromCivic((p.leftPortal+p.rightPortal)/2,p.centreV),c=f.toLocal(w.x,w.z);if(Math.hypot(q.u-c.u,q.v-c.v)<230){near=true;break;}}for(const light of lights)light.visible=near;}};
}
