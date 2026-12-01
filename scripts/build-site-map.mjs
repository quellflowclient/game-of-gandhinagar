// Builds docs/site-map.html: a detailed 2D reference map of every game
// location, generated from the same geometry the game actually builds.
// Run: node scripts/build-site-map.mjs
import fs from 'node:fs';
import * as THREE from 'three';

const noop=()=>{};globalThis.matchMedia=()=>({matches:false});
globalThis.document={createElement(){const canvas={width:1,height:1};const context=new Proxy({canvas,createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop}),measureText:t=>({width:String(t).length*8}),createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(o,k)=>k in o?o[k]:noop});canvas.getContext=()=>context;return canvas;}};

const {buildSwarnim}=await import('../src/world/sites/swarnim.js');
const {createLiveMap}=await import('../src/world/live-map.js');
const {alignMetroRoads}=await import('../src/world/metro-road-clearance.js');
const {placePos,placeById,toLocal}=await import('../src/data/places.js');
const {fromCivic,toCivic,UNDERPASS,GUNDERPASS,underpassLaneV,UNDERPASS_ID,UNDERPASS_IDS,GUNDERPASS_ID,GUNDERPASS_IDS,swarnimWorld}=await import('../src/world/swarnim-layout.js');
const {CAMPUS_BOUNDARY,CAMPUS_DRIVES,GARDEN_PROMENADE,GARDEN_PATHS,FOUR_GARDENS,HOSTEL_YARD,GARDEN_CENTRE,GARDEN_HUB,INSIDE_PARKING,PHOTO_YAW}=await import('../src/world/sites/ldrp-reference.js');
const {MARKET_SHOPS,shopPlot,marketPoint,toMarket,MARKET,LDRP_PLAY_AREA}=await import('../src/world/sites/ldrp-market-layout.js');
const {K}=await import('../src/world/sites/kit.js');
const {MAHATMA,CAMPUS_ROAD,CAMPUS_GATES,SITE_BEDS,SITE_BENCHES,SITE_TREES,bedOutline,siteToWorld,worldToSite}=await import('../src/world/mahatma-layout.js');
const {applyGameContent}=await import('../src/systems/apply-game-content.js');
const geo=JSON.parse(fs.readFileSync(new URL('../src/data/destination-geography.json',import.meta.url)));
const city=JSON.parse(fs.readFileSync(new URL('../public/data/gandhinagar-live.json',import.meta.url)));

applyGameContent();
const map=alignMetroRoads(createLiveMap(city));
const scene=new THREE.Scene();
const park=buildSwarnim(scene,map,placePos(placeById('swarnim')));

// ---------- projection helpers ----------
const ORIGIN={lat:23.195,lon:72.645},RAD=Math.PI/180,R=6371000,KX=RAD*R*Math.cos(ORIGIN.lat*RAD);
const toLatLon=(x,z)=>({lat:ORIGIN.lat-z/(RAD*R),lon:ORIGIN.lon+x/KX});
const ll=(x,z)=>{const p=toLatLon(x,z);return `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`;};
const toWorldLatLon=(lat,lon)=>{const p=toLocal(lat,lon);return[p.x,p.z];};

// ---------- svg helpers ----------
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// Fit a viewBox tightly around sample points (y flips because world z is positive-south).
function fitBox(pts,pad=40){
  const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]);
  const x0=Math.min(...xs)-pad,x1=Math.max(...xs)+pad,z0=Math.min(...zs)-pad,z1=Math.max(...zs)+pad;
  const w=x1-x0,h=z1-z0,extra=Math.max(w,h)*.06;
  return `${x0-extra} ${-z1-extra} ${w+2*extra} ${h+2*extra}`;
}
let uid=0;
const T=(x,z,text,{size=11,fill='#333',anchor='middle',weight=600,bg=null,angle=0}={})=>{
  const id=++uid;
  const w=text.length*size*.62;
  return `${angle?`<g transform="rotate(${angle} ${x.toFixed(1)} ${(-z).toFixed(1)})">`:''}`+
  `${bg?`<rect x="${(x-w/2-3).toFixed(1)}" y="${(-z-size*.85).toFixed(1)}" width="${(w+6).toFixed(1)}" height="${(size*1.5).toFixed(1)}" rx="3" fill="${bg}" opacity=".85"/>`:''}`+
  `<text id="t${id}" x="${x.toFixed(1)}" y="${(-z).toFixed(1)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" font-family="Inter,system-ui">${esc(text)}</text>${angle?'</g>':''}`;
};
const poly=(pts,attrs)=>`<polygon points="${pts.map(([x,z])=>`${x.toFixed(1)},${(-z).toFixed(1)}`).join(' ')}" ${attrs}/>`;
const line=(pts,attrs)=>`<polyline points="${pts.map(([x,z])=>`${x.toFixed(1)},${(-z).toFixed(1)}`).join(' ')}" fill="none" ${attrs}/>`;
const circle=(x,z,r,attrs)=>`<circle cx="${x.toFixed(1)}" cy="${(-z).toFixed(1)}" r="${r.toFixed(1)}" ${attrs}/>`;
const dot=(x,z,r,fill,title)=>`<circle cx="${x.toFixed(1)}" cy="${(-z).toFixed(1)}" r="${r}" fill="${fill}"${title?`><title>${esc(title)}</title></circle>`:'>'}`;
const label=(x,z,text,o)=>T(x,z,text,o);

