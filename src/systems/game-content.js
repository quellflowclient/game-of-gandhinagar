import defaults from '../data/game-defaults.json' with {type:'json'};
import {BRAND} from '../brand.js';
import {plainText} from '../ui/dom.js';
export const CONTENT=structuredClone(defaults);
export const defaultContent=()=>structuredClone(defaults);
// Saved admin configurations may still contain the previous default position.
// Migrate that one placement while retaining intentional custom coordinates.
export function migrateSceneContent(config){
 if(!config.christmas)config.christmas=structuredClone(defaults.christmas);
 else for(const [key,value] of Object.entries(defaults.christmas))if(config.christmas[key]===undefined)config.christmas[key]=value;
 // Published content can still carry the old default name after a rebrand.
 if(config.labels&&/^(?:people of gandhinagar|game ?of ?gandhinagar|gog)$/i.test(config.labels.gameName?.trim()||''))config.labels.gameName=BRAND.name;
 const ajit=config.stalls?.find(s=>s.id==='ajit');
 if(ajit&&(ajit.u===28&&Math.abs(ajit.v+21)<.01||Math.abs(ajit.u)===17&&Math.abs(ajit.v+53.2)<.01))Object.assign(ajit,{u:55,v:-21,yaw:0});
 return config;
}
const forbidden=new Set(['__proto__','prototype','constructor']);
export function mutate(target,source){for(const key of Object.keys(target))if(!(key in source))delete target[key];for(const [key,value]of Object.entries(source)){if(forbidden.has(key))throw Error('Reserved property name.');if(Array.isArray(value)){if(!Array.isArray(target[key]))target[key]=[];target[key].splice(0,target[key].length,...structuredClone(value));}else if(value&&typeof value==='object'){if(!target[key]||typeof target[key]!=='object'||Array.isArray(target[key]))target[key]={};mutate(target[key],value);}else target[key]=value;}return target;}
export const message=(template,values={})=>String(template??'').replace(/\{(\w+)\}/g,(all,key)=>values[key]??all);
export const textLabel=value=>typeof value==='string'?plainText(CONTENT.textOverrides[value]??value):value;
export function validateContent(c){
 const errors=[],check=(ok,text)=>{if(!ok)errors.push(text);},number=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
 check(c?.version===1,'Unsupported content version.');
 if(!c||typeof c!=='object')return errors;
 for(const key of Object.keys(defaults))check(key in c,`Missing section: ${key}`);
 try{check(JSON.stringify(c).length<500000,'Configuration exceeds 500 KB.');JSON.stringify(c,(k,v)=>{if(forbidden.has(k))throw Error('Reserved property name.');if(typeof v==='string'&&v.length>5000)throw Error('A text field exceeds 5,000 characters.');return v;});}catch(e){errors.push(e.message);}
 if(errors.length)return errors;
 for(const key of ['christmas','labels','dialogues','voices','campus','gameplay','music','geometry','textOverrides'])check(c[key]&&typeof c[key]==='object'&&!Array.isArray(c[key]),`${key} must be an object.`);
 if(errors.length)return errors;
 check(typeof c.christmas.enabled==='boolean','christmas.enabled must be true/false.');
 check(typeof c.christmas.title==='string'&&c.christmas.title.trim(),'christmas.title is required.');
 check(typeof c.christmas.description==='string'&&c.christmas.description.trim(),'christmas.description is required.');
 for(const key of Object.keys(defaults.labels))check(typeof c.labels[key]==='string'&&c.labels[key].trim().length>0,`labels.${key} is required.`);
 check(Array.isArray(c.stalls)&&c.stalls.length===8,'Keep the eight stable stall IDs; use enabled to close a stall.');
 const ids=new Set();for(const s of c.stalls||[]){check(defaults.stalls.some(d=>d.id===s.id)&&!ids.has(s.id),'Unknown or repeated stall ID.');ids.add(s.id);check(['food','tea','lari','tempo'].includes(s.kind),`${s.id}: unsupported stall type.`);for(const key of ['name','gu','staff','caller','callText'])check(typeof s[key]==='string'&&s[key].trim().length>0,`${s.id}.${key} is required.`);check(typeof s.enabled==='boolean',`${s.id}: enabled must be true/false.`);check(number(s.u,-1000,1000)&&number(s.v,-1000,1000),`${s.id}: coordinates out of range.`);check(Number.isInteger(s.color)&&s.color>=0&&s.color<=0xffffff,`${s.id}: invalid colour integer.`);check(Array.isArray(s.items)&&s.items.length>0&&s.items.length<40,`${s.id}: include 1–39 menu items.`);const names=new Set();for(const i of s.items||[]){check(Array.isArray(i)&&typeof i[0]==='string'&&i[0].trim()&&!names.has(i[0])&&number(i[1],0,100000),`${s.id}: invalid/duplicate item or price.`);names.add(i[0]);}check(number(s.hours?.open,0,23.99)&&number(s.hours?.close,.01,24)&&s.hours.close>s.hours.open,`${s.id}: closing time must be after opening time.`);check(!s.hours?.closedDays||(Array.isArray(s.hours.closedDays)&&s.hours.closedDays.every(n=>Number.isInteger(n)&&n>=0&&n<=6)),`${s.id}: closed days must be 0 (Sun) to 6 (Sat).`);}
 const validateShape=(base,value,path)=>{if(Array.isArray(base)){check(Array.isArray(value)&&value.length>0&&value.length<=100,`${path}: expected 1–100 entries.`);if(Array.isArray(value))for(const v of value)check(typeof v==='string'&&v.trim(),`${path}: each entry must be text.`);}else if(base&&typeof base==='object'){for(const [k,v]of Object.entries(base))validateShape(v,value?.[k],`${path}.${k}`);}else check(typeof value==='string'&&value.trim(),`${path}: required text.`);};
 validateShape(defaults.dialogues,c.dialogues,'dialogues');
 for(const [key,v]of Object.entries(c.voices)){check(['male','female'].includes(v.gender)&&number(v.pitch,.5,1.6)&&number(v.rate,.5,1.5),`${key}: invalid voice settings.`);}
 for(const [key,v]of Object.entries(c.voices))if(v.recordings!=null){check(v.recordings&&typeof v.recordings==='object'&&!Array.isArray(v.recordings),`${key}: recordings must map exact text to audio URLs.`);for(const [text,url]of Object.entries(v.recordings||{}))check(text.trim()&&typeof url==='string'&&(!url||/^(\/audio\/[\w./-]+\.(mp3|ogg|wav)|https:\/\/[^\s]+)$/i.test(url)),`${key}: invalid recording URL for ${text}`);}
 const g=c.gameplay;for(const key of ['guardDistance','gateDistance'])check(number(g[key],2,30),`${key} must be 2–30 m.`);check(number(g.guardInterval,8,120)&&number(g.gateCheckSeconds,.5,10)&&number(g.gateWarningAfter,3,60),'Guard timing is out of range.');check(number(g.stallCallDistance,1,5)&&number(g.carriagewayWidth,6,16),'Road width / stall range is out of range.');for(const n of ['dayStarts','nightStarts','lightsOn','lightsOff'])check(number(g[n],0,24),`${n} must be a local hour.`);check(g.dayStarts<g.nightStarts,'Day start must precede night start.');for(const n of Object.values(g.vehicleSpeeds))check(number(n,0,100),'Vehicle speed must be 0–100 km/h.');check(number(g.campusMaxKmh,1,35),'Campus speed must be 1–35 km/h.');const b=g.playArea;check([b.minU,b.maxU,b.minV,b.maxV].every(v=>number(v,-2000,2000))&&b.minU<b.maxU&&b.minV<b.maxV,'Invalid play-area rectangle.');
 for(const [key,v]of Object.entries(c.campus.degrees))check(/^[A-Z0-9]{1,12}$/.test(key)&&typeof v.label==='string'&&Number.isInteger(v.years)&&v.years>=1&&v.years<=6,`Invalid degree ${key}.`);for(const [key,v]of Object.entries(c.campus.branches))check(/^[A-Z]{1,12}$/.test(key)&&typeof v==='string'&&v.trim(),`Invalid branch ${key}.`);check(Object.keys(c.campus.degrees).length>0&&Object.keys(c.campus.branches).length>0,'Include degrees and branches.');check(Number.isInteger(c.campus.phoneDigits)&&number(c.campus.phoneDigits,7,15),'Phone digits must be 7–15.');check(Number.isInteger(c.campus.minimumAdmissionYear)&&number(c.campus.minimumAdmissionYear,1900,new Date(Date.now()+19800000).getUTCFullYear()),'Invalid minimum admission year.');check(number(c.campus.minimumAddressLength,1,100),'Invalid minimum address length.');
 for(const key of ['general','campus'])check(typeof c.music[key]==='string'&&(/^(\/audio\/[\w./-]+\.(mp3|ogg|wav)|https:\/\/[^\s]+)$/i.test(c.music[key])),`music.${key}: use a local /audio/ path or HTTPS media URL.`);for(const key of ['welcomeVolume','walkingVolume','vehicleVolume','campusVolume'])check(number(c.music[key],0,1),`${key}: use 0–1.`);for(const key of ['prompt','description','yes','no'])check(typeof c.music[key]==='string'&&c.music[key].trim(),`music.${key} is required.`);
 const walk=(v,path='geometry')=>{if(Array.isArray(v)){check(v.length<=2048,`${path}: too many vertices/items.`);v.forEach((x,i)=>walk(x,`${path}[${i}]`));}else if(v&&typeof v==='object')Object.entries(v).forEach(([k,x])=>walk(x,`${path}.${k}`));else if(typeof v==='number')check(number(v,-10000,10000),`${path}: invalid geometry number.`);};walk(c.geometry);
 const point=p=>Array.isArray(p)&&p.length===2&&p.every(v=>number(v,-2000,2000)),path=p=>Array.isArray(p)&&p.length>=2&&p.length<=512&&p.every(point)&&p.every((q,i)=>i===0||Math.hypot(q[0]-p[i-1][0],q[1]-p[i-1][1])>.001),polygon=p=>path(p)&&p.length>=3&&Math.hypot(p[0][0]-p.at(-1)[0],p[0][1]-p.at(-1)[1])>.001&&Math.abs(p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+a[0]*b[1]-b[0]*a[1];},0))>.02;
 check(c.dialogues.interview.length===5,'Keep five interview questions.');
 for(const key of ['guard','male','female'])check(c.voices[key]&&typeof c.voices[key]==='object',`Missing voice: ${key}`);
 check(point(g.marketFrame?.circle)&&number(g.marketFrame?.yaw,-7,7),'Invalid market frame.');
 check(g.lightsOff<g.nightStarts,'Lights-off hour must precede night start.');
 const l=c.geometry.ldrp,m=c.geometry.mahatma;
 if(!l||!m||!m.layout||!m.road){errors.push('Missing campus / Mahatma geometry.');return errors;}
 const sameShape=(base,value,path)=>{if(Array.isArray(base)){check(Array.isArray(value),`Missing array ${path}`);}else if(base&&typeof base==='object'){if(!value||typeof value!=='object'){errors.push(`Missing ${path}`);return;}for(const [k,v]of Object.entries(base))sameShape(v,value[k],`${path}.${k}`);}else check(typeof value===typeof base,`Invalid ${path}`);};sameShape(defaults.geometry,c.geometry,'geometry');
 for(const key of Object.keys(defaults.geometry.ldrp))check(c.geometry.ldrp[key]!=null,`Missing geometry.ldrp.${key}`);
 for(const key of ['CAMPUS_BOUNDARY','FOUR_GARDENS','CAMPUS_BLOCKS','CAMPUS_DRIVES'])check(Array.isArray(c.geometry.ldrp[key])&&c.geometry.ldrp[key].length>0,`Invalid ${key}`);
 for(const key of ['CAMPUS_BOUNDARY','INSIDE_PARKING','OUTSIDE_PARKING','GATE_FORECOURT','OUTSIDE_APRON','WEST_BUS_PARK','WEST_JUNCTION','ENTRY_APRON','HOSTEL_YARD'])check(polygon(l[key]),`Invalid polygon: ${key}`);
 check(Array.isArray(l.FOUR_GARDENS)&&l.FOUR_GARDENS.length===4&&l.FOUR_GARDENS.every(polygon),'Keep four valid garden polygons.');
 for(const key of ['CAMPUS_DRIVES','GARDEN_PATHS'])check(Array.isArray(l[key])&&l[key].every(v=>path(v.points)&&number(v.width,.5,30)&&number(v.height,-1,5)),`Invalid ${key} path.`);
 check(path(l.GARDEN_PROMENADE?.points)&&number(l.GARDEN_PROMENADE?.width,.5,10),'Invalid garden promenade.');
 check(Array.isArray(l.CAMPUS_BLOCKS)&&l.CAMPUS_BLOCKS.length<=100&&l.CAMPUS_BLOCKS.every(v=>typeof v.id==='string'&&typeof v.label==='string'&&Array.isArray(v.rect)&&v.rect.length===4&&v.rect.every(n=>number(n,-1000,2000))&&v.rect[0]<v.rect[2]&&v.rect[1]<v.rect[3]&&number(v.h,1,100)),'Invalid campus block rectangle / height.');
 check(point(l.FLAG_POINT)&&Array.isArray(l.ACADEMIC_LINKS)&&l.ACADEMIC_LINKS.every(polygon),'Invalid flag point / academic links.');
 for(const key of ['museumPlot','conventionPlot','convention'])check(polygon(m.layout[key]),`Invalid Mahatma ${key}`);
 for(const key of ['coneRadius','coneHeight','courtOuter','bermOuter','waterInner','waterOuter','promenadeOuter','gateHalfWidth','bridgeHalfWidth'])check(number(m.layout[key],.5,200),`Invalid Mahatma ${key}`);
 check(m.layout.coneRadius<m.layout.courtOuter&&m.layout.courtOuter<m.layout.bermOuter&&m.layout.bermOuter<m.layout.waterInner&&m.layout.waterInner<m.layout.waterOuter&&m.layout.waterOuter<m.layout.promenadeOuter,'Mahatma ring radii must increase outwards.');
 check(path(m.layout.bridge)&&path(m.road.path)&&number(m.road.width,5,40),'Invalid bridge / exterior road.');
 check(m.layout.bridge.every((p,i)=>i===0||p[0]>m.layout.bridge[i-1][0])&&number(m.layout.ground,-2,5)&&number(m.layout.yaw,-7,7),'Invalid bridge progression / site ground or rotation.');
 check(Array.isArray(m.gates)&&m.gates.length>0&&m.gates.every(v=>['museum','convention'].includes(v.plot)&&number(v.u,-1000,1000)&&number(v.v,-1000,1000)&&number(v.width,1,30)),'Invalid Mahatma gates.');
 for(const key of ['beds','benches','trees'])check(Array.isArray(m[key]),`Missing Mahatma ${key}.`);
 for(const key of ['beds','benches','trees'])if(Array.isArray(m[key]))check(m[key].length<=500&&m[key].every(v=>number(v.u,-1000,1000)&&number(v.v,-1000,1000)),`Invalid / excessive Mahatma ${key}.`);
 for(const [k,v]of Object.entries(c.textOverrides))check(k.length>0&&typeof v==='string',`Invalid text override: ${k}`);
 return errors;
}
export async function loadGameContent(backend){
 if(!backend.getGameContent)return;
 try{const row=await backend.getGameContent();if(!row?.config)return;const config=migrateSceneContent(structuredClone(row.config)),errors=validateContent(config);if(errors.length)throw Error(errors[0]);mutate(CONTENT,config);}catch(e){console.warn('Game content defaults retained:',e.message);}
}
export function installTextOverrides(){
 const originals=new WeakMap(),apply=node=>{if(node.nodeType===Node.TEXT_NODE){const parent=node.parentElement;if(!parent||parent.closest('script,style,textarea,input,[contenteditable],#admin'))return;const original=originals.get(node)??node.nodeValue;originals.set(node,original);const key=original.trim(),label=CONTENT.textOverrides[key];if(label!=null){const next=original.replace(key,plainText(label));if(node.nodeValue!==next)node.nodeValue=next;}}else if(node.nodeType===Node.ELEMENT_NODE){for(const child of node.childNodes)apply(child);}};
 apply(document.body);new MutationObserver(records=>{for(const r of records){if(r.type==='characterData'){const original=originals.get(r.target),mapped=original&&CONTENT.textOverrides[original.trim()];if(mapped!=null&&r.target.nodeValue===original.replace(original.trim(),mapped))continue;originals.delete(r.target);apply(r.target);}else for(const node of r.addedNodes)apply(node);}}).observe(document.body,{subtree:true,childList:true,characterData:true});
}
