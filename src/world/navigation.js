import {roadElevation} from './swarnim-layout.js';
// Pedestrian capsule movement, shared by the player, NPCs and presence avatars.
// Swept substeps prevent running/cycling through thin walls and water edges.
import {createSidewalks,HAS_SIDEWALK} from './sidewalks.js';
import {polygonIndex,buildingBlocks} from './geographic-polygons.js';
export function createNavigation(zones = [],{roads,parks=[],playArea,buildings=[]}={}) {
  const buildingAt=polygonIndex(buildings);
  const obstacleGrid=new Map();
  const obstacleAt=(x,z,r=0.38)=>(obstacleGrid.get(`${Math.floor(x/20)},${Math.floor(z/20)}`)||[]).some(p=>Math.abs(x-p.x)<p.r+r&&Math.abs(z-p.z)<p.r+r&&Math.hypot(x-p.x,z-p.z)<p.r+r);
  const grid=new Map(),cell=50,widths={motorway:26,trunk:22,primary:18,secondary:13,tertiary:10,residential:7,unclassified:7,living_street:6,service:5,pedestrian:6,footway:2.5,path:2,cycleway:3};
  const walkGrid=new Map();
  if(roads){const sidewalk=createSidewalks(roads,widths);for(const road of roads)if(HAS_SIDEWALK.has(road.kind))for(const side of road.sidewalkSides||[-1,1])for(const path of sidewalk.sections(road,road.pts,side))for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],segment={a,b,height:roadElevation({...road,width:road.width||widths[road.kind]},...a)+.1};for(let x=Math.floor((Math.min(a[0],b[0])-1.4)/cell);x<=Math.floor((Math.max(a[0],b[0])+1.4)/cell);x++)for(let z=Math.floor((Math.min(a[1],b[1])-1.4)/cell);z<=Math.floor((Math.max(a[1],b[1])+1.4)/cell);z++){const key=`${x},${z}`;if(!walkGrid.has(key))walkGrid.set(key,[]);walkGrid.get(key).push(segment);}}}
  const parkSurfaces=parks.map(p=>({pts:p.pts,minX:Math.min(...p.pts.map(q=>q[0])),maxX:Math.max(...p.pts.map(q=>q[0])),minZ:Math.min(...p.pts.map(q=>q[1])),maxZ:Math.max(...p.pts.map(q=>q[1]))}));
  if(roads)for(const road of roads)for(let i=1;i<road.pts.length;i++) {
    const a=road.pts[i-1],b=road.pts[i],width=road.width||widths[road.kind];if(!width)continue;
    const seg={a,b,width,road,sides:road.sidewalkSides||[-1,1],sidewalk:['motorway','trunk','primary','secondary','tertiary'].includes(road.kind)};for(let x=Math.floor((Math.min(a[0],b[0])-width)/cell);x<=Math.floor((Math.max(a[0],b[0])+width)/cell);x++)for(let z=Math.floor((Math.min(a[1],b[1])-width)/cell);z<=Math.floor((Math.max(a[1],b[1])+width)/cell);z++){const key=`${x},${z}`;if(!grid.has(key))grid.set(key,[]);grid.get(key).push(seg);}
  }
  function cycleRoad(x,z,r) {
    return (grid.get(`${Math.floor(x/cell)},${Math.floor(z/cell)}`)||[]).some(({a,b,width})=>{const dx=b[0]-a[0],dz=b[1]-a[1],len=dx*dx+dz*dz,t=len?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/len)):0;return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<width/2+1.2-r;});
  }
  function heights(x, z, radius, currentY=0, mode='normal') {
    if(playArea&&!playArea(x,z,radius))return[];
    if(buildingAt(x,z).some(b=>buildingBlocks(x,z,b,radius)))return[];
    if(obstacleAt(x,z,radius))return[];
    if(zones.some(zone=>zone.blocksMovement?.(x,z,radius,currentY)))return[];
    const zone = zones.find(zon => zon.contains(x, z));
    if(zone)return zone.heights(x,z,radius,currentY,mode);
    if(roads&&radius>=0.5&&!cycleRoad(x,z,radius)&&!(walkGrid.get(`${Math.floor(x/cell)},${Math.floor(z/cell)}`)||[]).some(({a,b})=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t)<=1.3;}))return[];
    if(!roads)return[0];
    // Same elevations as city.js road ribbons and raised public footpaths.
    let top=-0.05;
    for(const park of parkSurfaces){if(x<park.minX||x>park.maxX||z<park.minZ||z>park.maxZ)continue;let inside=false;const p=park.pts;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>z)!==(p[j][1]>z)&&x<(p[j][0]-p[i][0])*(z-p[i][1])/(p[j][1]-p[i][1])+p[i][0])inside=!inside;if(inside)top=Math.max(top,0.06);}
    const roadLevels=[];let layered=false;
    for(const {a,b,width,road} of grid.get(`${Math.floor(x/cell)},${Math.floor(z/cell)}`)||[]){const dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz,t=l?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/l)):0,d=Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);if(d<=width/2){roadLevels.push(roadElevation({...road,width},x,z));layered||=!!road.underpass;}}
    if(roadLevels.length)top=layered?roadLevels.sort((a,b)=>Math.abs(a-currentY)-Math.abs(b-currentY))[0]:Math.max(top,...roadLevels);
    if(currentY>-.2)for(const {a,b,height} of walkGrid.get(`${Math.floor(x/cell)},${Math.floor(z/cell)}`)||[]){const dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz,t=l?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/l)):0;if(Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<=1.3)top=Math.max(top,height);}
    return[top+0.008];
  }
  function surface(x, z, y, radius = 0.38, step = 0.65, mode='normal') {
    if(radius>=.5&&step!==Infinity)step=Math.min(step,.18);
    return heights(x, z, radius, y, mode).filter(h => Math.abs(h - y) <= step)
      .sort(step === Infinity ? (a,b) => Math.abs(a-y)-Math.abs(b-y) : (a,b) => b-a)[0];
  }
  function move(pos, dx, dz, radius = 0.38) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
    const sx = dx / n, sz = dz / n;
    for (let i = 0; i < n; i++) {
      let y = surface(pos.x + sx, pos.z + sz, pos.y, radius);
      if (y !== undefined) { pos.x += sx; pos.z += sz; pos.y = y; continue; }
      // Slide along the obstruction, instead of freezing diagonal input.
      const axes = Math.abs(sx) >= Math.abs(sz) ? [[sx, 0], [0, sz]] : [[0, sz], [sx, 0]];
      for (const [ax, az] of axes) {
        y = surface(pos.x + ax, pos.z + az, pos.y, radius);
        if (y !== undefined) { pos.x += ax; pos.z += az; pos.y = y; }
      }
    }
    return pos;
  }
  function safePoint(x, z, y = 0, radius = 0.38, maxStep = Infinity) {
    let h = surface(x, z, y, radius, maxStep);
    if (h !== undefined) return { x, y: h, z };
    // Travel, old saved positions and malicious presence coordinates must never
    // leave an avatar embedded in the cone, a pool or a closed exhibition hall.
    for (let r = 1; r <= 240; r += 1) {
      const n = Math.max(16, Math.ceil(2 * Math.PI * r / 2));
      for (let i = 0; i < n; i++) {
        const a = i * 2 * Math.PI / n, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
        h = surface(px, pz, y, radius, maxStep);
        if (h !== undefined) return { x: px, y: h, z: pz };
      }
    }
    throw new Error('No pedestrian surface near the requested position');
  }
  function canTravel(from, to, radius = 0.38) {
    const p = { ...from };
    move(p, to.x - from.x, to.z - from.z, radius);
    return Math.hypot(p.x - to.x, p.z - to.z) < 0.3;
  }
  // Air vehicles do not need a road, sidewalk or park surface below them.
  // They only need to stay inside the playable boundary and out of solid
  // building/metro footprints.
  function airObstacleTop(x,z,radius=.5) {
    let top=0;
    for(const building of buildingAt(x,z))if(buildingBlocks(x,z,building,radius))top=Math.max(top,Number(building.height??building.h)||3.4);
    for(const zone of zones)top=Math.max(top,zone.airTopAt?.(x,z,radius)||0);
    // Small map obstacles (trees, metro piers and props) stay physical at low
    // altitude, but a sleigh can clear them once it is visibly above the city.
    if(obstacleAt(x,z,radius))top=Math.max(top,4.5);
    return top;
  }
  function flyable(x, z, radius = .5, currentY = 0) {
    if (playArea && !playArea(x, z, radius)) return false;
    // Building footprints and compound walls are blockers at their height;
    // once the complete sleigh is above the roofline it may pass over them.
    return currentY > airObstacleTop(x,z,radius) + .65;
  }
  return { move, safePoint, surface, canTravel, flyable, zones,obstacleAt,addObstacles(list){for(const p of list)for(let x=Math.floor((p.x-p.r-2)/20);x<=Math.floor((p.x+p.r+2)/20);x++)for(let z=Math.floor((p.z-p.r-2)/20);z<=Math.floor((p.z+p.r+2)/20);z++){const key=`${x},${z}`;if(!obstacleGrid.has(key))obstacleGrid.set(key,[]);obstacleGrid.get(key).push(p);}} };
}