function svg(id,viewBox,body,height=560){
  return `<div class="mapwrap"><svg id="${id}" viewBox="${viewBox}" data-h="${height}" style="height:${height}px">${body}</svg><div class="hint">scroll = zoom · drag = pan</div></div>`;
}

// ================= 1. City overview =================
function cityOverview(){
  const b=city.bounds;
  let body='';
  body+=poly([toWorldLatLon(b.west,b.south),toWorldLatLon(b.east,b.south),toWorldLatLon(b.east,b.north),toWorldLatLon(b.west,b.north)],'fill="#dfe7d2"');
  const SC=4.5; // strokes are drawn fatter so the city-scale overview stays readable; zoom in for true widths
  for(const p of city.parks||[])if(p.pts.length>3)body+=poly(p.pts.slice(0,-1),'fill="#c9e2af" stroke="#9dbd82" stroke-width="6"');
  for(const w of city.water||[])if(w.closed&&w.pts.length>3)body+=poly(w.pts.slice(0,-1),'fill="#a8cfe0" stroke="#7db3c9" stroke-width="5"');else if(w.pts?.length)body+=line(w.pts,'stroke="#a8cfe0" stroke-width="14" stroke-linecap="round"');
  const casing=[],fill=[];
  for(const r of city.roads||[]){
    if(['service','footway','path','cycleway','pedestrian','steps'].includes(r.kind))continue; // overview keeps major streets; lanes live in the site maps
    const width={trunk:22,primary:18,secondary:13,tertiary:10,residential:7,unclassified:6,service:4.5}[r.kind]||5;
    const stroke=r.kind==='trunk'?'#e6b23c':r.kind==='primary'?'#e8cf7a':'#fdfdfb';
    if(['trunk','primary','secondary'].includes(r.kind))casing.push(line(r.pts,`stroke="#a8b39a" stroke-width="${width*SC+SC*4.5}" stroke-linecap="round" join="round"`));
    fill.push(line(r.pts,`stroke="${stroke}" stroke-width="${width*SC}" stroke-linecap="round" join="round"><title>${esc(r.kind)} way ${r.id}</title></polyline>`));
  }
  // Casing pass first, then the white street fill, so streets read on the land.
  body+=casing.join('')+fill.join('');
  // Overview stays light: individual buildings appear in the per-site maps below.
  // for(const bl of city.buildings||[])body+=poly(...);
  for(const m of city.metro||[])body+=line(m.pts,'stroke="#7a5fb0" stroke-width="27" stroke-dasharray="120 60"');
  for(const st of city.stations||[])body+=dot(st.pos[0],st.pos[1],80,'#7a5fb0',`Metro station ${st.name||st.id}`);
  for(const p of city.places||[])body+=dot(p.pos[0],p.pos[1],95,'#c2452f',p.name||p.id);
  const labels=[['ldrp','LDRP-ITR · Sector 15'],['dandi','Mahatma Mandir'],['swarnim','Swarnim Park'],['swagat','Swagat Mall'],['gift','GIFT City'],['lakegarden','Sector 1 Lake Garden'],['akshardham','Akshardham'],['sarita','Sarita Udyan']].map(([id,text])=>{
    const w=placePos(placeById(id));return label(w.x,w.z-55,text,{size:130,fill:'#3c4a34',weight:800});
  }).join('');
  const frame=[toWorldLatLon(city.bounds.south,city.bounds.west),toWorldLatLon(city.bounds.north,city.bounds.east)];
  return {body:body+labels,viewBox:fitBox(frame,60)};
}

