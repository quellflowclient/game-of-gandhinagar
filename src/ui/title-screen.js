import {h} from './dom.js';
import {BRAND} from '../brand.js';
import {createTitleWorld} from './title-world.js';
import {openAppInstall,watchAppInstallState} from './app-install.js';

// Player-facing copy for the five starting areas (facts match the in-game world).
const AREAS={
 gift:{name:'GIFT City',tag:'Business district',about:'Glass towers and wide boulevards, with the GIFT Live arena and City Club.'},
 swarnim:{name:'Swarnim Park',tag:'Central Vista',about:'Open lawns, long walking paths and benches, connected on foot to Mahatma Mandir.'},
 dandi:{name:'Mahatma Mandir',tag:'Landmark',about:'The Mahatma Mandir campus, waterside walks and Dandi Bridge.'},
 swagat:{name:'Swagat Mall',tag:'SG Highway',about:'Swagat Holiday Mall at Sargasan, beside the Swagat flyover.'},
 ldrp:{name:'LDRP-ITR',tag:'College campus',about:'KSV campus in Sector 15, with chai and food stalls by the KH-5 junction.'},
};
const FEATURES=[['walk','Walk'],['ride','Ride'],['metro','Metro'],['meet','Meet']];
const ICONS={
 walk:'<circle cx="12" cy="4.5" r="2"/><path d="M10 21l2-6 2.5 2.5V21M8 12l2.5-4.5h3L16 12l2.5 1M11 7.5L9.5 14"/>',
 ride:'<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-7h5l3 7M10 10L8.5 6.5H6M15 10l1.5-3H19"/>',
 metro:'<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 11h12M9 17l-2 4M15 17l2 4M9.5 14h.01M14.5 14h.01"/>',
 meet:'<circle cx="8.5" cy="8" r="2.5"/><circle cx="16" cy="8" r="2.5"/><path d="M4 19c.5-3.2 2.2-5 4.5-5s4 1.8 4.5 5M12.5 15.2c.8-.8 2-1.2 3.5-1.2 2.3 0 4 1.8 4.5 5"/>',
 play:'<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
 pin:'<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0113 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
 user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.8 3.4-6 7-6s6.2 2.2 7 6"/>',
};
const icon=(name,cls='')=>{const span=h('span',{class:`bro-ico ${cls}`.trim(),'aria-hidden':'true'});span.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;return span;};
const area=id=>AREAS[id]||{name:id,tag:'',about:''};

