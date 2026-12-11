import {roadElevation} from './swarnim-layout.js';
import {CAR_PHYSICS} from './car-assets.js';
// Driving uses metres and seconds. Public-road footprint checks prevent grass,
// footpath, median and campus shortcuts, including at maximum speed.
export const VEHICLES={walk:{maxKmh:0},cycle:{maxKmh:20},bike:{maxKmh:45,width:.75,length:2.05,accel:2.8,brake:8},scooter:{maxKmh:35,width:.72,length:1.85,accel:2.5,brake:8},auto:{maxKmh:35,width:1.45,length:2.7,accel:2.2,brake:7},car:{maxKmh:80,width:1.84,length:4.5,accel:3.6,brake:9},sleigh:{maxKmh:36,width:3.8,length:8.2,accel:4,brake:4}};
export function vehicleSpec(type,design){return type==='car'?{...VEHICLES.car,...CAR_PHYSICS[design||'premium']}:VEHICLES[type];}
// The player and speed tests use this same swept movement. Distance is the
// actual signed path travelled, including partial moves before a road edge.
export function moveDrivenVehicle(pose,{speed,steer=0,wheelbase=2.6,dt,elapsed=dt,type,spec=VEHICLES[type],surface,allowed=()=>true}){
 let {x,y,z,yaw,pitch=0}=pose,distance=0;
 const turn=speed/wheelbase*Math.tan(steer)*dt,steps=Math.max(1,Math.ceil(Math.abs(speed)*dt/.12)),step=speed*dt/steps;
 for(let i=0;i<steps;i++){
  const angle=yaw+turn/steps,nx=x+Math.sin(angle)*step,nz=z+Math.cos(angle)*step;
  const next=allowed(nx,nz)&&surface.pose(nx,nz,angle,type,y,spec);
  if(!next){speed=0;break;}
  x=nx;y=next.y;z=nz;yaw=angle;pitch=next.pitch||0;distance+=step;
 }
 return {x,y,z,yaw,pitch,speed,distance,actualSpeed:elapsed>0?Math.abs(distance)/elapsed:0};
}
export function createDrivingSurface(roads,zones=[],boundary=null){
  const widths={motorway:26,trunk:22,primary:18,secondary:13,tertiary:10,residential:7,unclassified:7,living_street:6,service:5};
  const segments=[],grid=new Map(),cell=40;
  for(const road of roads){const width=road.width||widths[road.kind];if(!width||road.bridge)continue;for(let i=1;i<road.pts.length;i++){const seg={a:road.pts[i-1],b:road.pts[i],width,road};segments.push(seg);for(let x=Math.floor((Math.min(seg.a[0],seg.b[0])-width)/cell);x<=Math.floor((Math.max(seg.a[0],seg.b[0])+width)/cell);x++)for(let z=Math.floor((Math.min(seg.a[1],seg.b[1])-width)/cell);z<=Math.floor((Math.max(seg.a[1],seg.b[1])+width)/cell);z++){const key=`${x},${z}`;if(!grid.has(key))grid.set(key,[]);grid.get(key).push(seg);}}}
  function height(x,z,referenceY=0){
    const levels=[];let layered=false;
    for(const {a,b,width,road} of grid.get(`${Math.floor(x/cell)},${Math.floor(z/cell)}`)||[]){
      const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
      if(Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<width/2-.12){levels.push(roadElevation({...road,width},x,z)+.012);layered||=!!road.underpass;}
    }
    let top=levels.length?(layered?levels.sort((a,b)=>Math.abs(a-referenceY)-Math.abs(b-referenceY))[0]:Math.max(...levels)):null;
    for(const zone of zones){const h=zone.roadHeight?.(x,z,referenceY);if(h!=null)top=h+.012;}
    return top;
  }
  function pose(x,z,yaw,type,referenceY=0,spec=VEHICLES[type]){
    if(!spec.width||zones.some(q=>q.forbidsVehicles?.(x,z,.14,type,referenceY)))return null;const c=Math.cos(yaw),s=Math.sin(yaw),y=height(x,z,referenceY);if(y===null)return null;
    for(const side of [-1,0,1])for(const front of [-1,-.5,0,.5,1]){
      const px=x+c*side*spec.width/2+s*front*spec.length/2,pz=z-s*side*spec.width/2+c*front*spec.length/2,h=height(px,pz,y);
      if(boundary&&!boundary(px,pz)||h===null||Math.abs(h-y)>.65||zones.some(q=>q.forbidsVehicles?.(px,pz,.14,type,h)))return null;
    }
    const frontZ=spec.frontAxleZ??spec.length*.35,rearZ=spec.rearAxleZ??-spec.length*.35;
    const front=height(x+s*frontZ,z+c*frontZ,y),rear=height(x+s*rearZ,z+c*rearZ,y);
    const axleDistance=frontZ-rearZ,grade=front!=null&&rear!=null?(front-rear)/axleDistance:0;
    return{x,z,y:front!=null&&rear!=null?rear-grade*rearZ:y,yaw,pitch:-Math.atan(grade)};
  }
  return{pose,roadHeight:height,nearest(x,z,yaw,type,max=14,referenceY=0,spec=VEHICLES[type]){
    const here=pose(x,z,yaw,type,referenceY,spec);if(here)return here;
    let best=null,distance=Infinity;
    for(const seg of segments){
      const {a,b,width}=seg,dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.01)continue;
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(len*len)));
      const tangent=Math.atan2(dx,dz),angles=[tangent,tangent+Math.PI].sort((a,b)=>Math.cos(b-yaw)-Math.cos(a-yaw));
      // Divided roads need a lane candidate, not a spawn on the median.
      // Every candidate still passes the entire vehicle-footprint check.
      for(const side of [-.24,.24,0])for(const shift of [0,-3,3]){
        const q=Math.max(0,Math.min(1,t+shift/len)),px=a[0]+q*dx-dz/len*width*side,pz=a[1]+q*dz+dx/len*width*side,d=Math.hypot(px-x,pz-z);
        if(d>max||d>=distance)continue;
        for(const angle of angles){const p=pose(px,pz,angle,type,referenceY,spec);if(p){best=p;distance=d;break;}}
      }
    }
    return best;
  }};
}
// Signed speed (m/s): forward > 0, reverse < 0. Pulling back while moving
// forward brakes first; once stopped it engages reverse (gentle, capped).
// Releasing the throttle coasts down instead of stopping dead.
export const REVERSE_KMH={bike:6,scooter:6,auto:10,car:14};
export function drivingSpeed(speed,throttle,dt,type){
  const s=VEHICLES[type],max=s.maxKmh/3.6,rev=(REVERSE_KMH[type]||6)/3.6;
  let target,rate;
  if(throttle>0.05){target=speed<-.01?0:throttle*max;rate=speed<-.01?s.brake:speed<target?s.accel*(1-.45*Math.min(1,(speed/max)**2)):s.brake;}
  else if(throttle<-0.05){if(speed>.01){target=0;rate=s.brake;}else{target=throttle*rev;rate=speed>target?s.accel*.6:s.brake;}}
  else{target=0;rate=.3+.0015*speed*speed;}
  const next=speed+Math.max(-rate*dt,Math.min(rate*dt,target-speed));
  return Math.abs(next)<.01&&Math.abs(throttle)<=.05?0:Math.max(-rev,Math.min(max,next));
}