// ================= 2. Swarnim Park =================
function swarnimSection(){
  const f={toWorld:(u,v)=>fromCivic(u+placePos(placeById('swarnim')).x*0,0),};
  const toLocalCivic=(u,v)=>{const w=fromCivic(u,v),p=park.frame.toLocal(w.x,w.z);return[p.u,p.v];};
  let body='';
  // lawn + source plots
  body+=poly(park.plots[0].pts,'fill="#c9e2af" stroke="#8fb46f" stroke-width="2"');
  // fence runs and gates
  for(const r of park.border.runs)body+=line(r,'stroke="#8a6b3a" stroke-width="3"');
  const gateRows=[];
  park.border.gates.forEach((g,i)=>{
    body+=line([g.a,g.b],'stroke="#2f8f4e" stroke-width="7" stroke-linecap="round"');
    const c=g.centre,w=fromCivic(0,0); // label
    body+=dot(c[0],c[1],5,'#2f8f4e',`Gate ${i+1} · ${g.width.toFixed(1)} m wide`);
    body+=T(c[0],c[1],`G${i+1}`,{size:10,fill:'#fff',weight:800});
    const world=park.frame.toWorld(...c),p=toLatLon(world.x,world.z);
    const cv=toCivic(world.x,world.z);
    gateRows.push({n:i+1,width:g.width,c,civic:[cv.u,cv.v],geo:`${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`});
  });
  // paths
  for(const p of park.paths)body+=line(p.pts,`stroke="#e8dcc0" stroke-width="${p.width}" stroke-linecap="round" opacity=".95"`);
  // mounds
  for(const m of park.details.mounds){
    body+=circle(m.u,m.v,m.r,'fill="#b7cf95" stroke="#8fae6c" stroke-width="1.5"');
    body+=T(m.u,m.v,`hill ${(m.h).toFixed(1)}m`,{size:9,fill:'#5b6e47'});
  }
  // activity areas (real planned positions)
  for(const a of park.details.activityAreas){
    body+=poly(a.screenPoly,'fill="#d7bd91" stroke="#a98f60" stroke-width="2" opacity=".9"');
    body+=poly(a.poly,'fill="none" stroke="#a98f60" stroke-width="1.4" stroke-dasharray="5 4"');
    body+=T(a.u,a.v,'Open gym · play area',{size:10,fill:'#7a5c2e',bg:'#f5ecd7'});
    body+=T(a.u,a.v-20,`entry ${(a.entrance.width).toFixed(1)} m`,{size:9,fill:'#7a5c2e'});
  }
  // trench + underpasses (both crossings)
  const trenchSpecs=[
    {key:'GH Road Underpass',t:UNDERPASS,ids:UNDERPASS_IDS,west:UNDERPASS_ID,east:326048215,sign:'સ્વર્ણિમ અંડરપાસ'},
    {key:'G Road Underpass',t:GUNDERPASS,ids:GUNDERPASS_IDS,west:GUNDERPASS_ID,east:386748566,sign:'જી રોડ અંડરપાસ'},
  ];
  for(const s of trenchSpecs){
    const t=s.t,start=t.leftPortal-t.ramp,end=t.rightPortal+t.ramp;
    const rect=[[start,t.centreV-t.halfWidth],[end,t.centreV-t.halfWidth],[end,t.centreV+t.halfWidth],[start,t.centreV+t.halfWidth]].map(([u,v])=>toLocalCivic(u,v));
    body+=poly(rect,'fill="#b9b4a6" stroke="#8d897d" stroke-width="1.5" opacity=".85"');
    // bores (asphalt)
    for(const id of s.ids){
      const laneV=underpassLaneV(id);
      const bore=[[start,laneV-t.roadWidth/2],[end,laneV-t.roadWidth/2],[end,laneV+t.roadWidth/2],[start,laneV+t.roadWidth/2]].map(([u,v])=>toLocalCivic(u,v));
      body+=poly(bore,'fill="#5c6058" opacity=".95"');
      body+=T((start+end)/2-60,laneV,id===s.west?'bore · one-way west':`bore · one-way east`,{size:9,fill:'#e8e6de',angle:0});
    }
    // median
    const med=[[start,t.centreV-.6],[end,t.centreV-.6],[end,t.centreV+.6],[start,t.centreV+.6]].map(([u,v])=>toLocalCivic(u,v));
    body+=poly(med,'fill="#e3b932" opacity=".9"');
    // portals
    for(const u of [t.leftPortal,t.rightPortal]){
      const a=toLocalCivic(u,t.centreV-t.halfWidth),b=toLocalCivic(u,t.centreV+t.halfWidth);
      body+=line([a,b],'stroke="#c2452f" stroke-width="5"');
      body+=T(...toLocalCivic(u,t.centreV+t.halfWidth+16),`portal`,{size:10,fill:'#a03325',bg:'#f6e3dc'});
    }
    // walk ledges
    for(const side of [-1,1]){
      const off=(t.walkInner+t.halfWidth)/2;
      const a=toLocalCivic(start,t.centreV+side*off),b=toLocalCivic(end,t.centreV+side*off);
      body+=line([a,b],'stroke="#cfc8b4" stroke-width="3.4" stroke-dasharray="8 5"');
    }
    body+=T(...toLocalCivic((t.leftPortal+t.rightPortal)/2,t.centreV-25),s.key,{size:13,fill:'#514c40',bg:'#f3efdf',weight:800});
  }
  // side-road decks over the trenches
  for(const id of [62548018,326048217]){
    const r=map.roads.find(r=>r.id===id);
    if(r)body+=line(r.pts,'stroke="#9db3b8" stroke-width="9" opacity=".9"');
  }
  // benches from the real build, drawn in the park frame
  for(const s of park.seats){const p=park.frame.toLocal(s.x,s.z);body+=dot(p.u,p.v,2.4,'#8a6b3a',`Bench · yaw ${(s.yaw*180/Math.PI).toFixed(0)}°`);}
  const benches=body+T(...toLocalCivic(0,900),'North entrance',{size:10,fill:'#666'})+T(...toLocalCivic(0,2860),'South end · Gandhi Garden side',{size:10,fill:'#666'});
  const counts=park.counts;
  const table=`<table class="details"><tr><th>Gate</th><th>Width</th><th>Civic u,v</th><th>Lat, Lon</th></tr>${gateRows.map(g=>`<tr><td>G${g.n}</td><td>${g.width.toFixed(1)} m</td><td>${g.civic[0].toFixed(1)}, ${g.civic[1].toFixed(1)}</td><td class="mono">${g.geo}</td></tr>`).join('')}</table>`;
  const spec=`<table class="details"><tr><th>Under-bridge</th><th>Portals (u)</th><th>Bores (civic v)</th><th>Road width</th><th>Roof clearance</th><th>Median</th><th>Walk ledges</th></tr>
  ${trenchSpecs.map(s=>{const clear=s.t.roofTop-.9-(-5.7);return `<tr><td><b>${s.key}</b> · ${s.sign}</td><td>${s.t.leftPortal} and ${s.t.rightPortal} (ramp ${s.t.ramp} m)</td><td>${underpassLaneV(s.west).toFixed(2)} west · ${underpassLaneV(s.east).toFixed(2)} east</td><td>${s.t.roadWidth} m</td><td>${clear.toFixed(2)} m</td><td>${s.t.medianWidth} m</td><td>both sides, ${s.t.halfWidth-(s.t.halfWidth-s.t.walkInner)/2-((s.t.halfWidth-s.t.walkInner)/2)} ledge</td></tr>`;}).join('')}</table>`;
  const swarnimWorldLocal=trenchSpecs.flatMap(s=>{const t=s.t,start=t.leftPortal-t.ramp,end=t.rightPortal+t.ramp;
    return [[start,t.centreV-t.halfWidth],[end,t.centreV-t.halfWidth],[end,t.centreV+t.halfWidth],[start,t.centreV+t.halfWidth]].map(([u,v])=>toLocalCivic(u,v));});
  const vb=fitBox([...park.plots[0].pts,...swarnimWorldLocal],60);
  return {svg:svg('map-swarnim',vb,benches,760),table:table+spec,counts};
}