// Phone backdrop above the sheet: a skyline of the selected start area, with
// the elevated metro running in front of it (it slows into the station, stops,
// then pulls away). viewBox 0 0 400 120; the viaduct deck sits at y 88.
const win=(x,y,cols,rows,dx=5,dy=6,seed=1)=>{let s='';for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const k=(r*7+c*3+seed)%5;if(k<3)s+=`<rect x="${x+c*dx}" y="${y+r*dy}" width="2.4" height="2.8" opacity="${k===0?.95:k===1?.6:.35}"/>`;}return s;};
const FAR=`<g fill="#10303e" opacity=".7"><rect x="4" y="74" width="20" height="46"/><rect x="26" y="64" width="14" height="56"/><rect x="42" y="80" width="22" height="40"/><rect x="336" y="70" width="18" height="50"/><rect x="356" y="78" width="26" height="42"/><rect x="384" y="66" width="16" height="54"/></g>`;
const NEAR=`<g fill="#0a2230"><rect x="0" y="104" width="400" height="16"/><circle cx="18" cy="104" r="8"/><circle cx="34" cy="106" r="6"/><circle cx="246" cy="105" r="7"/><circle cx="372" cy="104" r="8"/><circle cx="388" cy="106" r="6"/></g>`;
const SCENES={
 gift:`${FAR}
  <defs><linearGradient id="sky-glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a5d72"/><stop offset=".55" stop-color="#1a4152"/><stop offset="1" stop-color="#0f2b38"/></linearGradient></defs>
  <g fill="#143646"><rect x="78" y="56" width="22" height="64"/><rect x="104" y="44" width="18" height="76"/><rect x="300" y="50" width="20" height="70"/><rect x="324" y="62" width="16" height="58"/></g>
  <polygon points="160,120 160,16 174,6 188,16 188,120" fill="url(#sky-glass)"/>
  <polygon points="200,120 200,24 212,14 224,24 224,120" fill="url(#sky-glass)"/>
  <polyline points="160,16 174,6 188,16" fill="none" stroke="#e9c98a" stroke-width=".8" opacity=".8"/><polyline points="200,24 212,14 224,24" fill="none" stroke="#e9c98a" stroke-width=".8" opacity=".8"/>
  <rect x="172" y="4" width="4" height="3" fill="#ff6b5a"/><rect x="210" y="12" width="4" height="3" fill="#ff6b5a"/>
  <g class="bro-win" fill="#f6dc9f">${win(163,22,5,13,5,6,1)}${win(203,30,4,12,5,6,3)}${win(81,62,4,7,5,7,2)}${win(106,50,3,9,5,7,4)}${win(303,56,3,8,5,7,1)}</g>
  ${NEAR}`,
 swarnim:`${FAR}
  <rect x="60" y="96" width="290" height="10" fill="#14402f" opacity=".85"/>
  <g fill="#123a2c">${[70,92,114,136,158,250,272,294,316,338].map((x,i)=>`<circle cx="${x}" cy="${88-(i%3)*3}" r="${9+(i%2)*2}"/><rect x="${x-1}" y="${92-(i%3)*3}" width="2" height="12"/>`).join('')}</g>
  <g fill="#1b4252"><rect x="176" y="80" width="56" height="20" rx="2"/><rect x="170" y="76" width="68" height="5"/></g>
  <g fill="#f6dc9f"><rect x="182" y="86" width="8" height="8" opacity=".7"/><rect x="200" y="86" width="8" height="8" opacity=".9"/><rect x="218" y="86" width="8" height="8" opacity=".6"/></g>
  <g>${[82,124,166,244,286,328].map(x=>`<rect x="${x}" y="70" width="1.4" height="34" fill="#3b5f6b"/><circle cx="${x+.7}" cy="70" r="2.2" fill="#fff1c4"/><circle class="bro-lamp" cx="${x+.7}" cy="70" r="7" fill="#f6dc9f" opacity=".25"/>`).join('')}</g>
  <polygon points="350,104 372,70 394,104" fill="#183d4c" opacity=".8"/>
  ${NEAR}`,
 dandi:`${FAR}
  <defs><linearGradient id="sky-pyr" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2f5b6b"/><stop offset=".5" stop-color="#1d4150"/><stop offset="1" stop-color="#112c39"/></linearGradient><radialGradient id="sky-pyr-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f6dc9f" stop-opacity=".32"/><stop offset="1" stop-color="#f6dc9f" stop-opacity="0"/></radialGradient></defs>
  <ellipse cx="200" cy="40" rx="80" ry="38" fill="url(#sky-pyr-glow)"/>
  <rect x="60" y="78" width="92" height="26" fill="#173a49"/><rect x="60" y="76" width="92" height="3" fill="#e9c98a" opacity=".55"/>
  <g fill="#f6dc9f" opacity=".7">${win(66,84,15,2,5.8,8,2)}</g>
  <polygon points="146,108 200,26 254,108" fill="url(#sky-pyr)"/>
  <polyline points="146,108 200,26 254,108" fill="none" stroke="#e9c98a" stroke-opacity=".7" stroke-width="1"/>
  <rect x="190" y="94" width="20" height="14" fill="#f6dc9f" opacity=".5"/>
  <path d="M268 104 Q300 78 332 104" fill="none" stroke="#e9c98a" stroke-width="1.6" opacity=".8"/><path d="M268 104 Q300 84 332 104" fill="none" stroke="#2f5866" stroke-width="3"/>
  <rect x="260" y="104" width="140" height="6" fill="#163e52" opacity=".9"/><g class="bro-shimmer" fill="#f6dc9f" opacity=".5"><rect x="276" y="106" width="10" height=".8"/><rect x="300" y="107" width="14" height=".8"/><rect x="330" y="106" width="8" height=".8"/></g>
  ${NEAR}`,
 swagat:`${FAR}
  <rect x="104" y="46" width="180" height="58" fill="#163949"/><rect x="104" y="44" width="180" height="4" fill="#e9c98a" opacity=".6"/>
  <rect x="150" y="52" width="88" height="12" rx="2" fill="#0c2532"/><text x="194" y="61.5" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="8" font-weight="800" letter-spacing="1.5" fill="#f6dc9f">SWAGAT</text>
  <g fill="#7fe0d8" opacity=".35"><rect x="112" y="68" width="164" height="22"/></g>
  <g fill="#f6dc9f">${win(114,70,26,3,6.2,6.5,1)}</g>
  <path d="M0 98 C120 90 250 90 400 96" fill="none" stroke="#2c4f5d" stroke-width="6"/>
  <g class="bro-cars"><circle cx="40" cy="95" r="1.4" fill="#fff4c9"/><circle cx="120" cy="92.5" r="1.4" fill="#ff7a66"/><circle cx="210" cy="91.5" r="1.4" fill="#fff4c9"/><circle cx="300" cy="93" r="1.4" fill="#ff7a66"/></g>
  ${NEAR}`,
 ldrp:`${FAR}
  <rect x="94" y="50" width="210" height="54" fill="#173b4a"/><rect x="94" y="48" width="210" height="3" fill="#e9c98a" opacity=".5"/>
  <g fill="#f6dc9f">${win(100,56,33,6,6.2,7.4,2)}</g>
  <path d="M150 104 V86 Q199 52 248 86 V104" fill="none" stroke="#dfe8e1" stroke-width="3.2" opacity=".9"/>
  <path d="M150 86 Q199 52 248 86" fill="none" stroke="#e9c98a" stroke-width="1" opacity=".8"/>
  <g fill="#123a2c"><circle cx="74" cy="92" r="11"/><circle cx="322" cy="92" r="11"/><circle cx="340" cy="96" r="8"/></g>
  ${NEAR}`,
};
const RAIL=`<svg class="bro-rail" viewBox="0 0 400 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
 <defs><linearGradient id="sky-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#08202c" stop-opacity="0"/><stop offset="1" stop-color="#08202c" stop-opacity=".8"/></linearGradient>
  <linearGradient id="coach" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3f6f7"/><stop offset=".6" stop-color="#cdd6db"/><stop offset="1" stop-color="#9eabb3"/></linearGradient>
  <radialGradient id="beam" cx="0" cy=".5" r="1"><stop offset="0" stop-color="#fff4c9" stop-opacity=".7"/><stop offset="1" stop-color="#fff4c9" stop-opacity="0"/></radialGradient></defs>
 <g fill="#25495a">${[24,84,144,204,264,324,384].map(x=>`<rect x="${x-2.5}" y="93" width="5" height="27"/><rect x="${x-5}" y="91" width="10" height="3"/>`).join('')}</g>
 <rect x="0" y="88" width="400" height="4" fill="#3b6170"/><rect x="0" y="87" width="400" height="1.2" fill="#e9c98a" opacity=".8"/>
 <rect x="168" y="80" width="104" height="8" fill="#1c4150"/><rect x="168" y="68" width="104" height="2" fill="#e9c98a" opacity=".7"/><rect x="170" y="70" width="2" height="10" fill="#3b6170"/><rect x="268" y="70" width="2" height="10" fill="#3b6170"/>
 <rect x="168" y="80" width="104" height="1" fill="#f6dc9f" opacity=".6"/>
 <g class="bro-train">
  <ellipse cx="104" cy="82" rx="22" ry="7" fill="url(#beam)"/>
  ${[0,31,62].map((x,i)=>`<g transform="translate(${x} 0)">
   <path d="M${i===0?'3 75 Q0 75 0 79':'0 75'} V86 H29 V${i===2?'79 Q29 75 25 75':'75'} Z" fill="url(#coach)"/>
   <rect x="0" y="79.4" width="29" height="3.4" fill="#1f4e79"/>
   <g fill="#fff1c4">${[3,9,15,21].map(w=>`<rect x="${w}" y="79.8" width="4" height="2.6" rx=".5"/>`).join('')}</g>
   <rect x="${i===1?13:12.5}" y="77.6" width="3" height="8" fill="#9fb0ba" opacity=".9"/>
   <rect x="0" y="84" width="29" height="1" fill="#e2643a"/>
   <rect x="4" y="86" width="6" height="2" rx="1" fill="#1a2a33"/><rect x="19" y="86" width="6" height="2" rx="1" fill="#1a2a33"/>
  </g>`).join('')}
  <rect x="88.5" y="80.5" width="2" height="1.6" fill="#fff8dc"/><rect x="0" y="80.5" width="1.6" height="1.6" fill="#ff5a4a"/>
 </g>
 <rect x="0" y="92" width="400" height="28" fill="url(#sky-fade)"/>
</svg>`;
const sceneSvg=id=>`<svg class="bro-scene" viewBox="0 0 400 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${SCENES[id]||SCENES.dandi}</svg>`;
function skyline(){
 const d=h('div',{class:'bro-skyline','aria-hidden':'true'});
 d.innerHTML=`<div class="bro-scene-wrap"></div>${RAIL}`;
 let current='';
 d.show=id=>{
  if(id===current)return;current=id;
  const wrap=d.firstElementChild,old=[...wrap.children];
  wrap.insertAdjacentHTML('beforeend',sceneSvg(id));
  const next=wrap.lastElementChild;
  requestAnimationFrame(()=>{next.classList.add('on');old.forEach(o=>{o.classList.remove('on');setTimeout(()=>o.remove(),600);});});
 };
 return d;
}

