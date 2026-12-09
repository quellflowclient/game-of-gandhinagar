import {h,openPanel,closePanel,toast} from './dom.js';
import {mapDestinations} from '../systems/map-destinations.js';
import {explorationCorners} from '../world/exploration-areas.js';
import './map.css';

export function openCityMap(app,focus){
 const destinations=mapDestinations(app.world),map=app.world.map,filters=new Set(['people','food','shops','events','cafes']);
 const canvas=h('canvas',{class:'map-canvas','aria-label':'City map. Choose a location using the buttons below.'}),list=h('div',{class:'map-destinations','aria-label':'Map destinations'});
 const search=h('input',{class:'map-search',type:'search',placeholder:'Find a place, club or shop…','aria-label':'Search map destinations',oninput:drawList});
 // Zoom is pixels per metre. Limits keep the whole city to a street level view.
 const ZMIN=.02,ZMAX=1.2,clampZ=z=>Math.max(ZMIN,Math.min(ZMAX,z));
 let zoom=focus?.x!=null ? .5 : .15,cx=focus?.x??app.player.position.x,cz=focus?.z??app.player.position.z,drag=null,full=false,initialFit=!focus,markers=[];
 let anim=0;
 // Zoom so the map point under (ax,ay) stays put; animated for buttons.
 function zoomAt(target,ax,ay,animate=false){
  const w=canvas.clientWidth,hh=canvas.clientHeight;if(!w||!hh)return;
  ax??=w/2;ay??=hh/2;target=clampZ(target);cancelAnimationFrame(anim);
  const apply=z=>{const wx=cx+(ax-w/2)/zoom,wz=cz+(ay-hh/2)/zoom;zoom=z;cx=wx-(ax-w/2)/zoom;cz=wz-(ay-hh/2)/zoom;draw();};
  if(!animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return apply(target);
  const from=zoom,start=performance.now(),step=now=>{const t=Math.min(1,(now-start)/220),e=1-Math.pow(1-t,3);apply(from*Math.pow(target/from,e));if(t<1)anim=requestAnimationFrame(step);};anim=requestAnimationFrame(step);
 }
 function panTo(x,z,targetZoom){
  cancelAnimationFrame(anim);const fx=cx,fz=cz,fzoom=zoom,tz=clampZ(targetZoom??zoom),start=performance.now();
  const step=now=>{const t=Math.min(1,(now-start)/320),e=1-Math.pow(1-t,3);cx=fx+(x-fx)*e;cz=fz+(z-fz)*e;zoom=fzoom*Math.pow(tz/fzoom,e);draw();if(t<1)anim=requestAnimationFrame(step);};anim=requestAnimationFrame(step);
 }
 const go=p=>{if(p.comingSoon)return toast(`${p.name} · Coming soon`);closePanel();app.travelTo(p.id);};
 const visible=p=>p.category==='place'||filters.has(p.category);
 function fit(){const points=destinations.filter(visible),xs=points.map(p=>p.x),zs=points.map(p=>p.z);if(!points.length)return;const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);cx=(minX+maxX)/2;cz=(minZ+maxZ)/2;zoom=Math.max(.015,Math.min(.8,(canvas.clientWidth-65)/Math.max(100,maxX-minX),(canvas.clientHeight-65)/Math.max(100,maxZ-minZ)));}
 function draw(){
  const w=canvas.clientWidth,hh=canvas.clientHeight;if(!w||!hh)return;if(initialFit){fit();initialFit=false;}
  const ratio=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(w*ratio);canvas.height=Math.round(hh*ratio);const c=canvas.getContext('2d');c.setTransform(ratio,0,0,ratio,0,0);
  const X=x=>w/2+(x-cx)*zoom,Y=z=>hh/2+(z-cz)*zoom;
  c.fillStyle='#eef0e4';c.fillRect(0,0,w,hh);
  const polygon=(pts,fill)=>{c.fillStyle=fill;c.beginPath();pts.forEach(([x,z],i)=>i?c.lineTo(X(x),Y(z)):c.moveTo(X(x),Y(z)));c.closePath();c.fill();};
  for(const p of map.parks)polygon(p.pts,'#cfdec0');
  for(const b of map.buildings){c.beginPath();for(const ring of [b.pts,...(b.holes||[])]){ring.forEach(([x,z],i)=>i?c.lineTo(X(x),Y(z)):c.moveTo(X(x),Y(z)));c.closePath();}c.fillStyle='#aab9b2';c.fill('evenodd');}
  for(const water of map.water){if(water.closed)polygon(water.pts,'#a8cfd4');else{c.strokeStyle='#a8cfd4';c.lineWidth=Math.max(3,110*zoom);c.beginPath();water.pts.forEach(([x,z],i)=>i?c.lineTo(X(x),Y(z)):c.moveTo(X(x),Y(z)));c.stroke();}}
  c.lineCap='round';for(const road of map.roads){if(!['motorway','trunk','primary','secondary','tertiary'].includes(road.kind))continue;c.strokeStyle='#fff';c.lineWidth=road.kind==='tertiary'?1.5:3;c.beginPath();road.pts.forEach(([x,z],i)=>i?c.lineTo(X(x),Y(z)):c.moveTo(X(x),Y(z)));c.stroke();}
  c.strokeStyle='#aa9166';c.lineWidth=1;c.setLineDash([5,4]);for(const ring of explorationCorners()){c.beginPath();ring.forEach((p,i)=>i?c.lineTo(X(p.x),Y(p.z)):c.moveTo(X(p.x),Y(p.z)));c.closePath();c.stroke();}c.setLineDash([]);
  markers=[];const labels=[];
  for(const p of destinations.filter(visible)){
   const x=X(p.x),y=Y(p.z);if(x<0||x>w||y<0||y>hh)continue;markers.push({x,y,p});c.fillStyle='#'+p.color.toString(16).padStart(6,'0');c.beginPath();c.arc(x,y,p.category==='place'||p.category==='events'?6:4,0,Math.PI*2);c.fill();c.strokeStyle='#fff';c.lineWidth=2;c.stroke();
   c.font='600 10px Inter, sans-serif';c.textAlign='left';const label=p.comingSoon?`${p.name} · Coming soon`:p.name,width=Math.min(w-16,c.measureText(label).width),lx=Math.max(8,Math.min(w-width-8,x+9)),ly=y-11,rect={x:lx,y:ly-11,w:width,h:15};
   if(ly>14&&ly<hh-28&&!labels.some(b=>rect.x<b.x+b.w+6&&rect.x+rect.w+6>b.x&&rect.y<b.y+b.h+4&&rect.y+rect.h+4>b.y)){c.fillStyle='#f9fbf2e8';c.fillRect(lx-3,ly-11,width+6,16);c.fillStyle=p.comingSoon?'#7b6b4b':'#284e3c';c.fillText(label,lx,ly);labels.push(rect);}
  }
  if(filters.has('people')){c.fillStyle='#8676ac';for(const p of app.presenceMembers())if(Number.isFinite(p.x)&&Number.isFinite(p.z)){c.beginPath();c.arc(X(p.x),Y(p.z),3,0,Math.PI*2);c.fill();}}
  const me=app.player.position;c.save();c.translate(X(me.x),Y(me.z));c.rotate(-app.player.heading+Math.PI);c.fillStyle='#b85036';c.beginPath();c.moveTo(0,-8);c.lineTo(6,6);c.lineTo(-6,6);c.closePath();c.fill();c.restore();
  const meters=zoom>.5?100:zoom>.12?500:2000;c.fillStyle='#284e3c';c.fillRect(12,hh-18,meters*zoom,3);c.font='10px Inter,sans-serif';c.fillText(meters>=1000?`${meters/1000} km`:`${meters} m`,16+meters*zoom,hh-14);
 }
 function drawList(){
  const query=search.value.trim().toLowerCase();
  const matches=destinations.filter(p=>visible(p)&&`${p.name} ${p.detail||''}`.toLowerCase().includes(query));
  list.replaceChildren(...matches.map(p=>h('button',{
   type:'button',class:`map-destination${p.comingSoon?' coming-soon':''}`,
   'aria-label':p.comingSoon?`${p.name}, coming soon`:`Go to ${p.name}`,
   onclick:()=>go(p)
  },
   h('span',{class:'map-destination-dot',style:{background:'#'+p.color.toString(16).padStart(6,'0')}}),
   h('span',{},h('b',{},p.name),h('small',{},p.detail||'')),
   h('span',{class:'map-destination-action'},p.comingSoon?'Coming soon':app.player.areaId===p.area?'Go →':'Metro →')
  )));
  if(!matches.length)list.append(h('p',{class:'muted small'},'No matching destination.'));
 }
 // One finger pans, two fingers pinch-zoom around their midpoint, double-tap zooms in.
 const pointers=new Map();let pinch=null,lastTap=0;
 const local=e=>{const b=canvas.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};};
 const startPinch=()=>{const [a,b]=[...pointers.values()];pinch={dist:Math.max(10,Math.hypot(a.x-b.x,a.y-b.y)),zoom,mx:(a.x+b.x)/2,my:(a.y+b.y)/2};drag=null;};
 canvas.addEventListener('pointerdown',e=>{cancelAnimationFrame(anim);canvas.setPointerCapture(e.pointerId);const p=local(e);pointers.set(e.pointerId,p);
  if(pointers.size===2)startPinch();else if(pointers.size===1)drag={id:e.pointerId,x:p.x,y:p.y,cx,cz,moved:0};});
 canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;const p=local(e);pointers.set(e.pointerId,p);
  if(pinch&&pointers.size>=2){const [a,b]=[...pointers.values()],mx=(a.x+b.x)/2,my=(a.y+b.y)/2,d=Math.max(10,Math.hypot(a.x-b.x,a.y-b.y));
   // keep the world point under the fingers' midpoint fixed while zooming and panning
   const w=canvas.clientWidth,hh=canvas.clientHeight,wx=cx+(pinch.mx-w/2)/zoom,wz=cz+(pinch.my-hh/2)/zoom;
   zoom=clampZ(pinch.zoom*d/pinch.dist);cx=wx-(mx-w/2)/zoom;cz=wz-(my-hh/2)/zoom;pinch.mx=mx;pinch.my=my;draw();return;}
  if(drag?.id!==e.pointerId)return;drag.moved=Math.max(drag.moved,Math.hypot(p.x-drag.x,p.y-drag.y));cx=drag.cx-(p.x-drag.x)/zoom;cz=drag.cz-(p.y-drag.y)/zoom;draw();});
 const release=e=>{pointers.delete(e.pointerId);if(pointers.size<2)pinch=null;if(pointers.size===1){const [[id,p]]=[...pointers];drag={id,x:p.x,y:p.y,cx,cz,moved:99};}};
 canvas.addEventListener('pointerup',e=>{const wasDrag=drag?.id===e.pointerId?drag:null;release(e);if(!wasDrag||wasDrag.moved>=7||pointers.size)return;drag=null;
  const p=local(e),hit=markers.map(m=>({...m,d:Math.hypot(m.x-p.x,m.y-p.y)})).filter(m=>m.d<21).sort((a,b)=>a.d-b.d)[0];
  if(hit)return go(hit.p);
  const now=performance.now();if(now-lastTap<320){lastTap=0;zoomAt(zoom*1.8,p.x,p.y,true);}else lastTap=now;});
 canvas.addEventListener('pointercancel',e=>{release(e);drag=null;});canvas.addEventListener('lostpointercapture',e=>{pointers.delete(e.pointerId);if(pointers.size<2)pinch=null;});
 // Wheel / trackpad: proportional, centred on the cursor.
 canvas.addEventListener('wheel',e=>{e.preventDefault();const p=local(e),delta=e.deltaMode===1?e.deltaY*16:e.deltaY;zoomAt(zoom*Math.exp(-delta*(e.ctrlKey?.01:.0018)),p.x,p.y);},{passive:false});
 const sheet=h('div',{class:'map-wrap'},h('div',{class:'map-intro'},h('b',{},'Where do you want to go?'),h('p',{},'Tap a pin or choose a place below. Nearby stops take you straight there; another area starts a metro ride.')),
  h('div',{class:'chips'},...[["cafes","Cafes"],["food","Food"],["shops","Shops"],["events","Club & concerts"],["people","People"]].map(([id,label])=>h('button',{type:'button',class:'chip-btn on','aria-pressed':'true',onclick:e=>{filters.has(id)?filters.delete(id):filters.add(id);e.currentTarget.classList.toggle('on',filters.has(id));e.currentTarget.setAttribute('aria-pressed',String(filters.has(id)));draw();drawList();}},label))),
  h('div',{class:'map-area'},canvas,
   h('button',{type:'button',class:'map-all','aria-label':'Show all locations',onclick:()=>{const z=zoom,x=cx,zz=cz;fit();const t={x:cx,z:cz,zoom};zoom=z;cx=x;cz=zz;panTo(t.x,t.z,t.zoom);}},'Show all'),
   h('button',{type:'button',class:'map-full','aria-label':'Fullscreen map',onclick:()=>{full=!full;sheet.closest('.sheet').classList.toggle('full',full);requestAnimationFrame(draw);}},'⤢'),
   h('div',{class:'map-ctrl'},
    h('button',{type:'button',class:'map-locate','aria-label':'Recentre on me',onclick:()=>panTo(app.player.position.x,app.player.position.z,Math.max(.25,Math.min(.5,zoom)))},'◎'),
    h('div',{class:'map-zoom',role:'group','aria-label':'Zoom'},
     h('button',{type:'button','aria-label':'Zoom in',onclick:()=>zoomAt(zoom*1.5,null,null,true)},'+'),
     h('button',{type:'button','aria-label':'Zoom out',onclick:()=>zoomAt(zoom/1.5,null,null,true)},'−')))),
  search,list,h('p',{class:'muted small'},'Drag to move the map · pinch, scroll or + / − to zoom · double-tap to zoom in. Dashed lines show exploration limits.'),h('p',{class:'muted small'},'Map geometry: July 2026 · © OpenStreetMap contributors. Unmeasured building heights are approximate.'));
 openPanel('Gandhinagar map',sheet,{wide:true});drawList();requestAnimationFrame(draw);
 const resize=new ResizeObserver(()=>draw());resize.observe(canvas);const cleanup=new MutationObserver(()=>{if(!sheet.isConnected){resize.disconnect();cleanup.disconnect();}});cleanup.observe(document.body,{childList:true});
}