// ================= 3. Mahatma Mandir =================
function mahatmaSection(){
  let body='';
  body+=circle(0,0,MAHATMA.promenadeOuter,'fill="#e9e4d2"');
  body+=circle(0,0,MAHATMA.waterOuter,'fill="#a8cfe0" stroke="#7db3c9" stroke-width="2"');
  body+=circle(0,0,MAHATMA.waterInner,'fill="#e9e4d2"');
  body+=circle(0,0,MAHATMA.bermOuter,'fill="#cfe3b8"');
  body+=circle(0,0,MAHATMA.courtOuter,'fill="#f3efe0" stroke="#c9c2ab" stroke-width="2"');
  body+=circle(0,0,MAHATMA.coneRadius,'fill="#d9cba8" stroke="#b8a87e" stroke-width="2"');
  body+=T(0,-8,'Salt Mount dome 40.5 m',{size:13,fill:'#6b5c34'});
  for(const b of SITE_BEDS)body+=poly(bedOutline(b),'fill="#c9e2af" stroke="#9dbd82" stroke-width="1.5"');
  for(const b of SITE_BENCHES)body+=dot(b.u,b.v,2.6,'#8a6b3a',`Bench · yaw ${(b.yaw*180/Math.PI).toFixed(0)}°`);
  for(const t of SITE_TREES)body+=dot(t.u,t.v,3.2,'#4f7a3a',`Tree`);
  // museum + convention plots
  body+=poly(MAHATMA.museumPlot,'fill="none" stroke="#a03325" stroke-width="3" stroke-dasharray="10 6"');
  body+=poly(MAHATMA.conventionPlot,'fill="none" stroke="#a03325" stroke-width="3" stroke-dasharray="10 6"');
  body+=poly(MAHATMA.convention,'fill="#dcd8cd" stroke="#b9b4a6" stroke-width="1.5"');
  body+=T(-60,240,'Convention Centre',{size:13,fill:'#514c40',bg:'#fff'});
  body+=T(0,-95,'Museum plot',{size:12,fill:'#a03325'});
  // campus road
  body+=line(CAMPUS_ROAD.path,'stroke="#9a9a8f" stroke-width="14" opacity=".85"');
  body+=T(-160,205,'Salt Mount Road (campus road)',{size:10,fill:'#666'});
  // bridge
  body+=line(MAHATMA.bridge.map(p=>[p[0],p[1]]),'stroke="#c9a45c" stroke-width="8"');
  body+=T(120,220,'Dandi Bridge → Swarnim Park',{size:11,fill:'#8a6b2a',bg:'#fff'});
  // gates
  const gateRows=[];
  CAMPUS_GATES.forEach((g,i)=>{
    const plot=g.plot==='museum'?MAHATMA.museumPlot:MAHATMA.conventionPlot;
    // gate at (u,v) on the plot edge — mark a circle
    body+=dot(g.u,g.v,6.5,'#2f8f4e',`${g.name} · ${g.width} m`);
    body+=T(g.u,g.v,`MG${i+1}`,{size:9,fill:'#fff',weight:800});
    const w=siteToWorld(placePos(placeById('dandi')),g.u,g.v),p=toLatLon(w.x,w.z);
    gateRows.push({n:i+1,name:g.name,width:g.width,u:g.u,v:g.v,geo:`${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`});
  });
  const table=`<table class="details"><tr><th>#</th><th>Campus gate</th><th>Width</th><th>Site u,v</th><th>Lat, Lon</th></tr>${gateRows.map(g=>`<tr><td>MG${g.n}</td><td>${esc(g.name)}</td><td>${g.width} m</td><td>${g.u}, ${g.v}</td><td class="mono">${g.geo}</td></tr>`).join('')}</table>`;
  return {svg:svg('map-mahatma',fitBox([...MAHATMA.museumPlot,...MAHATMA.conventionPlot,...CAMPUS_ROAD.path],60),body,620),table};
}

