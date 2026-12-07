import ClipperLib from 'clipper-lib';
import {offsetPath} from './road-path.js';
import {roadElevation} from './swarnim-layout.js';
export const ROAD_WIDTHS={motorway:26,trunk:22,primary:18,secondary:13,tertiary:10,residential:7,unclassified:7,living_street:6,service:5};
const area=ring=>Math.abs(ring.reduce((sum,p,i)=>{const q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-q[0]*p[1];},0));
const clean=ring=>ring.map(p=>p.map(n=>Math.round(n*1000)/1000));
function clipPolygons(polygons,clip=null,difference=false){
 const engine=new ClipperLib.Clipper(ClipperLib.Clipper.ioStrictlySimple),tree=new ClipperLib.PolyTree();
 const paths=polygons.flatMap(polygon=>polygon.map((ring,index)=>{const points=ring.slice(0,-1).map(([x,z])=>({X:Math.round(x*1000),Y:Math.round(z*1000)}));if(ClipperLib.Clipper.Orientation(points)!==(index===0))points.reverse();return points;}));
 engine.AddPaths(paths,ClipperLib.PolyType.ptSubject,true);
 if(clip)engine.AddPaths(clip.map(ring=>ring.slice(0,-1).map(([x,z])=>({X:Math.round(x*1000),Y:Math.round(z*1000)}))),ClipperLib.PolyType.ptClip,true);
 engine.Execute(clip?(difference?ClipperLib.ClipType.ctDifference:ClipperLib.ClipType.ctIntersection):ClipperLib.ClipType.ctUnion,tree,ClipperLib.PolyFillType.pftNonZero,ClipperLib.PolyFillType.pftNonZero);
 const result=[],ring=node=>{const points=node.Contour().map(p=>[p.X/1000,p.Y/1000]);points.push(points[0]);return points;};
 const visit=node=>{if(node.Contour().length&&!node.IsHole())result.push([ring(node),...node.Childs().filter(child=>child.IsHole()).map(ring)]);for(const child of node.Childs())visit(child);};visit(tree);return result;
}
export function roadOutline(road){
 const width=road.width||ROAD_WIDTHS[road.kind],left=clean(offsetPath(road.pts,width/2)),right=clean(offsetPath(road.pts,-width/2));
 const closed=Math.hypot(...road.pts[0].map((n,i)=>n-road.pts.at(-1)[i]))<.001;
 if(closed)return area(left)>area(right)?[left,right]:[right,left];
 const ring=[...left,...right.reverse()];ring.push(ring[0]);return[ring];
}
export function mergePavingAreas(paths,areas=[]){
 const close=ring=>Math.hypot(ring[0][0]-ring.at(-1)[0],ring[0][1]-ring.at(-1)[1])<.001?ring:[...ring,ring[0]];
 return clipPolygons([...paths.map(path=>roadOutline({kind:'service',...path})),...areas.map(ring=>[close(ring)])]);
}
// Union coplanar carriageways before triangulation. Every asphalt pixel has
// one surface, including duplicate OSM segments and same-width junctions.
export function unionRoadSurfaces(roads,chunkSize=500){
 const buckets=new Map();
 for(const road of roads){
  if(!ROAD_WIDTHS[road.kind]||road.underpass||road.bridge||road.pts.length<2)continue;
  const width=road.width||ROAD_WIDTHS[road.kind],outline=roadOutline(road);
  const xs=road.pts.map(p=>p[0]),zs=road.pts.map(p=>p[1]),y=roadElevation({...road,width},...road.pts[0]);
  for(let x=Math.floor((Math.min(...xs)-width)/chunkSize);x<=Math.floor((Math.max(...xs)+width)/chunkSize);x++)for(let z=Math.floor((Math.min(...zs)-width)/chunkSize);z<=Math.floor((Math.max(...zs)+width)/chunkSize);z++){
   const box=[[[x*chunkSize,z*chunkSize],[(x+1)*chunkSize,z*chunkSize],[(x+1)*chunkSize,(z+1)*chunkSize],[x*chunkSize,(z+1)*chunkSize],[x*chunkSize,z*chunkSize]]];
   const clipped=clipPolygons([outline],box);if(!clipped.length)continue;
   const key=`${x},${z}:${y.toFixed(4)}`;if(!buckets.has(key))buckets.set(key,{key:`${x},${z}`,y,polygons:[]});buckets.get(key).polygons.push(...clipped);
  }
 }
 return [...buckets.values()].map(layer=>({...layer,polygons:clipPolygons(layer.polygons)}));
}