export function createTitleScreen({places,signedIn,onPlay,onSignIn,onSignUp,onCharacter,world,renderer,scene,follow,cityObj,metro,lowEnd,tourMode}){
 let selected=places.some(p=>p.id==='dandi')?'dandi':places[0]?.id;
 let preview;
 const music=document.getElementById('music-mute');
 const pause=h('button',{type:'button',class:'bro-tool bro-pause','aria-label':'Pause or play the city preview'},h('span',{class:'bro-pause-glyph','aria-hidden':'true'}),h('span',{class:'label'},'Pause'));

 // Starting-area card (desktop / tablet).
 const nowIndex=h('span',{class:'bro-now-index'}),nowName=h('b',{class:'bro-now-name'}),nowTag=h('span',{class:'bro-now-tag'}),nowAbout=h('p',{class:'bro-now-about'});
 const placeMeta=h('span',{class:'bro-place-meta'});
 const playMode=h('span',{class:'bro-play-mode'},signedIn?'Continue with your character':'Explore as a visitor'),playArea=h('span',{class:'bro-play-area'}),playWhere=h('small',{},playMode,playArea);
 const play=h('button',{type:'button',class:'bro-play',onclick:()=>onPlay(selected)},
  h('span',{class:'bro-play-icon'},icon('play')),
  h('span',{class:'bro-play-text'},h('b',{},'PLAY'),playWhere),
  h('span',{class:'bro-play-arrow','aria-hidden':'true'},'→'));

 const buttons=[];
 const sky=skyline();
 // Phone picker: one card with ‹ › arrows, swipe, and a dot per area (no scrolling strip).
 const pickIndex=h('span',{class:'bro-pick-index','aria-hidden':'true'}),pickName=h('b',{}),pickTag=h('small',{});
 const pickBody=h('span',{class:'bro-pick-body'},pickIndex,h('span',{class:'bro-pick-text'},pickName,pickTag));
 const step=d=>{const i=places.findIndex(p=>p.id===selected);select(places[(i+d+places.length)%places.length].id,d);};
 const pickCard=h('div',{class:'bro-pick-card','aria-live':'polite'},pickBody);
 let swipeX=null;
 pickCard.addEventListener('pointerdown',e=>{swipeX=e.clientX;});
 pickCard.addEventListener('pointerup',e=>{if(swipeX===null)return;const dx=e.clientX-swipeX;swipeX=null;if(Math.abs(dx)>36)step(dx<0?1:-1);});
 pickCard.addEventListener('pointercancel',()=>{swipeX=null;});
 const dots=places.map(p=>h('button',{type:'button',class:'bro-dot','aria-label':`Start at ${area(p.id).name}`,onclick:()=>{const d=places.findIndex(q=>q.id===p.id)-places.findIndex(q=>q.id===selected);select(p.id,Math.sign(d));}}));
 const picker=h('div',{class:'bro-picker',role:'group','aria-label':'Choose starting area'},
  h('div',{class:'bro-pick-row'},
   h('button',{type:'button',class:'bro-pick-arrow','aria-label':'Previous area',onclick:()=>step(-1)},'‹'),
   pickCard,
   h('button',{type:'button',class:'bro-pick-arrow','aria-label':'Next area',onclick:()=>step(1)},'›')),
  h('div',{class:'bro-dots'},dots));
 function select(id,dir=0){
  selected=id;const a=area(id),place=places.find(p=>p.id===id),index=places.findIndex(p=>p.id===id);
  nowIndex.textContent=String(index+1).padStart(2,'0');nowName.textContent=a.name;nowTag.textContent=a.tag;nowAbout.textContent=a.about;
  placeMeta.textContent=place?.lat!=null?`${place.lat.toFixed(4)}° N · ${place.lon.toFixed(4)}° E`:'LIVE CITY PREVIEW';
  playArea.textContent=a.name;
  pickIndex.textContent=String(index+1).padStart(2,'0');pickName.textContent=a.name;pickTag.textContent=a.tag;
  dots.forEach((d,i)=>d.setAttribute('aria-pressed',String(i===index)));
  if(dir){pickBody.classList.remove('from-left','from-right');void pickBody.offsetWidth;pickBody.classList.add(dir>0?'from-right':'from-left');}
  for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.area===id));
  sky.show(id);
  preview?.setPlace(id);
 }

 const areaButtons=places.map((p,index)=>{
  const a=area(p.id);
  const b=h('button',{type:'button',class:'bro-area','data-area':p.id,'aria-label':`Start at ${a.name}`,'aria-pressed':'false',onclick:()=>select(p.id)},
   h('span',{class:'bro-area-index','aria-hidden':'true'},String(index+1).padStart(2,'0')),
   h('span',{class:'bro-area-text'},h('b',{},a.name),h('small',{},a.tag)));
  buttons.push(b);return b;
 });

 const root=h('div',{id:'landing',class:'game-title-screen'},
  h('div',{class:'bro-bg','aria-hidden':'true'},h('i',{class:'bro-glow g1'}),h('i',{class:'bro-glow g2'}),h('i',{class:'bro-stars'}),h('i',{class:'bro-stars s2'})),
  h('div',{class:'bro-shade','aria-hidden':'true'}),
  h('header',{class:'bro-header'},
   h('div',{class:'bro-mode'},h('span',{class:'bro-mode-mark','aria-hidden':'true'},'◈'),h('span',{class:'bro-live'},h('i',{'aria-hidden':'true'}),'Live 3D Gandhinagar')),
   h('div',{class:'bro-tools'},(()=>{const button=h('button',{type:'button',class:'bro-tool bro-install','aria-label':'Install BRO app',title:'Install app',onclick:openAppInstall},h('span',{class:'bro-install-label'},'Install app'));watchAppInstallState(installed=>{button.hidden=installed;});return button;})(),music,pause)),
  h('main',{class:'bro-main'},
   h('section',{class:'bro-hero'},
    h('h1',{class:'bro-logo-wrap'},h('img',{class:'bro-logo',src:BRAND.logo,alt:BRAND.name,width:BRAND.logoWidth,height:BRAND.logoHeight,fetchpriority:'high'})),
    h('p',{class:'bro-tagline',lang:'gu'},'આપણું શહેર. આપણી રમત.'),
    h('div',{class:'bro-hero-meta'},h('i',{class:'bro-signal','aria-hidden':'true'}),h('span',{},'LIVE CITY PREVIEW'),h('span',{class:'bro-hero-meta-divider','aria-hidden':'true'},'·'),placeMeta),
    h('p',{class:'bro-lede'},'A free 3D multiplayer browser game set in Gandhinagar, Gujarat. Walk the streets, ride, take the metro and meet real people.'),
    h('ul',{class:'bro-features','aria-label':'What you can do'},FEATURES.map(([key,label])=>h('li',{},icon(key),label)))),
   h('aside',{class:'bro-now','aria-label':'Starting area','aria-live':'polite'},
    h('span',{class:'bro-eyebrow'},icon('pin'),'Starting area'),
    h('div',{class:'bro-now-head'},nowIndex,h('div',{},nowName,nowTag)),
    nowAbout),
   h('section',{class:'bro-dock'},
    sky,
    h('div',{class:'bro-areas-head'},h('span',{class:'bro-eyebrow'},'Choose your start'),h('span',{class:'bro-count'},`${places.length} areas to explore`)),
    h('div',{class:'bro-areas',role:'group','aria-label':'Choose starting area'},areaButtons),
    picker,
    h('div',{class:'bro-actions'},
     play,
     h('div',{class:'bro-auth','aria-label':'Your account'},
      !signedIn?h('button',{type:'button',class:'bro-btn bro-btn-light',onclick:()=>onSignUp(selected)},'Sign up'):null,
      h('button',{type:'button',class:'bro-btn bro-btn-glass',onclick:()=>onSignIn(selected)},signedIn?'My account':'Sign in')),
     h('button',{type:'button',class:'bro-character',onclick:onCharacter},icon('user'),'Customize character')))),
  h('footer',{class:'bro-footer'},
   h('a',{href:'https://www.openstreetmap.org/copyright',target:'_blank',rel:'noopener noreferrer'},'© OpenStreetMap contributors'),
   h('span',{},'© Beyond Reality Online'),
   h('nav',{'aria-label':'Legal and support'},
    h('a',{href:'/about',target:'_blank',rel:'noopener noreferrer'},'About BRO'),
    h('a',{href:'/privacy.html',target:'_blank',rel:'noopener noreferrer'},'Privacy'),
    h('a',{href:'/terms.html',target:'_blank',rel:'noopener noreferrer'},'Terms'),
    h('a',{href:`mailto:${BRAND.emails.support}`},'Support'),
    h('a',{href:'/advertise',target:'_blank',rel:'noopener noreferrer'},'Advertise'))));
 document.body.append(root);
 if(!tourMode)preview=createTitleWorld({scene,renderer,follow,world,cityObj,metro,lowEnd,root,pauseButton:pause});
 select(selected);
 return{root,music,render:dt=>preview?.render(dt),dispose:()=>preview?.dispose()};
}