// ================= 4. LDRP campus + KH-5 market =================
function ldrpSection(){
  let body='';
  // campus boundary (photo frame)
  body+=poly(CAMPUS_BOUNDARY,'fill="#eef3e6" stroke="#7d8f6a" stroke-width="3"');
  for(const d of CAMPUS_DRIVES)body+=line(d.points,`stroke="#cfc8b4" stroke-width="${d.width}" stroke-linecap="round"`);
  body+=line(GARDEN_PROMENADE.points,'stroke="#e8dcc0" stroke-width="4.4" stroke-linecap="round"');
  for(const p of GARDEN_PATHS)body+=line(p.points,'stroke="#e8dcc0" stroke-width="3.6"');
  for(const gd of FOUR_GARDENS)body+=poly(gd,'fill="#c9e2af" stroke="#8fb46f" stroke-width="1.5"');
  body+=poly(HOSTEL_YARD,'fill="#e3ddcb" stroke="#b3ab92" stroke-width="1.5"');
  body+=T(500,180,'Hostel yard',{size:11,fill:'#77715e'});
  body+=dot(GARDEN_CENTRE[0],GARDEN_CENTRE[1],5,'#4f7a3a','Garden centre');
  // parking apron rect
  body+=poly(INSIDE_PARKING,'fill="#d8d5cc" stroke="#a9a496" stroke-width="1.5"');
  body+=T((INSIDE_PARKING[0][0]+INSIDE_PARKING[2][0])/2,(INSIDE_PARKING[0][1]+INSIDE_PARKING[2][1])/2,'Bike parking',{size:10,fill:'#6b675a'});
  // main gate openings (pedestrian left/east, bus right/west)
  body+=line([[-12,0],[12,0]],'stroke="#2f8f4e" stroke-width="9"');
  body+=T(6,-7,'pedestrian in',{size:10,fill:'#2f8f4e',bg:'#eaf4ea'});body+=T(-6,-7,'bus · exit',{size:10,fill:'#2f8f4e',bg:'#eaf4ea'});
  body+=T(0,-20,'LDRP main gate (24 m)',{size:12,fill:'#514c40',bg:'#f3efdf',weight:800});
  // stalls (market frame → photo frame via world round-trip)
  const origin=placePos(placeById('ldrp'));
  // photo-frame origin in world: same as ldrp-campus gateOrigin math
  const gateOrigin={x:origin.x-25+Math.sin(PHOTO_YAW)*(6.5),z:origin.z-87.93+Math.cos(PHOTO_YAW)*(6.5)};
  const toPhoto=(x,z)=>{const dx=x-gateOrigin.x,dz=z-gateOrigin.z,c=Math.cos(PHOTO_YAW),s=Math.sin(PHOTO_YAW);return[dx*c-dz*s,dx*s+dz*c];};
  const stallRows=[];
  for(const s of MARKET_SHOPS){
    const w=marketPoint(origin,s.u,s.v),[u,v]=toPhoto(w.x,w.z);
    body+=poly(shopPlot(s).map(([su,sv])=>{const p=marketPoint(origin,su,sv);return toPhoto(p.x,p.z);}),'fill="#f5e3c0" stroke="#b78a44" stroke-width="1.5"');
    body+=T(u,v,s.name,{size:10,fill:'#6b4e1e',bg:'#fdf6e8'});
    stallRows.push({id:s.id,name:s.name,kind:s.kind,menu:s.items.map(([n,pr])=>`${n} ₹${pr}`).join(', '),staff:s.staff,geo:ll(w.x,w.z)});
  }
  // play area bounds
  body+=poly([[LDRP_PLAY_AREA.minU,LDRP_PLAY_AREA.minV],[LDRP_PLAY_AREA.maxU,LDRP_PLAY_AREA.minV],[LDRP_PLAY_AREA.maxU,LDRP_PLAY_AREA.maxV],[LDRP_PLAY_AREA.minU,LDRP_PLAY_AREA.maxV]],'fill="none" stroke="#7a5fb0" stroke-width="2" stroke-dasharray="8 6"');
  body+=T(LDRP_PLAY_AREA.minU+40,LDRP_PLAY_AREA.minV+18,'exploration area bounds',{size:9,fill:'#7a5fb0'});
  // metro viaduct under the road, then KH-5 road (Road 5) through the market
  for(const m of map.metro||[]){const pts=m.pts.map(([x,z])=>toPhoto(x,z));body+=line(pts,'stroke="#7a5fb0" stroke-width="7" stroke-dasharray="30 16" opacity=".95"');}
  for(const id of [326054220,386749311,386751118,903991653]){const r=map.roads.find(r=>r.id===id);if(r){
    const pts=r.pts.map(([x,z])=>toPhoto(x,z));body+=line(pts,'stroke="#fdfdfb" stroke-width="15" opacity=".95"');body+=line(pts,'stroke="#c9c4b6" stroke-width="16" opacity=".35"');}}
  const table=`<table class="details"><tr><th>Stall</th><th>Type</th><th>Menu</th><th>People</th><th>Lat, Lon</th></tr>${stallRows.map(s=>`<tr><td><b>${esc(s.name)}</b></td><td>${s.kind}</td><td>${esc(s.menu)}</td><td>${esc(s.staff)}</td><td class="mono">${s.geo}</td></tr>`).join('')}</table>`;
  const ldrpPts=[...CAMPUS_BOUNDARY,...CAMPUS_DRIVES.flatMap(d=>d.points),...MARKET_SHOPS.flatMap(s=>shopPlot(s).map(([su,sv])=>{const p=marketPoint(origin,su,sv);return toPhoto(p.x,p.z);}))];
  return {svg:svg('map-ldrp',fitBox(ldrpPts,60),body,560),table};
}

