import {roadClearance} from './metro-road-clearance.js';
import {roadElevation} from './swarnim-layout.js';

const widths={motorway:26,trunk:22,primary:18,secondary:13,tertiary:10};
function inside(x,z,ring){let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}

// Lay out fixtures after buildings and authored sites are known. Try nearby
// kerb positions before omitting an obstructed candidate at an intersection.
export function createStreetlightLayout(map,roads=map.roads,{clearings=[],nearBuilding=()=>false,spacing=35}={}){
 const offRoad=roadClearance({...map,roads}),spots=[],cells=new Map(),cell=8;
 const water=(map.water||[]).filter(p=>p.closed&&p.pts.length>3);
 const parks=(map.parks||[]).filter(p=>p.pts.length>3);
 const cellKey=(x,z)=>`${Math.floor(x/cell)},${Math.floor(z/cell)}`;
 const nearby=(x,z,r)=>{for(let a=Math.floor((x-r)/cell);a<=Math.floor((x+r)/cell);a++)for(let b=Math.floor((z-r)/cell);b<=Math.floor((z+r)/cell);b++)if((cells.get(`${a},${b}`)||[]).some(p=>Math.hypot(p.x-x,p.z-z)<r))return true;return false;};
 const onSite=(x,z)=>clearings.some(c=>c.contains?c.contains(x,z):Number.isFinite(c.r)&&Math.hypot(x-c.x,z-c.z)<c.r);
 const free=(x,z)=>!onSite(x,z)&&!nearBuilding(x,z,.65)&&!water.some(p=>inside(x,z,p.pts))&&!parks.some(p=>inside(x,z,p.pts));
 for(const road of roads){
  if(!widths[road.kind]||road.underpass||road.bridge||road.id===386749312)continue;
  const width=road.width||widths[road.kind];let carry=0;
  for(let i=1;i<road.pts.length;i++){
   const a=road.pts[i-1],b=road.pts[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.001)continue;
   const nx=-dz/len,nz=dx/len,off=width/2+.65;
   for(let d=(spacing-carry)%spacing;d<len;d+=spacing){
    let placed=false;
    for(const shift of [0,-2,2,-4,4,-7,7]){
     const along=d+shift;if(along<0||along>=len)continue;
     const cx=a[0]+dx*along/len,cz=a[1]+dz*along/len;
     for(const side of [1,-1]){
      if(road.sidewalkSides&&!road.sidewalkSides.includes(side))continue;
      const x=cx+nx*off*side,z=cz+nz*off*side;
      if(!offRoad(x,z,.4)||!offRoad(x,z,1.25,road.id)||!free(x,z)||nearby(x,z,9))continue;
      const y=roadElevation({...road,width},cx,cz)+.1;
      const spot={x,z,y,yaw:Math.atan2(nx*side,nz*side),roadId:road.id};
      spots.push(spot);const key=cellKey(x,z);if(!cells.has(key))cells.set(key,[]);cells.get(key).push(spot);placed=true;break;
     }
     if(placed)break;
    }
   }
   carry=(carry+len)%spacing;
  }
 }
 return{spots,nearby};
}
