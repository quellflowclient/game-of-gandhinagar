import {placePos,placeById} from '../data/places.js';
import {GROUND_ROAD_Y} from './road-level.js';
import {siteToWorld,worldToSite} from './mahatma-layout.js';
import {insideWithMargin} from './geographic-polygons.js';

// Continuous Central Vista lawn. The short gaps in the source park polygons
// are joined above the road crossing, rather than cutting the garden in two.
const civicOrigin=placePos(placeById('dandi'));
export const SWARNIM_OUTLINE=[[-58,732],[65,731],[66,975],[67,1457],[67,1746],[68,1949],[73,2364],[248,2359],[248,2589],[134,2592],[134,2881],[-111,2883],[-110,2593],[-216,2596],[-218,2376],[-40,2375],[-43,1809],[-51,1740],[-53,1263],[-56,980]];
export const swarnimWorld=SWARNIM_OUTLINE.map(p=>{const w=siteToWorld(civicOrigin,...p);return[w.x,w.z];});
export const swarnimAt=(x,z,margin=0)=>insideWithMargin(x,z,swarnimWorld,margin);
export const toCivic=(x,z)=>worldToSite(civicOrigin,x,z);
export const fromCivic=(u,v)=>siteToWorld(civicOrigin,u,v);
export const UNDERPASS_ID=530732470;
export const UNDERPASS_IDS=new Set([UNDERPASS_ID,326048215]);
// The second crossing of the Central Vista: G Road, one bore each way,
// rebuilt with the same portal, mural and lighting design as GH Road.
export const GUNDERPASS_ID=338754931;
export const GUNDERPASS_IDS=new Set([GUNDERPASS_ID,386748566]);
// Parallel frontage ways belonged to the same black-marked crossing.
export const UNDERPASS_FRONTAGE_IDS=new Set([1262421473,1262421474,1262427840,1262427841]);
export const SURFACE_SIDE_ROAD_IDS=new Set([62548018,326048217]);
const trenchShape={leftPortal:-66,rightPortal:90,ramp:145,halfWidth:11.5,roadWidth:8.5,medianWidth:1.2,pierWidth:.8,kerbOffset:9.625,walkInner:9.75,roofTop:-.08,roofThickness:.65};
export const UNDERPASS={...trenchShape,centreV:1777};
export const GUNDERPASS={...trenchShape,centreV:968};
const TRENCHES=[UNDERPASS,GUNDERPASS];
// Pick the trench a civic point belongs to: inside its u span and near its
// centre line. Falls back to GH Road for legacy callers far from either.
function trenchFor(x,z){const p=toCivic(x,z);let best=null,bestD=Infinity;for(const t of TRENCHES){if(p.u<t.leftPortal-t.ramp-8||p.u>t.rightPortal+t.ramp+8)continue;const d=Math.abs(p.v-t.centreV);if(d<=t.halfWidth+6&&d<bestD){bestD=d;best=t;}}return best;}
// Both bores of each trench run on the same side as their GH counterparts:
// the east→west way keeps the northern carriageway.
export const underpassLaneV=id=>{const t=UNDERPASS_IDS.has(id)?UNDERPASS:GUNDERPASS_IDS.has(id)?GUNDERPASS:UNDERPASS,bore=t===UNDERPASS?(id===UNDERPASS_ID?1:-1):(id===GUNDERPASS_ID?1:-1);return t.centreV+bore*(t.roadWidth/2+t.medianWidth/2);};
function trenchHeight(t,x,z){
  const {u}=toCivic(x,z),distance=u<0?Math.max(0,t.leftPortal-u):Math.max(0,u-t.rightPortal),s=Math.min(1,distance/t.ramp);
  return -5.7+5.952*(s*s*(3-2*s));
}
export function underpassHeight(x,z){return trenchHeight(trenchFor(x,z)||UNDERPASS,x,z);}
export function underpassHeightAt(t,x,z){return trenchHeight(t,x,z);}
export const roadElevation=(road,x,z)=>road.underpass?trenchHeight(road.underpassTrench===2?GUNDERPASS:UNDERPASS,x,z):(road.surfaceHeight??(['footway','path','pedestrian','cycleway'].includes(road.kind)? .2+(road.width||3)*.004:GROUND_ROAD_Y));
export function underpassAt(x,z,margin=0){const p=toCivic(x,z);return TRENCHES.some(t=>p.u>t.leftPortal-t.ramp-margin&&p.u<t.rightPortal+t.ramp+margin&&Math.abs(p.v-t.centreV)<t.halfWidth+margin);}
export function underpassOpenAt(x,z){const p=toCivic(x,z);return TRENCHES.some(t=>p.u>t.leftPortal-t.ramp&&p.u<t.rightPortal+t.ramp&&Math.abs(p.v-t.centreV)<t.halfWidth&&(p.u<t.leftPortal||p.u>t.rightPortal));}
export function underpassLaneAt(x,z,margin=0){const p=toCivic(x,z);return TRENCHES.some(t=>p.u>t.leftPortal-t.ramp&&p.u<t.rightPortal+t.ramp&&Math.abs(p.v-t.centreV)<t.halfWidth&&[...(t===UNDERPASS?UNDERPASS_IDS:GUNDERPASS_IDS)].some(id=>Math.abs(p.v-underpassLaneV(id))<t.roadWidth/2-margin));}
export function underpassLaneAtTrench(t,x,z,margin=0){const p=toCivic(x,z);return p.u>t.leftPortal-t.ramp-margin&&p.u<t.rightPortal+t.ramp+margin&&Math.abs(p.v-t.centreV)<t.halfWidth+margin&&[...(t===UNDERPASS?UNDERPASS_IDS:GUNDERPASS_IDS)].some(id=>Math.abs(p.v-underpassLaneV(id))<t.roadWidth/2-margin);}
export function underpassMedianHalf(u,t=UNDERPASS){const start=t.leftPortal-t.ramp,end=t.rightPortal+t.ramp;return t.medianWidth/2*Math.max(0,Math.min(1,(u-start)/14,(end-u)/14));}
export function underpassBlocked(x,z,r=.38){const t=trenchFor(x,z);if(!t)return false;const p=toCivic(x,z),d=Math.abs(p.v-t.centreV);return d>t.halfWidth-.15-r||d<underpassMedianHalf(p.u,t)+r;}
export function underpassWalkHeight(x,z){const t=trenchFor(x,z)||UNDERPASS,p=toCivic(x,z);return trenchHeight(t,x,z)+(Math.abs(p.v-t.centreV)>t.walkInner?.188:.008);}
// Cut the approaches outside the red roads, preserving their bridge decks.
export const underpassApproaches=(t=UNDERPASS)=>[[t.leftPortal-t.ramp,t.leftPortal],[t.rightPortal,t.rightPortal+t.ramp]];
const trenchCuts=t=>underpassApproaches(t).map(([a,b])=>[[a,t.centreV-t.halfWidth],[b,t.centreV-t.halfWidth],[b,t.centreV+t.halfWidth],[a,t.centreV+t.halfWidth]].map(p=>{const w=fromCivic(...p);return[w.x,w.z];}));
export const underpassCuts=[...trenchCuts(UNDERPASS),...trenchCuts(GUNDERPASS)];
export function applySwarnimRoads(roads){
  return roads.filter(r=>!UNDERPASS_FRONTAGE_IDS.has(r.id)).map(r=>{
    // Both mapped one-way carriageways of each crossing descend together.
    // Leaving either at ground level draws a second road across the trench.
    const trench=UNDERPASS_IDS.has(r.id)?UNDERPASS:GUNDERPASS_IDS.has(r.id)?GUNDERPASS:null;
    if(trench){
      if(r.underpassAligned)return r;
      const start=trench.leftPortal-trench.ramp,end=trench.rightPortal+trench.ramp;
      const align=([x,z])=>{const p=toCivic(x,z),distance=Math.max(start-p.u,p.u-end,0),t=Math.min(1,distance/65),blend=1-t*t*(3-2*t),w=fromCivic(p.u,p.v+(underpassLaneV(r.id)-p.v)*blend);return[w.x,w.z];};
      return{...r,underpass:true,underpassAligned:true,underpassTrench:trench===GUNDERPASS?2:1,tunnel:true,sidewalkSides:[],width:trench.roadWidth,laneCount:2,onewayLanes:2,pts:r.pts.flatMap((b,i)=>{
        if(!i)return[align(b)];const a=r.pts[i-1],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2));return Array.from({length:n},(_,k)=>align([a[0]+(b[0]-a[0])*(k+1)/n,a[1]+(b[1]-a[1])*(k+1)/n]));
      })};
    }
    return r;
  });
}