// ================= 5. GIFT City =================
function giftSection(){
  const g=geo.gift;
  let body=poly(g.outline,'fill="#eef3e6" stroke="#2fb7a0" stroke-width="4"');
  const giftIds=new Set(g.buildingIds);
  for(const bl of city.buildings||[]){if(!giftIds.has(bl.id)&&bl.district!=='gift')continue;body+=poly(bl.pts.slice(0,-1),'fill="#dcd8cd" stroke="#b9b4a6" stroke-width="1"><title>Building</title></polygon>');}
  for(const r of city.roads||[]){
    const inB=r.pts.some(([x,z])=>x>g.bounds.minX-60&&x<g.bounds.maxX+60&&z>g.bounds.minZ-60&&z<g.bounds.maxZ+60);
    if(!inB)continue;const width={trunk:22,primary:18,secondary:13,tertiary:10}[r.kind]||6;
    body+=line(r.pts,`stroke="#fdfdfb" stroke-width="${width}" stroke-linecap="round"`);
  }
  for(const m of city.metro||[])if(m.pts.some(([x,z])=>x>g.bounds.minX&&x<g.bounds.maxX&&z>g.bounds.minZ&&z<g.bounds.maxZ))body+=line(m.pts,'stroke="#7a5fb0" stroke-width="6" stroke-dasharray="26 14"');
  const cx=(g.bounds.minX+g.bounds.maxX)/2,cz=(g.bounds.minZ+g.bounds.maxZ)/2;
  body+=T(cx-500,cz-800,'GIFT City · mapped boundary '+Math.round(g.areaM2).toLocaleString()+' m²',{size:48,fill:'#1d7268',bg:'#fff'});
  return {svg:svg('map-gift',`${g.bounds.minX-80} ${-g.bounds.maxZ-80} ${g.bounds.maxX-g.bounds.minX+160} ${g.bounds.maxZ-g.bounds.minZ+160}`,body,560),table:''};
}

