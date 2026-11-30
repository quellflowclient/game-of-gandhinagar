import * as THREE from 'three';
import * as K from './kit.js';
import {offsetPath} from '../road-path.js';
import {swarnimWorld,fromCivic} from '../swarnim-layout.js';

// Leave the public pavement outside the fence. Openings are cut as exact
// intervals, so posts, kerbs and mesh all stop at the same gate jambs.
export function planParkBorder(f,paths){
 const outline=swarnimWorld.map(([x,z])=>{const p=f.toLocal(x,z);return[p.u,p.v];});
 const ring=offsetPath([...outline,outline[0]],6.5).slice(0,-1),edges=ring.map((a,i)=>{
  const b=ring[(i+1)%ring.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);return{a,b,length,open:[]};
 });
 const addGate=(edge,distance,width)=>edge.open.push([Math.max(0,distance-width/2),Math.min(edge.length,distance+width/2)]);
 for(const [u,v]of [[5,732],[5,2882],[-55,1200],[67,1470],[-43,2080],[70,2200]]){
  const w=fromCivic(u,v),p=f.toLocal(w.x,w.z);let best=null;
  for(const edge of edges){const dx=edge.b[0]-edge.a[0],dz=edge.b[1]-edge.a[1],t=Math.max(0,Math.min(1,((p.u-edge.a[0])*dx+(p.v-edge.a[1])*dz)/(edge.length**2))),d=Math.hypot(p.u-edge.a[0]-dx*t,p.v-edge.a[1]-dz*t);if(!best||d<best.d)best={edge,d,t};}
  addGate(best.edge,best.t*best.edge.length,5);
 }
 for(const edge of edges)for(const path of paths)for(let i=1;i<path.pts.length;i++){
  const a=edge.a,b=edge.b,c=path.pts[i-1],d=path.pts[i],ex=b[0]-a[0],ez=b[1]-a[1],px=d[0]-c[0],pz=d[1]-c[1],cross=ex*pz-ez*px;
  if(Math.abs(cross)<.001)continue;
  const t=((c[0]-a[0])*pz-(c[1]-a[1])*px)/cross,s=((c[0]-a[0])*ez-(c[1]-a[1])*ex)/cross;
  if(t<0||t>1||s<0||s>1)continue;
  const sine=Math.abs(cross)/(edge.length*Math.hypot(px,pz));
  addGate(edge,t*edge.length,(path.width+1.4)/Math.max(.01,sine));
 }
 // Include the rounded ends and bends of paths that touch the boundary even
 // when their centre line stops just short of it.
 for(const edge of edges)for(const path of paths)for(const p of path.pts){
  const dx=(edge.b[0]-edge.a[0])/edge.length,dz=(edge.b[1]-edge.a[1])/edge.length,px=p[0]-edge.a[0],pz=p[1]-edge.a[1],along=px*dx+pz*dz,across=Math.abs(px*dz-pz*dx),radius=path.width/2+.7;
  if(across>=radius)continue;const reach=Math.sqrt(radius*radius-across*across);
  if(along+reach>0&&along-reach<edge.length)addGate(edge,along,reach*2);
 }
 const runs=[],gates=[];
 for(const edge of edges){
  const merged=[];for(const interval of edge.open.sort((a,b)=>a[0]-b[0])){const last=merged.at(-1);if(last&&interval[0]<last[1]+.5)last[1]=Math.max(last[1],interval[1]);else merged.push([...interval]);}
  const at=d=>[edge.a[0]+(edge.b[0]-edge.a[0])*d/edge.length,edge.a[1]+(edge.b[1]-edge.a[1])*d/edge.length];
  let start=0;
  for(const [a,b]of merged){if(a-start>.05)runs.push([at(start),at(a)]);gates.push({a:at(a),b:at(b),centre:at((a+b)/2),width:b-a});start=b;}
  if(edge.length-start>.05)runs.push([at(start),at(edge.length)]);
 }
 return{ring,runs,gates};
}

export function buildParkBorder(g,border,solids){
 const concrete=K.mat(0xc3c0af),metal=K.mat(0x536e59,{metalness:.4,roughness:.7});
 const texture=K.canvasTex(64,64,(c,w,h)=>{c.clearRect(0,0,w,h);c.strokeStyle='#78937c';c.lineWidth=2;for(let n=-64;n<=128;n+=16){c.beginPath();c.moveTo(n,0);c.lineTo(n+64,h);c.stroke();c.beginPath();c.moveTo(n,0);c.lineTo(n-64,h);c.stroke();}});
 const wire=K.mat(texture,{alphaTest:.28,side:THREE.DoubleSide,roughness:.8}),posted=new Set();let panels=0;
 const post=(p,gate=false)=>{const key=p.map(n=>n.toFixed(3)).join(':');if(posted.has(key))return;posted.add(key);K.box(g,gate?.25:.18,gate?1.5:1.3,gate?.25:.18,concrete,p[0],.07,p[1]);K.box(g,gate?.29:.22,.06,gate?.29:.22,metal,p[0],gate?1.57:1.37,p[1]);};
 for(const gate of border.gates){post(gate.a,true);post(gate.b,true);}
 for(const [a,b]of border.runs){
  const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz),n=Math.ceil(length/3.5),yaw=-Math.atan2(dz,dx);
  for(let i=0;i<n;i++){
   const p=[a[0]+dx*i/n,a[1]+dz*i/n],q=[a[0]+dx*(i+1)/n,a[1]+dz*(i+1)/n],u=(p[0]+q[0])/2,v=(p[1]+q[1])/2,l=length/n;
   K.box(g,l,.14,.2,concrete,u,.07,v,yaw);for(const y of [.25,1.34])K.box(g,l,.035,.035,metal,u,y,v,yaw);
   const geometry=new THREE.PlaneGeometry(l,1.04),uv=geometry.attributes.uv;for(let j=0;j<uv.count;j++)uv.setXY(j,uv.getX(j)*l/.6,uv.getY(j)*1.7);
   const panel=new THREE.Mesh(geometry,wire);panel.position.set(u,.8,v);panel.rotation.y=yaw;panel.name='Swarnim perimeter chain-link net';g.add(panel);
   post(p);post(q);solids.push({rect:[u,v,l,.2,yaw]});panels++;
  }
 }
 return panels;
}
