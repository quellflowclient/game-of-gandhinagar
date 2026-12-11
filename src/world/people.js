import * as THREE from "three";
import { createAvatar } from "./avatar.js";
import {createRemoteMotion} from './remote-motion.js';
import { placedPlaces, placePos } from "../data/places.js";
import { residentsFor, OPEN_TO } from "../data/content.js";
import {createVehicleModel} from './vehicle-models.js';
import {createVehicleRig} from './vehicle-rig.js';
import {createVehicleMotion,advanceVehicleMotion} from './vehicle-motion.js';
import {standingSpot,venueAt,CLUB} from './entertainment-layout.js';
import {createCampaignPeople} from './campaign-people.js';
import {campaignTarget} from '../systems/ai-characters.js';
import {campaignGreeting,languageOf} from '../systems/ai-language.js';
import {createCampaignAvatar} from './campaign-avatar.js';
import {campaignAppearance} from '../systems/campaign-appearance.js';
import {plainText} from '../ui/dom.js';
import '../ui/campaign-identity.css';

// AI residents (spawned only around the place you are near, to keep the frame rate up),
// other members' avatars from presence, and HTML name tags above everyone nearby.
const SPAWN_R = 380, DESPAWN_R = 520, PER_PLACE = 9, LABEL_R = 48, MAX_LABELS = 8;