// ================= 6. Swagat Mall =================
function swagatSection(){
  const o=placePos(placeById('swagat')),half=260;
  let body='';
  for(const p of city.parks||[])if(p.pts.some(([x,z])=>Math.abs(x-o.x)<half&&Math.abs(z-o.z)<half))body+=poly(p.pts.slice(0,-1),'fill="#c9e2af" stroke="#9dbd82" stroke-width="4"');
  for(const r of city.roads||[]){
    if(!r.pts.some(([x,z])=>Math.abs(x-o.x)<half&&Math.abs(z-o.z)<half))continue;
    const width={trunk:22,primary:18,secondary:13,tertiary:10}[r.kind]||5;
    body+=line(r.pts,`stroke="${r.kind==='trunk'?'#e6b23c':'#fdfdfb'}" stroke-width="${width}" stroke-linecap="round"`);
  }
  for(const bl of city.buildings||[])if(bl.pts.some(([x,z])=>Math.abs(x-o.x)<half&&Math.abs(z-o.z)<half))body+=poly(bl.pts.slice(0,-1),'fill="#dcd8cd" stroke="#b9b4a6" stroke-width="1.5"');
  body+=dot(o.x,o.z,14,'#c2452f','Swagat Holiday Mall');
  body+=T(o.x,o.z-40,'Swagat Holiday Mall · SG Highway, Sargasan',{size:16,fill:'#514c40',bg:'#fff'});
  return {svg:svg('map-swagat',`${o.x-half} ${-o.z-half-100} ${half*2} ${half*2+140}`,body,520),table:''};
}

// ================= assemble =================
const cityOv=cityOverview();
const sw=swarnimSection();
const mh=mahatmaSection();
const ld=ldrpSection();
const gf=giftSection();
const sg=swagatSection();

const css=`
:root{color-scheme:light}
body{margin:0;background:#f6f5f0;color:#2c2c26;font:15px/1.55 Inter,system-ui,sans-serif}
header{padding:26px 34px 10px}
h1{font-size:26px;margin:0 0 6px;letter-spacing:-.02em}
p.lead{color:#6a6a5e;margin:0 0 18px;max-width:880px}
section{padding:8px 34px 30px;border-top:1px solid #e3e1d6}
section h2{font-size:19px;margin:20px 0 4px}
section p.sub{color:#6a6a5e;margin:0 0 12px;font-size:13.5px}
.mapwrap{position:relative;border:1px solid #d9d6c8;border-radius:12px;overflow:hidden;background:#fff}
svg{display:block;width:100%;cursor:grab}
.hint{position:absolute;right:10px;bottom:8px;font-size:11px;color:#8b897d;background:#fffffff0;padding:3px 9px;border-radius:8px;pointer-events:none}
table.details{border-collapse:collapse;font-size:13px;margin:14px 0 8px;background:#fff;border:1px solid #e0ddcf;min-width:720px}
table.details th{background:#f0eee2;text-align:left;padding:7px 10px;border:1px solid #e0ddcf;font-weight:600}
table.details td{padding:6px 10px;border:1px solid #eceade;vertical-align:top}
td.mono{font-family:ui-monospace,Menlo,monospace;font-size:12px}
.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:12.5px;color:#55534a;margin:8px 0 12px}
.legend span{display:inline-flex;align-items:center;gap:6px}
.sw{width:18px;height:5px;border-radius:3px;display:inline-block}
.chips{display:flex;flex-wrap:wrap;gap:8px;font-size:12.5px;margin:4px 0 10px}
.chip{background:#eef2e4;border:1px solid #d7decb;border-radius:999px;padding:3px 12px;color:#4c5a42}
`;
const js=`
document.querySelectorAll('svg.map').forEach(svg=>{
  let vb=svg.getAttribute('viewBox').split(' ').map(Number),drag=null;
  const set=()=>svg.setAttribute('viewBox',vb.join(' '));
  svg.addEventListener('wheel',e=>{e.preventDefault();const s=e.deltaY>0?1.15:.87;
    const r=svg.getBoundingClientRect(),mx=vb[0]+(e.clientX-r.left)/r.width*vb[2],my=vb[1]+(e.clientY-r.top)/r.height*vb[3];
    vb=[mx-(mx-vb[0])*s,my-(my-vb[1])*s,vb[2]*s,vb[3]*s];set();},{passive:false});
  svg.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY];svg.setPointerCapture(e.pointerId);svg.style.cursor='grabbing';});
  svg.addEventListener('pointermove',e=>{if(!drag)return;const r=svg.getBoundingClientRect();vb[0]-=(e.clientX-drag[0])/r.width*vb[2];vb[1]-=(e.clientY-drag[1])/r.height*vb[3];drag=[e.clientX,e.clientY];set();});
  svg.addEventListener('pointerup',()=>{drag=null;svg.style.cursor='grab';});
  svg.addEventListener('dblclick',()=>{vb=svg.getAttribute('viewBox').split(' ').map(Number);set();});
});`;