export function createRoadMarkings(roads){
 const grid=new Map(),cell=40,runs=[];
 for(const road of roads){const width=road.width||ROAD_WIDTHS[road.kind];if(!width)continue;for(let i=1;i<road.pts.length;i++){
  const a=road.pts[i-1],b=road.pts[i],segment={a,b,width,road};
  for(let x=Math.floor((Math.min(a[0],b[0])-width)/cell);x<=Math.floor((Math.max(a[0],b[0])+width)/cell);x++)for(let z=Math.floor((Math.min(a[1],b[1])-width)/cell);z<=Math.floor((Math.max(a[1],b[1])+width)/cell);z++){const key=`${x},${z}`;if(!grid.has(key))grid.set(key,[]);grid.get(key).push(segment);}
 }}
 const clear=(x,z,owner)=>!(grid.get(`${Math.floor(x/cell)},${Math.floor(z/cell)}`)||[]).some(({a,b,width,road})=>{
  if(road===owner||road.id!=null&&road.id===owner.id||Math.abs(roadElevation({...road,width},x,z)-roadElevation(owner,x,z))>.4)return false;
  const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t)<width/2+.2;
 });
 for(const source of roads){
  const width=source.width||ROAD_WIDTHS[source.kind];if(!width||width<9)continue;
  const road={...source,width},four=source.laneCount===4||!source.oneway&&['motorway','trunk','primary'].includes(source.kind),lines=[{offset:width/2-.22},{offset:-width/2+.22}];
  if(four)lines.push({offset:-.12,yellow:true},{offset:.12,yellow:true},{offset:width*.25,dashed:true},{offset:-width*.25,dashed:true});
  else lines.push({offset:0,dashed:true});
  for(const line of lines){
   const path=offsetPath(road.pts,line.offset);let along=0,run=[];
   const flush=()=>{if(run.length>1)runs.push({pts:run,width:.11,yellow:!!line.yellow,road});run=[];};
   const append=p=>{if(run.length>1){const a=run.at(-2),b=run.at(-1);if(Math.abs((b[0]-a[0])*(p[1]-b[1])-(b[1]-a[1])*(p[0]-b[0]))<1e-6){run[run.length-1]=p;return;}}run.push(p);};
   for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);let d=0;
    while(d<len-.0001){const phase=(along+d)%7,boundary=line.dashed?(phase<3?3-phase:7-phase):Infinity,step=Math.min(.75,len-d,Math.max(.001,boundary)),p=[a[0]+dx*d/len,a[1]+dz*d/len],q=[a[0]+dx*(d+step)/len,a[1]+dz*(d+step)/len];
     if((!line.dashed||phase<3-.0001)&&clear(...p,source)&&clear(...q,source)&&clear((p[0]+q[0])/2,(p[1]+q[1])/2,source)){if(!run.length)run.push(p);append(q);}else flush();d+=step;
    }
    along+=len;
   }
   flush();
  }
 }
 return runs;
}

// Cut the full paved footprint, not just its centreline. Parking ramps must
// meet the asphalt edge; coplanar concrete quads over asphalt cause flicker.
export function subtractRoadSurfaces(polygons,roads){
 if(!polygons.length)return [];
 const points=polygons.flat(2),xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
 const bounds={minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
 const candidates=[];
 for(const road of roads){
  if(!ROAD_WIDTHS[road.kind]||road.bridge||road.underpass||road.campus||road.pts.length<2)continue;
  const width=road.width||ROAD_WIDTHS[road.kind],rx=road.pts.map(p=>p[0]),rz=road.pts.map(p=>p[1]);
  if(Math.max(...rx)+width<bounds.minX||Math.min(...rx)-width>bounds.maxX||Math.max(...rz)+width<bounds.minZ||Math.min(...rz)-width>bounds.maxZ)continue;
  candidates.push(roadOutline(road));
 }
 if(!candidates.length)return polygons;
 const clips=clipPolygons(candidates).flatMap(polygon=>polygon.map((ring,i)=>{
  const points=ring.slice(0,-1).map(([x,z])=>({X:Math.round(x*1000),Y:Math.round(z*1000)}));
  return ClipperLib.Clipper.Orientation(points)===(i===0)?ring:[...ring].reverse();
 }));
 return clips.length?clipPolygons(polygons,clips,true):polygons;
}
