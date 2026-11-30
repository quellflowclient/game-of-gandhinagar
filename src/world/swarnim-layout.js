import {placePos,placeById} from '../data/places.js';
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
// Parallel frontage ways belonged to the same black-marked crossing.
export const UNDERPASS_FRONTAGE_IDS=new Set([1262421473,1262421474,1262427840,1262427841]);
export const SURFACE_SIDE_ROAD_IDS=new Set([62548018,326048217]);
export const UNDERPASS={leftPortal:-66,rightPortal:90,ramp:145,centreV:1777,halfWidth:11.5,roadWidth:8.5,medianWidth:1.2,pierWidth:.8,kerbOffset:9.625,walkInner:9.75,roofTop:-.08,roofThickness:.65};
export const underpassLaneV=id=>UNDERPASS.centreV+(id===UNDERPASS_ID?1:-1)*(UNDERPASS.roadWidth/2+UNDERPASS.medianWidth/2);
export function underpassHeight(x,z){
  const {u}=toCivic(x,z),distance=u<0?Math.max(0,UNDERPASS.leftPortal-u):Math.max(0,u-UNDERPASS.rightPortal),t=Math.min(1,distance/UNDERPASS.ramp);
  return -5.7+5.952*(t*t*(3-2*t));
}
export const roadElevation=(road,x,z)=>road.underpass?underpassHeight(x,z):(road.surfaceHeight??(.2+(road.width||13)*.004));
export function underpassAt(x,z,margin=0){const p=toCivic(x,z);return p.u>UNDERPASS.leftPortal-UNDERPASS.ramp-margin&&p.u<UNDERPASS.rightPortal+UNDERPASS.ramp+margin&&Math.abs(p.v-UNDERPASS.centreV)<UNDERPASS.halfWidth+margin;}
export function underpassOpenAt(x,z){const p=toCivic(x,z);return underpassAt(x,z)&&(p.u<UNDERPASS.leftPortal||p.u>UNDERPASS.rightPortal);}
export function underpassLaneAt(x,z,margin=0){const p=toCivic(x,z);return underpassAt(x,z)&&[...UNDERPASS_IDS].some(id=>Math.abs(p.v-underpassLaneV(id))<UNDERPASS.roadWidth/2-margin);}
export function underpassMedianHalf(u){const start=UNDERPASS.leftPortal-UNDERPASS.ramp,end=UNDERPASS.rightPortal+UNDERPASS.ramp;return UNDERPASS.medianWidth/2*Math.max(0,Math.min(1,(u-start)/14,(end-u)/14));}
export function underpassBlocked(x,z,r=.38){const p=toCivic(x,z),d=Math.abs(p.v-UNDERPASS.centreV);return d>UNDERPASS.halfWidth-.15-r||d<underpassMedianHalf(p.u)+r;}
export function underpassWalkHeight(x,z){const p=toCivic(x,z);return underpassHeight(x,z)+(Math.abs(p.v-UNDERPASS.centreV)>UNDERPASS.walkInner?.188:.008);}
// Cut the approaches outside the red roads, preserving their bridge decks.
export const underpassApproaches=[[UNDERPASS.leftPortal-UNDERPASS.ramp,UNDERPASS.leftPortal],[UNDERPASS.rightPortal,UNDERPASS.rightPortal+UNDERPASS.ramp]];
export const underpassCuts=underpassApproaches.map(([a,b])=>[[a,UNDERPASS.centreV-UNDERPASS.halfWidth],[b,UNDERPASS.centreV-UNDERPASS.halfWidth],[b,UNDERPASS.centreV+UNDERPASS.halfWidth],[a,UNDERPASS.centreV+UNDERPASS.halfWidth]].map(p=>{const w=fromCivic(...p);return[w.x,w.z];}));
export function applySwarnimRoads(roads){
  return roads.filter(r=>!UNDERPASS_FRONTAGE_IDS.has(r.id)).map(r=>{
    // Both mapped one-way carriageways descend together. Leaving either at
    // ground level draws a second road across the trench and bridge entrance.
    if(UNDERPASS_IDS.has(r.id)){
      if(r.underpassAligned)return r;
      const start=UNDERPASS.leftPortal-UNDERPASS.ramp,end=UNDERPASS.rightPortal+UNDERPASS.ramp;
      const align=([x,z])=>{const p=toCivic(x,z),distance=Math.max(start-p.u,p.u-end,0),t=Math.min(1,distance/65),blend=1-t*t*(3-2*t),w=fromCivic(p.u,p.v+(underpassLaneV(r.id)-p.v)*blend);return[w.x,w.z];};
      return{...r,underpass:true,underpassAligned:true,tunnel:true,sidewalkSides:[],width:UNDERPASS.roadWidth,laneCount:2,onewayLanes:2,pts:r.pts.flatMap((b,i)=>{
        if(!i)return[align(b)];const a=r.pts[i-1],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2));return Array.from({length:n},(_,k)=>align([a[0]+(b[0]-a[0])*(k+1)/n,a[1]+(b[1]-a[1])*(k+1)/n]));
      })};
    }
    return r;
  });
}