export function createPeople({ scene, camera, labelsEl, onTap, spawns = {}, navigation,lowEnd=false,furniture=()=>[],canGreet=()=>true,avatarFactory=createAvatar,now=()=>performance.now() }) {
  const active = new Map(); // id -> person
  const loadedPlaces = new Set();
  const campaigns = createCampaignPeople({ active, addPerson, removePerson, spawns, navigation, lowEnd });
  const greetedCampaigns=new Map();let nextCampaignGreeting=0;
  let venueStates=new Map(),venueClock=0,venueStamp=0;
  function setVenueStates(states,serverNow){venueStates=new Map(states);venueClock=serverNow;venueStamp=performance.now();}

  function addPerson(data, x, z, home) {
    const safe = navigation && data.ai ? navigation.safePoint(x, z, data.y || 0) : { x, y:data.y||0, z };
    x = safe.x; z = safe.z;
    const avatar = data.campaignId ? createCampaignAvatar(data) : avatarFactory(data.look, data.skin);
    avatar.root.position.set(x, safe.y, z);
    scene.add(avatar.root);
    const el = document.createElement("button");
    el.className = "tag" + (data.ai ? " ai" : " real");
    el.type = "button";
    el.addEventListener("click", (e) => { e.stopPropagation(); onTap?.(person); });
    labelsEl.appendChild(el);
    const person = {
      id: data.id, data, avatar, el, home,
      x, y: safe.y, z, tx: x, tz: z, wait: Math.random() * 3, speed: 0, routeIndex:home?.routeIndex||0,
      bubble: null, bubbleT: 0,motion:createRemoteMotion(),motionAt:-Infinity,animationElapsed:0,
    };
    renderTag(person);
    active.set(data.id, person);
    return person;
  }

  function removePerson(id) {
    const p = active.get(id);
    if (!p) return;
    scene.remove(p.avatar.root);
    removeRide(p);
    p.avatar.dispose?.();
    p.el.remove();
    active.delete(id);
  }
  function removeRide(p){if(!p.ride)return;scene.remove(p.ride);p.ride.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});p.ride=null;p.rideModel=null;p.rideMotion=null;p.avatar.setMotorcycle(false);}
  function syncRide(p){
    const type=p.data.vehicle||'walk';if(type===p.rideType)return;
    removeRide(p);p.rideType=type;p.avatar.setCycling(type==='cycle');
    const motor=['car','auto','bike','scooter'].includes(type);p.avatar.root.visible=true;
    if(motor){const model=createVehicleModel(type==='car'?'sedan':type,{occupied:false,detail:'traffic'});p.ride=createVehicleRig(model,type==='car'?0x9aa5a8:0x00894e);p.rideModel=model;p.rideMotion=createVehicleMotion();p.ridePrevious=null;p.avatar.setMotorcycle(true,model.rider);p.avatar.update(0,0);scene.add(p.ride);}
  }

  const displayText = value => {
    const text = plainText(value).trim();
    return /^(?:null|undefined)$/i.test(text) ? "" : text;
  };

  function renderTag(p) {
    const tagKey=JSON.stringify([p.bubble,p.data.name,p.data.role,p.data.openTo,p.data.plan,p.data.company,p.data.campaignId]);
    if(p.tagKey===tagKey)return;p.tagKey=tagKey;
    const chip = OPEN_TO.find((o) => o.id === p.data.openTo)?.chip;
    const style=p.data.campaignId?campaignAppearance(p.data.plan):null;
    if(style){p.el.className=`tag ai sponsored campaign-${style.id}`;p.el.style.setProperty('--bot-accent',style.accent);p.el.style.setProperty('--bot-shell',style.shell);p.el.style.setProperty('--bot-dark',style.dark);p.el.setAttribute('aria-label',`${p.data.name} · Sponsored AI · ${p.data.company}`);}
    const span = (className, value) => {
      const node = document.createElement("span");
      node.className = className;
      node.textContent = displayText(value);
      return node;
    };
    const name = span("nm", "");
    if (p.data.ai) {
      const badge = document.createElement("i");
      badge.className = "ai-badge";
      badge.textContent = "AI";
      name.append(badge);
    }
    name.append(document.createTextNode(displayText(p.data.name)));
    p.el.replaceChildren(
      displayText(p.bubble) ? span("bubble", p.bubble) : null,
      chip ? span("chip", chip) : null,
      name,
      style ? span("campaign-tier", "COMPANY AI") : null,
      displayText(p.data.role) ? span("role", p.data.role) : null
    );
  }

  function say(p, text, seconds = 4) {
    const message = plainText(text).trim();
    if (!message || /^(?:null|undefined)$/i.test(message)) return;
    p.bubble = message; p.bubbleT = seconds; renderTag(p);
  }

  // Spawn residents for places near the player, despawn far ones.
  function manage(playerPos, placeId) {
    campaigns.manage(playerPos, placeId);
    const now=Date.now();
    if(now>=nextCampaignGreeting&&canGreet()){
      const p=[...active.values()].filter(p=>p.data.campaignId&&!p.chatting&&now-(greetedCampaigns.get(p.data.campaignId)||0)>300000&&Math.hypot(p.x-playerPos.x,p.z-playerPos.z)<11).sort((a,b)=>Math.hypot(a.x-playerPos.x,a.z-playerPos.z)-Math.hypot(b.x-playerPos.x,b.z-playerPos.z))[0];
      if(p){say(p,campaignGreeting(displayText(p.data.company)||'BRO',languageOf('',globalThis.navigator?.language||'en')),6);greetedCampaigns.set(p.data.campaignId,now);nextCampaignGreeting=now+20000;}
    }
    for (const place of placedPlaces()) {
      const { x, z } = spawns[place.id]||placePos(place);
      const d = Math.hypot(playerPos.x - x, playerPos.z - z);
      if (d < SPAWN_R && !loadedPlaces.has(place.id)) {
        loadedPlaces.add(place.id);
        const n = lowEnd?4:place.hub ? PER_PLACE : 4;
        const home = spawns[place.id] || { x, z: z + 40 };
        if(home.customCrowd)continue;
        residentsFor(place, n).forEach((r, i) => {
          const a = (i / n) * Math.PI * 2;
          const anchor = home.residents?.[i];
          if (anchor) addPerson({ ...r, y: anchor.y }, anchor.x, anchor.z, anchor);
          else addPerson(r, home.x + Math.cos(a) * 16, home.z - 6 + Math.sin(a) * 12, { x: home.x, z: home.z - 6, r: 24 });
        });
      } else if (d > DESPAWN_R && loadedPlaces.has(place.id)) {
        loadedPlaces.delete(place.id);
        for (const [id, p] of active) if (p.data.ai && !p.data.campaignId && p.data.place === place.id) removePerson(id);
      }
    }
  }

  // Other members, from presence. `members` = [{id, name, role, openTo, look, x, z, ...}]
  function syncMembers(members,selfId){
    const seen=new Set();
    for(const m of members){
      if(m.id===selfId||m.x==null)continue;seen.add(m.id);
      let p=active.get(m.id);
      if(!p)p=addPerson({...m,ai:false},m.x,m.z,null);
      else if(p.data.look!==m.look||p.data.skin!==m.skin){
        const old=p.avatar,avatar=avatarFactory(m.look,m.skin);avatar.root.position.copy(old.root.position);avatar.root.rotation.copy(old.root.rotation);
        scene.remove(old.root);old.dispose();scene.add(avatar.root);p.avatar=avatar;p.rideType=null;p.venueActionKey=null;
      }
      p.data={...p.data,...m,ai:false};p.tx=m.x;p.tz=m.z;
      const at=now();
      if(m._livePose&&m.sequence!==p.lastMotionSequence){
        p.motion.push(m,at);p.lastMotionSequence=m.sequence;p.motionAt=at;
      }
      if(!m._livePose||at-(p.motionAt||0)>2000){
        if(Math.hypot(p.tx-p.x,p.tz-p.z)>35||Math.abs((m.y||0)-p.y)>6){p.x=m.x;p.z=m.z;}
        p.y=m.y||0;
      }
      if(p.lastWave!=null&&m.wave>p.lastWave){p.avatar.wave();p.waveUntil=at+4500;}p.lastWave=m.wave??p.lastWave??0;
      syncRide(p);renderTag(p);
    }
    for(const [id,p]of active)if(!p.data.ai&&!seen.has(id))removePerson(id);
  }

  let labelElapsed=0;
  const v = new THREE.Vector3();
  function update(dt, playerPos) {
    const tables=furniture(),seated=new Map(),carrying=new Set();
    for(const seat of tables){if(seat.occupant)seated.set(seat.occupant,seat);if(seat.carriedBy)carrying.add(seat.carriedBy);}
    const frameNow=now();
    const serverNow=venueClock+performance.now()-venueStamp;
    for (const p of active.values()) {
      const state=!p.data.ai?venueStates.get(p.id):null;
      const fresh=state&&Date.parse(state.updated_at)>serverNow-45000;
      const spot=fresh&&state.event_id?standingSpot(state.tier,Number(state.position)):null;
      if(spot){p.x=p.tx=spot.x;p.z=p.tz=spot.z;p.y=spot.y;p.venueLastSpot=spot;p.hideVenue=false;}
      else if(p.venueLastSpot){p.hideVenue=Math.hypot(p.tx-p.venueLastSpot.x,p.tz-p.venueLastSpot.z)<1;if(!p.hideVenue)p.venueLastSpot=null;}
      if(p.hideVenue){p.avatar.root.visible=false;p.el.style.display='none';continue;}
      const action=fresh&&(spot||venueAt(p.x,p.z)===CLUB.id)?state.action:'idle';
      const actionKey=`${action}:${state?.started_at||state?.updated_at||''}`;
      if(!p.data.ai&&p.venueActionKey!==actionKey){p.venueActionKey=actionKey;p.avatar.setEmote(null);if(action==='wave'){if(serverNow-Date.parse(state.started_at||state.updated_at)<4500)p.avatar.wave();}else if(action!=='idle')p.avatar.setEmote(action,Math.max(0,(serverNow-Date.parse(state.started_at||state.updated_at))/1000));}
      if(p.fall){const f=p.fall;f.t+=dt;const rise=Math.max(0,Math.min(1,(f.t-3.2)/1.1));
        if(f.t<.9&&navigation)navigation.move(p,f.dx*dt*(1-f.t/.9),f.dz*dt*(1-f.t/.9),.38);
        p.avatar.setFall(Math.min(1,f.t/.65)*(1-rise)*Math.PI/2,Math.max(0,Math.sin(Math.min(1,f.t/.9)*Math.PI))*.8);
        p.avatar.root.position.set(p.x,p.y||0,p.z);p.avatar.update(dt,0);
        if(rise>=1){p.fall=null;p.avatar.setFall();p.tx=p.x;p.tz=p.z;p.wait=2;}
        continue;
      }
      if (p.data.ai && p.home) {
        if(p.data.campaignId){
          p.followClock += dt;
          if(!p.chatting && p.followClock >= 1.5){
            p.followClock=0;
            if(p.data.plan!=='basic'&&Math.hypot(playerPos.x-p.home.x,playerPos.z-p.home.z)>65){p.home.x=playerPos.x;p.home.z=playerPos.z;}
            const target=campaignTarget(p,playerPos,performance.now()/1000);
            if(target&&(!navigation||navigation.canTravel(p,target))){p.tx=target.x;p.tz=target.z;p.wait=0;}
          }
        }
        // Wander: pick a point near home, walk there, wait a bit.
        if (p.wait > 0) p.wait -= dt;
        else if (Math.hypot(p.tx - p.x, p.tz - p.z) < 0.5) {
          if(p.home.route) {
            p.routeIndex=(p.routeIndex+1)%p.home.route.length;
            const next=p.home.route[p.routeIndex];p.tx=next.x;p.tz=next.z;p.wait=0.4;
          } else {
          p.wait = 2 + Math.random() * 5;
          // Reject routes that would cross water, roofs or the cone. Projecting
          // just the destination isn't sufficient: the straight line matters.
          for (let attempt = 0; attempt < 12; attempt++) {
            const a = Math.random() * Math.PI * 2, r = Math.random() * p.home.r;
            const target = { x: p.home.x + Math.cos(a)*r, z: p.home.z + Math.sin(a)*r };
            if (!navigation || navigation.canTravel(p, target)) { p.tx = target.x; p.tz = target.z; break; }
          }
          }
        }
      }
      const network=!p.data.ai&&!spot&&frameNow-p.motionAt<2000?p.motion.sample(frameNow):null;
      if(network){p.x=p.tx=network.x;p.y=network.y;p.z=p.tz=network.z;}
      const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
      const near = Math.hypot(playerPos.x - p.x, playerPos.z - p.z);
      // AI residents stop and face you when you come close.
      const stop = p.data.ai && (near < (p.data.campaignId ? 4.5 : 3.5) || p.chatting);
      if(network){p.speed=network.speed;}
      else if (d > 0.05 && !stop && (p.wait <= 0 || !p.data.ai)) {
        const sp = p.data.ai ? 1.4 : Math.min(30, d * 10);
        const step = Math.min(d, sp * dt);
        const ox = p.x, oz = p.z;
        if (navigation && p.data.ai) navigation.move(p, (dx / d) * step, (dz / d) * step);
        else { p.x += (dx / d) * step; p.z += (dz / d) * step; }
        p.avatar.root.rotation.y = Math.atan2(dx, dz);
        p.speed = dt > 0 ? Math.hypot(p.x-ox,p.z-oz)/dt : 0;
        if (p.data.ai && p.speed < 0.05) { p.tx = p.x; p.tz = p.z; p.wait = 0.5; }
      } else {
        p.speed = 0;
        if (stop) p.avatar.root.rotation.y = Math.atan2(playerPos.x - p.x, playerPos.z - p.z);
      }
      if(navigation&&p.data.ai){const h=navigation.surface(p.x,p.z,p.y||0);if(h!==undefined)p.y=h;}
      p.avatar.root.position.set(p.x, p.y || 0, p.z);
      // Far people: no shadows, and skip the walk animation unless they are fairly close.
      p.avatar.setShadow?.(!lowEnd&&near < 22);
      p.avatar.root.visible = near < 160;
      if(p.ride){
        const heading=network?.heading??p.data.heading??0,last=p.ridePrevious;
        if(last&&dt>0){const dx=p.x-last.x,dz=p.z-last.z,distance=dx*Math.sin(heading)+dz*Math.cos(heading),yaw=Math.atan2(Math.sin(heading-last.heading),Math.cos(heading-last.heading)),wheelbase=p.ride.userData.physics?.wheelbase||1.74;
          if(Math.hypot(dx,dz)<8){const steer=Math.abs(distance)>.002?Math.max(-.55,Math.min(.55,Math.atan(wheelbase*yaw/distance))):p.rideMotion.steer;advanceVehicleMotion(p.rideMotion,{dt,distance,speed:distance/dt,steer,type:p.rideType,wheelbase});}
        }
        p.ride.userData.updateMotion?.(p.rideMotion);p.ridePrevious={x:p.x,z:p.z,heading};
        p.ride.position.set(p.x,p.y||0,p.z);p.ride.rotation.set(network?.pitch||0,heading,['bike','scooter'].includes(p.rideType)?p.rideMotion.roll:0,'YXZ');p.ride.visible=near<200;
      }
      if(!p.data.ai&&p.data.heading!=null)p.avatar.root.rotation.y=network?.heading??p.data.heading;
      if(spot)p.avatar.root.rotation.y=Math.PI;
      if(!p.data.ai){const sit=seated.get(p.id),carry=carrying.has(p.id);p.avatar.setActivity(sit?'sit':carry?'carry':network?.activity||null);if(sit){p.avatar.root.position.set(sit.x,sit.y||.33,sit.z);p.avatar.root.rotation.y=sit.yaw;}}
      p.animationElapsed=Math.min(.2,p.animationElapsed+dt);
      const animationInterval=lowEnd?(p.speed>.1||p.waveUntil>frameNow?(near<18?1/30:1/15):1/10):0;
      if(near<70&&p.animationElapsed+1e-6>=animationInterval){p.avatar.update(p.animationElapsed,p.speed);p.animationElapsed=0;}
      if (p.bubbleT > 0) { p.bubbleT -= dt; if (p.bubbleT <= 0) { p.bubble = null; renderTag(p); } }
    }
    labelElapsed+=dt;if(labelElapsed>=(lowEnd?1/15:1/30)){labelElapsed=0;placeLabels(playerPos);}
  }

  // Nearest people get full tags (status, role); the rest get a compact name pill.
  // Tags that would overlap a nearer one are hidden so the screen stays readable.
  function placeLabels(playerPos) {
    const w = window.innerWidth, h = window.innerHeight;
    const list = [...active.values()]
      .map((p) => ({ p, d: Math.hypot(playerPos.x - p.x, playerPos.z - p.z) }))
      .sort((a, b) => a.d - b.d);
    const placed = [];
    let shown = 0;
    for (const { p, d } of list) {
      const hide = () => { p.el.style.display = "none"; };
      if (p.hideVenue||d > LABEL_R || shown >= MAX_LABELS) { hide(); continue; }
      v.set(p.x, (p.y || 0) + (p.avatar.labelHeight||2.35), p.z).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) { hide(); continue; }
      const sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
      const full = shown < 3 && d < 16;
      const sponsored=!!p.data.campaignId;
      const bw = sponsored?(full?225:205):full ? 170 : 110, bh = sponsored?(full?86:60):full ? 62 : 26;
      // Tags track their people, but should disappear before their cards cross
      // a screen edge or cover the top HUD and bottom movement controls.
      if(sx-bw/2<10||sx+bw/2>w-10||sy-bh<110||sy>h-150){hide();continue;}
      if (placed.some((r) => Math.abs(r.x - sx) < (r.w + bw) / 2 && Math.abs(r.y - sy) < (r.h + bh) / 2)) { hide(); continue; }
      placed.push({ x: sx, y: sy - bh / 2, w: bw, h: bh });
      p.el.classList.toggle("full", full);
      p.el.style.display = "flex";
      p.el.style.left = `${sx}px`;
      p.el.style.top = `${sy}px`;
      p.el.style.opacity = String(Math.max(0.62, 1 - d / LABEL_R));
      p.el.style.zIndex = String(100 - shown);
      shown++;
    }
  }

  function nearest(playerPos, maxD = 12, accepts = () => true) {
    let best = null, bd = maxD;
    for (const p of active.values()) {
      if(!accepts(p))continue;
      const d = Math.hypot(playerPos.x - p.x, playerPos.z - p.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  function all() { return [...active.values()]; }

  const nearestAi=(playerPos,maxD=8)=>nearest(playerPos,maxD,p=>p.data.ai);
  return { manage, setCharacters:campaigns.setCharacters, syncMembers, setVenueStates, update, nearest,nearestAi, all, say, get: (id) => active.get(id) };
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