const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gandhinagar · 2D site map with every detail</title><style>${css}</style></head>
<body>
<header>
 <h1>BRO — Beyond Reality Online — 2D site map · every location, every detail</h1>
 <p class="lead">Generated straight from the game's own geometry (same builders the 3D world uses). Wheel-zoom and drag any map. Use the gate numbers (G1…, MG1…) and the tables below each map when you ask for changes — every entry lists its exact position and width.</p>
 <div class="chips"><span class="chip">🚶 walkable</span><span class="chip">🚲 cycle roads</span><span class="chip">🚗 driving</span><span class="chip">🚇 metro transfer</span><span class="chip">🎸 concerts at GIFT venue</span></div>
</header>
<section><h2>1 · City overview — all live locations</h2>
<p class="sub">Trunk/primary = amber, secondary+ = white, metro = dashed purple, red dots = place pins. Buildings gray, parks green, water blue.</p>
<div class="legend"><span><i class="sw" style="background:#e6b23c"></i>highways</span><span><i class="sw" style="background:#fdfdfb;border:1px solid #ccc"></i>streets</span><span><i class="sw" style="background:#c9e2af"></i>parks</span><span><i class="sw" style="background:#a8cfe0"></i>water</span><span><i class="sw" style="background:#7a5fb0"></i>metro</span></div>
${svg('map-city',cityOv.viewBox,cityOv.body,640)}
</section>
<section><h2>2 · Swarnim Park (Central Vista) — fence, gates, paths, hills, both under-bridges</h2>
<p class="sub">Green = lawn · brown = fence panels · green bars = gates G1–${park.border.gates.length} · beige = walking paths · tan = open gym/play pockets · gray hatched = the two road trenches under the garden (GH Road and G Road), each with two one-way bores, portals (red), divider (yellow) and side walking ledges.</p>
<div class="legend"><span><i class="sw" style="background:#c9e2af"></i>lawn</span><span><i class="sw" style="background:#8a6b3a"></i>fence</span><span><i class="sw" style="background:#2f8f4e"></i>gates</span><span><i class="sw" style="background:#e8dcc0"></i>paths</span><span><i class="sw" style="background:#5c6058"></i>tunnel bores</span><span><i class="sw" style="background:#c2452f"></i>portals</span><span><i class="sw" style="background:#9db3b8"></i>side-road bridges over trench</span></div>
${sw.svg}
${sw.table}
<p class="sub">Built garden features: ${park.counts.trees} trees · ${park.counts.benches} benches · ${park.counts.lights} lamp posts · ${park.counts.mounds} grass hills · ${park.counts.fencePanels} fence panels · ${park.counts.screenTrees} screen trees around the gym pockets.</p>
</section>
<section><h2>3 · Mahatma Mandir &amp; Dandi Bridge — plots, gates, gardens</h2>
<p class="sub">Dashed red = museum &amp; convention plots · concentric rings = salt mound, court, berm, moat, promenade · gold = Dandi Bridge walking to Swarnim Park · green = gates MG1–MG${CAMPUS_GATES.length}.</p>
${mh.svg}
${mh.table}
</section>
<section><h2>4 · LDRP-ITR campus, KH-5 market and parking</h2>
<p class="sub">Main gate openings: pedestrian-in (east, ${'u 0.6–11.4'}) and bus/exit (west) — plus every stall with its menu and staff, bike parking, drives and gardens.</p>
${ld.svg}
${ld.table}
</section>
<section><h2>5 · GIFT City — mapped boundary and towers</h2>${gf.svg}</section>
<section><h2>6 · Swagat Holiday Mall — SG Highway at Sargasan</h2>${sg.svg}</section>
<script>${js}</script>
</body></html>`;

fs.writeFileSync(new URL('../docs/site-map.html',import.meta.url),html);
console.log('wrote docs/site-map.html,',Math.round(html.length/1024),'KB · gates:',park.border.gates.length,'· benches:',park.counts.benches,'· trees:',park.counts.trees);
