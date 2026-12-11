import {istWeekday} from './data/stall-hours.js';
import * as THREE from "three";
import { CITY } from "./config.js";
import { loadBackend } from "./backend/index.js";
import { createScene } from "./world/scene.js";
import { buildCity, loadMap } from "./world/city.js";
import { createTraffic } from "./world/traffic.js";
import { trafficDensity } from "./world/traffic-routes.js";
import { buildMetro } from "./world/metro.js";
import { buildLandmarksAsync, setLandmarksNight } from "./world/landmarks.js";
import { createPlayer, isTyping } from "./world/player.js";
import { createPeople } from "./world/people.js";
import { preloadAvatarAssets,createAvatar } from './world/avatar.js';
import { MAHATMA, siteToWorld, bridgeHeight } from "./world/mahatma-layout.js";
import { placedPlaces, placePos, placeById, hubs,isLivePlace } from "./data/places.js";
import { createProgress } from "./systems/progress.js";
import { createLocationSharing } from "./systems/location.js";
import { createSound } from "./systems/sound.js";
import {createNotificationSounds} from './systems/notification-sounds.js';
import { createClock, fmtHour, lightingSchedule } from "./systems/clock.js";
import { createFestival } from "./systems/festival.js";
import { createHud } from "./ui/hud.js";
import {landscape} from "./ui/landscape.js";
import { createGameControls, openControlGuide } from "./ui/game-controls.js";
import { createMinimap } from "./ui/minimap.js";
import { h, toast, closePanel, panelOpen } from "./ui/dom.js";
import * as social from "./ui/social.js";
import * as prof from "./ui/profile.js";
import './ui/auth.css';
import * as city from "./ui/city.js";
import * as game from "./ui/game.js";
import {createStreetLife} from './ui/street.js';
import {marketPoint,MARKET,MARKET_SHOPS,shopPoint} from './world/sites/ldrp-market-layout.js';
import {openCamera} from './ui/camera.js';
import {preloadParkedModels,updateParkedVehicles} from './world/parked-models.js';
import {createDrivingSurface,VEHICLES} from './world/driving.js';
import {openVehicles,chooseRide} from './ui/vehicles.js';
import {buildMetroGarden} from './world/metro-garden.js';
import {createMetroJourney} from './world/metro-journey.js';
import {explorationAreaAt,explorationAreaForPlace,explorationAreaLabel,explorationBoundaryDistance,localPlaceAt,districtFrame} from './world/exploration-areas.js';
import {buildChristmasParty,createChristmasExperience} from './world/christmas.js';
import {createLiveMap} from './world/live-map.js';
import {alignMetroRoads,roadClearance,roadMedian} from './world/metro-road-clearance.js';
import {createCollisionSystem} from './world/collision.js';
import {createImpactEffects} from './world/impact-effects.js';
import {createVoice} from './systems/voice.js';
import {createVoiceRoom} from './systems/voice-room.js';
import {createCrashScene} from './world/crash-scene.js';
import {createCampusLife} from './systems/campus.js';
import {createGardenLife} from './ui/garden.js';
import {createCampusWeather} from './world/campus-weather.js';
import {CONTENT,loadGameContent,installTextOverrides} from './systems/game-content.js';
import {applyGameContent} from './systems/apply-game-content.js';
import {withDeadline} from './systems/network.js';
import {createTitleScreen} from './ui/title-screen.js';
import {buildEntertainment} from './world/entertainment.js';
import {createEntertainment} from './systems/entertainment.js';
import {CLUB,ARENA,entertainmentPoint,venueEntry,clubPoint} from './world/entertainment-layout.js';
import {mapDestinations,safeMapArrival} from './systems/map-destinations.js';
import {frameTime} from './world/frame-time.js';
import {createPhoneFramePacer} from './world/phone-frame-pacer.js';
import {openAppInstall,configureAppNotifications,syncAppNotifications,showAppNotification} from './ui/app-install.js';

const loading = document.getElementById("loading");
const tourMode = new URLSearchParams(location.search).has('tour');
// Loader: stage text + a counter that climbs smoothly and never moves backwards.
// Each real milestone sets a target; the shown number counts up to it, then keeps
// creeping slowly toward the next milestone so it never sits frozen on one value.
const LOAD_STEPS=[3,10,22,45,66,70,90,93,97,98,100];
let loadTarget=0,loadShown=0,loadRaf=0,loadLast=0;
const loadBar=loading?.querySelector(".bar i"),loadNum=loading?.querySelector(".meta b"),loadText=loading?.querySelector(".meta p");
if(loadBar)loadBar.style.transition='none';
function drawLoading(now){
  loadRaf=0;if(!loading?.isConnected)return;
  const dt=Math.min(.1,(now-(loadLast||now))/1000);loadLast=now;
  const next=LOAD_STEPS.find(s=>s>loadTarget)??100,cap=loadTarget>=100?100:Math.max(loadTarget,next-1);
  if(loadShown<loadTarget)loadShown+=Math.max(.5,(loadTarget-loadShown)*Math.min(1,dt*5));
  else if(loadShown<cap)loadShown+=(cap-loadShown)*Math.min(1,dt*.3);
  loadShown=Math.min(loadShown,cap);
  loadBar.style.width=`${Math.max(2,loadShown)}%`;loadNum.textContent=`${Math.floor(loadShown)}%`;loading.style.setProperty("--p",(loadShown/100).toFixed(3));
  if(loadShown<99.95)loadRaf=requestAnimationFrame(drawLoading);
}
const setLoading=(t,pct)=>{if(!loading)return;if(t)loadText.textContent=t;if(pct!=null)loadTarget=Math.max(loadTarget,Math.min(100,pct));if(!loadRaf)loadRaf=requestAnimationFrame(drawLoading);};
// Let the browser paint the new stage before the next block of heavy building.
const paintLoading=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
// Resolve once the counter has visibly reached 100% (or after a short cap).
const loadingFinished=()=>new Promise(resolve=>{const start=performance.now();(function wait(){if(loadShown>=99.5||performance.now()-start>1500)resolve();else requestAnimationFrame(wait);})();});
setLoading("Connecting…",3);
const backendReady = loadBackend();
configureAppNotifications(await backendReady);
await loadGameContent(await backendReady);
applyGameContent();document.title=CONTENT.labels.gameName;installTextOverrides();
window.gogMusic.configure(CONTENT.music);
// The music answer is awaited just before the title screen, so the city builds
// in the background while the player is still reading the music question.

// ---------- core ----------
const { renderer, scene, camera, setHour, follow, lowEnd,recordFrame,resetFrameBudget } = createScene(document.getElementById("app"));
const phonePacing=createPhoneFramePacer();
let humanProgress=0,waitingHumans=false;
const humanAssets=withDeadline(()=>preloadAvatarAssets(f=>{humanProgress=f;setLoading(waitingHumans?'Bringing people to the streets…':null,waitingHumans?70+f*20:null);}),90000);
// These downloads run while the world builds; handle an early rejection until awaited.
void humanAssets.catch(()=>{});
const parkedAssets=withDeadline(()=>preloadParkedModels(renderer),60000);
void parkedAssets.catch(()=>{});
setLoading("Loading the map of Gandhinagar…",10);
const mapData = alignMetroRoads(createLiveMap(await loadMap()));
setLoading("Building campuses, gardens, Swagat Mall and GIFT City…",22);
await paintLoading();
await parkedAssets;
// One landmark site per step, painting in between so the page never freezes for long.
let siteStep=0;
const world = await buildLandmarksAsync(scene, mapData, ()=>{setLoading(null,Math.min(44,22+(++siteStep)*1.5));return paintLoading();});
const entertainmentWorld=buildEntertainment(scene);world.entertainment=entertainmentWorld;
world.navigation.zones.unshift(entertainmentWorld.zone);world.clearings.push(entertainmentWorld.zone.clearing);world.cameraObstacles.push(...entertainmentWorld.cameraObstacles);
const maxBuildingHeight=Math.max(3.4,...mapData.buildings.map((building)=>Number(building.h)||3.4));
const christmasWorld=buildChristmasParty(scene,{frame:districtFrame('gift'),point:entertainmentPoint(-8,34),navigation:world.navigation,renderer,maxFlightHeight:maxBuildingHeight+4,enabled:CONTENT.christmas.enabled});world.christmas=christmasWorld;
const updateLandmarks=world.update;world.update=(t,p)=>{updateLandmarks(t,p);entertainmentWorld.update(t,p);};
await new Promise(resolve=>setTimeout(resolve,0));
const metro = buildMetro(scene, mapData, { lowEnd });
for(const campus of world.campuses)campus.decorateMetroPiers?.(metro.piers||[]);
const metroOffRoad=roadClearance(mapData),inRoadMedian=roadMedian(mapData);
const metroGarden=buildMetroGarden(scene,metro.piers||[],placePos(placeById('ldrp')),(x,z,r)=>metroOffRoad(x,z,r)&&inRoadMedian(x,z));
world.navigation.zones.push(metroGarden.zone);world.clearings.push(metroGarden.zone.clearing);
world.navigation.addObstacles(metroGarden.obstacles);
setLoading("Laying roads and planting trees…",45);
await paintLoading();
const cityObj = await buildCity(scene, world.clearings, mapData, { lowEnd });
world.cameraObstacles.push(...cityObj.cameraObstacles);
setLoading("Lighting the city…",66);
await paintLoading();
world.map = cityObj.map;
const traffic = createTraffic(scene, mapData, { count: lowEnd ? 12 : 30, zones:world.navigation.zones });
world.navigation.addObstacles(metro.obstacles);
world.navigation.zones.push({id:'metro-supports',contains:()=>false,heights:()=>[],forbidsVehicles:(x,z,margin=0)=>world.navigation.obstacleAt(x,z,margin)});
world.cameraObstacles.push(...metro.cameraObstacles);
waitingHumans=true;setLoading('Bringing people to the streets…',70+humanProgress*20);
await humanAssets;
christmasWorld.installSanta?.(createAvatar('adventurer',0xc58c63));
setLoading('Placing residents, traffic and the metro…',93);
await paintLoading();
entertainmentWorld.clubInterior.initPeople();
const anisotropy=Math.min(lowEnd?2:4,renderer.capabilities.getMaxAnisotropy());
scene.traverse(o=>{for(const m of [].concat(o.material||[]))for(const key of ['map','normalMap','roughnessMap'])if(m[key]?.isTexture){m[key].anisotropy=anisotropy;m[key].needsUpdate=true;}});

const PAD = 300;
const bounds = (() => {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const r of cityObj.map.roads) for (const [x, z] of r.pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  return { minX: minX - PAD, maxX: maxX + PAD, minZ: minZ - PAD, maxZ: maxZ + PAD };
})();

const labelsEl = document.getElementById("labels");
const qaScope=tourMode?new URLSearchParams(location.search).get('qa'):null;
const progress = createProgress(qaScope?`gnr-progress-qa-${qaScope.replace(/[^a-z0-9]/gi,'').slice(0,32)}`:undefined);
const sound = createSound();
const notificationSounds=createNotificationSounds({enabled:()=>sound.state.on});
sound.onChange(()=>{notificationSounds.muteChanged();if(sound.state.on)void notificationSounds.unlock();});
for(const type of ['pointerdown','keydown'])document.addEventListener(type,()=>{void notificationSounds.unlock();},{passive:true});
const clock = createClock();
setHour(clock.hour(),clock.solar); // live IST, local seasonal sunrise/sunset
const festival = createFestival(scene);
clock.loadWeather().then(onWeatherLoaded);
// Retry sooner than the old 15-minute gap: a flaky first attempt used to leave
// the HUD on "Weather unavailable" for a quarter of an hour.
setInterval(() => clock.loadWeather().then(onWeatherLoaded), 2 * 60 * 1000);

// ---------- app context shared with panels ----------
const backend=await backendReady;
const visitorKey = "v-" + Math.random().toString(36).slice(2, 9);
const app = {
  backend, world, progress, sound, alerts:notificationSounds, clock,camera,renderer,scene,lowEnd,
  session: await backend.getSession(),
  me: null,
  currentPlace: null,
  festival: null,
  open: (name) => openNamed(name),
  setCamera(mode){endTourView();player.setCameraMode(mode);},
  setVehicle(type,design){const result=player.setVehicle(type,design);if(!result.error){endTourView();sound.start();}return result;},
  requireSignIn(reason) {
    if (app.session) return true;
    prof.openSignIn(app, reason);
    return false;
  },
  async refreshMe() {
    app.me = app.session ? await backend.getMyProfile() : null;
    hud.setMe(app.me?.name,!!app.session);
    if (app.me) {
      player.setLook(app.me.look || "casual", app.me.skin);
      backend.updatePresence(presenceState());
    }
    return app.me;
  },
  async onSignedIn() {
    app.session = await backend.getSession();
    await app.refreshMe();
    backend.joinPresence(presenceState());
    locationSharing.signedIn();
    toast(app.me?.name?"Welcome! You are now visible in the city.":"Email verified. Choose your name and character.", "good");
    if (!app.me?.name) prof.openQuickJoin(app);
  },
  onSignedOut() {
    app.voice?.end();
    app.session = null; app.me = null;
    hud.setMe(null,false);
    backend.joinPresence(presenceState());
    toast("Signed out. You can keep walking as a visitor.");
  },
  isOnline: (id) => backend.presenceList().some((p) => p.userId === id),
  presenceMembers: () => backend.presenceList().filter((p) => p.userId && p.userId !== app.session?.userId && p.name),
  visitorCount: () => backend.presenceList().filter((p) => !p.userId).length,
  onlineSummary:()=>backend.onlineSummary?.()||{total:null,status:'unavailable'},
  countsByPlace() {
    const out = {};
    for (const p of hubs()) out[p.id] = 0;
    const server = backend.placeCounts?.();
    if (server && Object.keys(server).length) { for (const [k, v] of Object.entries(server)) out[k] = v; return out; }
    for (const m of backend.presenceList()) if (m.place) out[m.place] = (out[m.place] || 0) + 1;
    return out;
  },
  clearBadge(which) { unread[which] = 0; hud.setBadge(which, 0); },
  travel(placeId) { travel(placeId); },
  travelTo(id){travelToDestination(id);},
  goNear(x, z) { player.teleport(x + 3, z + 3); },
  goToPlayer(target) {
    if (!target) return;
    const arrive = () => {
      if (target.x == null || target.z == null) return;
      player.teleport(target.x + 3, target.z + 3);
      checkPlace();
    };
    if (target.place && target.place !== player.areaId && mapDestinations(world).some(p => p.id === target.place)) {
      closePanel();
      return travelToDestination(target.place, arrive);
    }
    closePanel();
    arrive();
  },
  waveAt(target) { waveAt(target); },
  setFestival(id) { app.festival = id; festival.set(id, player.position); if (id) toast("Festival preview on. Open Utsav to stop it."); },
  showCheckpoints(storyId) { for (const c of world.checkpoints) c.mesh.visible = progress.missionsEnabled && c.story === storyId; },
  startGig(g) { startGig(g); },
  missionHint(def) {
    const visit = def.goals.find((g) => g.type === "visit" || g.type === "night_at");
    if (visit) toast(`Head to ${placeById(visit.place).name}.`, "info", 5000, { label: "🚌 Take BRTS", fn: () => travel(visit.place) });
    else if (def.goals.some((g) => g.type === "cycle_m")) toast("Press 🚲 (or C) to ride a cycle.");
    else if (def.goals.some((g) => g.type === "wave_ai")) toast("Walk up to someone with an AI tag and press 👋 (or Q).");
    else if (def.goals.some((g) => g.type === "bargain_win")) toast("Walk to any stall and press BHAAV KARO.");
  },
  accessToken: async () => (backend.accessToken ? backend.accessToken() : null),
};

// ---------- world objects ----------
const hud = createHud({ open: (n) => openNamed(n), act: (n) => act(n) });
const areaContains=(x,z)=>explorationAreaAt(x,z,1.5);
const player = createPlayer({ scene, camera, dom: renderer.domElement, joystickEl: hud.joystick, bounds, navigation: world.navigation, cameraObstacles: world.cameraObstacles,playArea:areaContains,driving:createDrivingSurface(mapData.roads,world.navigation.zones,(x,z)=>player.withinArea(x,z)) });
app.player = player;
const christmas=createChristmasExperience({world:christmasWorld,player,app,notify:(message)=>toast(message,'good',5000)});app.christmas=christmas;
app.street=world.markets?.[0]?createStreetLife(app,world.markets[0]):null;
app.campus=world.campuses?.[0]?createCampusLife(app,world.campuses[0],{scene,renderer,lowEnd}):null;
app.garden=createGardenLife(app);
const campusWeather=world.campuses?.[0]?createCampusWeather(scene,world.campuses[0],{lowEnd}):null;
const people = createPeople({ scene, camera, labelsEl, spawns: world.spawns, navigation: world.navigation,lowEnd,furniture:()=>app.street?.seats.all()||[],canGreet:()=>['walk','cycle'].includes(player.vehicle)&&!panelOpen()&&!document.body.classList.contains('on-landing'), onTap: (p) => social.openCard(app, p) });
app.voice=createVoice(app);
app.voiceRoom=createVoiceRoom(app);
app.people = people;
backend.onGroupCall?.(event=>{
  if(!event||!app.session||event.expiresAt&&event.expiresAt<Date.now())return;
  if(event.type==='invite'&&event.ownerId!==app.session.userId){
    toast(`🎙 ${event.ownerName||'Someone'} invited you to a nearby table call.`, 'good', 9000, {label:'Join',fn:()=>app.voiceRoom?.join(event.roomId,event.label,{ownerId:event.ownerId})});
  } else if(event.type==='request'&&app.voiceRoom?.isOwner&&event.requesterId){
    toast(`🙋 ${event.requesterName||'Someone'} wants to join your table call.`, 'info', 9000, {label:'Allow',fn:()=>app.voiceRoom.invite(event.requesterId,event.label).then(()=>toast(`Invite sent to ${event.requesterName||'them'}.`)).catch(e=>toast(e.message,'bad'))});
  }
});
// Campaign settings and chat records live in Google Sheets, not the game DB.
let charactersLoadedAt=0,charactersLoading=false;
async function refreshCharacters(){
  if(charactersLoading||document.hidden)return;
  charactersLoading=true;
  try{const r=await fetch('/api/characters',{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Characters unavailable');const data=await r.json();if(!Array.isArray(data.characters))throw Error('Invalid characters');app.aiCharacters=data.characters;people.setCharacters(data.characters);charactersLoadedAt=Date.now();}
  catch{if(Date.now()-charactersLoadedAt>120000){app.aiCharacters=[];people.setCharacters([]);}}
  finally{charactersLoading=false;}
}
refreshCharacters();setInterval(refreshCharacters,45000);
app.entertainment=createEntertainment(app,{onMap:venue=>city.openMap(app,venue)});

// Start at Infocity's welcome sign.
const startSpawn = world.spawns.ldrp;
player.teleport(startSpawn.x, startSpawn.z);

// ---------- panels by name ----------
function openNamed(name) {
  if(metroJourney.active)return;
  const map = {
    profile: () => app.session?prof.openAccount(app):prof.openSignUp(app), about: () => prof.openAbout(app), twin: () => prof.openTwin(app), card: () => prof.openResidentCard(app),
    ai: () => social.openAiDirectory(app),find: () => social.openFind(app), online: () => social.openOnline(app), chats: () => social.openChats(app), world: () => social.openWorld(app),
    plans: () => city.openPlans(app), events:()=>app.entertainment.open(), utsav: () => city.openUtsav(app), travel: () => city.openTravel(app), map: () => city.openMap(app),
    time: () => city.openTime(app), sound: () => city.openSound(app),install:openAppInstall,camera:()=>openCamera(app),controls:()=>openControlGuide(),fullscreen:()=>landscape.toggleFullscreen(),vehicles:()=>openVehicles(app,hud),campus:()=>app.campus?.inventory(), suggest: () => city.openSuggest(app), support:()=>city.openSupport(app), ads: () => city.openAds(app),
  };
  Promise.resolve().then(map[name] || (() => toast("Coming soon"))).catch((e) => {
    console.error(`Panel "${name}" failed to open:`, e);
    toast("This could not open right now. Please try again in a moment.", "bad");
  });
}

// ---------- actions ----------
function act(name) {
  sound.start();
  if(name==='santa'){
    const action=christmas?.action?.();
    if(action?.fn)return action.fn();
    if(!app.session)return toast('Santa ki sleigh ke liye pehle sign in karo.','info',4500);
    return toast('Santa ki sleigh abhi available nahi hai.','info',4500);
  }
  if(name.startsWith('ride:'))return chooseRide(app,hud,name.slice(5));
  if(name==='run')return player.toggleRun();
  if(name==='jump')return player.specialRide?christmasWorld.rideController.requestAltitude():player.jump();
  if (name === "cycle") {
    openVehicles(app,hud);
  } else if (name === "wave") {
    const p = people.nearest(player.position, 10);
    if (p) waveAt(p); else greet();
  } else if (name === "nearest") {
    const p = people.nearest(player.position, 12);
    if (p) p.data.ai?social.openAiChat(app,p):social.openCard(app, p);
  } else if(name==='chat-ai'){
    const p=people.nearestAi(player.position,3.2);
    if(p)social.openAiChat(app,p);else social.openAiDirectory(app);
  } else if (name === "interact") {
    // A summoned sleigh owns the interaction while it is active. This keeps
    // the boarding button visible even when the landing point is beside the
    // GIFT stage or another nearby hotspot.
    if (christmasAction && (christmasWorld.isActive?.() || player.specialRide)) christmasAction.fn();
    else if (nearStall) game.openStall(app, nearStall);
    else if (nearStage) toast("🎤 Open mic: live voice is coming soon. For now, say something in 🌍 World chat!", "info", 5000, { label: "World chat", fn: () => openNamed("world") });
    else if (christmasAction) christmasAction.fn();
  }
}

let nextWaveAt=0;
function greet(){
  const now=performance.now();if(now<nextWaveAt)return false;nextWaveAt=now+1800;
  if(panelOpen())closePanel();
  player.wave();hud.showGreeting();sound.say('Hi!','en-IN',{interrupt:false});return true;
}
async function waveAt(target) {
  if(!greet())return;
  if (target.data.ai) {
    people.say(target, "Hi! 👋", 3);
    progress.track("wave", { ai: true, place: target.data.place });
    toast(`👋 You waved at ${target.data.name}`, "info", 2500, { label: "Chat", fn: () => social.openAiChat(app, target) });
    return;
  }
  if (!app.session) return;
  try {
    await backend.wave(target.data.id);
    progress.track("wave", { ai: false });
    toast(`👋 You waved at ${target.data.name}. They'll see it now.`, "good");
  } catch (e) { toast(e.message, "bad"); }
}

// Metro transfers connect separate playable neighbourhoods, not continuous roads.
const metroJourney=createMetroJourney(renderer,{lowEnd,onLock:()=>player.freeze(true),onUnlock:()=>syncInputLock()});
function travel(placeId) {
  return travelToDestination(placeId);
}
function travelToDestination(id, afterArrive){
  if(app.entertainment?.attending)return toast('Leave your concert spot before taking the metro.');
  if(app.entertainment?.joining)return toast('Your concert entry is being confirmed. Please wait.');
  if(metroJourney.active)return;
  if(player.sitting||player.carrying)return toast(player.sitting?'Pehle utho, phir ride chuno.':'Pehle carry ki hui table rakh do.');
  if(player.crashed)return toast('Recover from the accident before travelling.');
  if(app.street?.service.meal?.item&&app.street.service.meal.phase!=='paid')return toast('Pehle apna khana aur pending bill complete karo.');
  const target=mapDestinations(world).find(p=>p.id===id);if(!target)return;
  let safe;try{safe=safeMapArrival(target,world);}catch(e){return toast(e.message,'bad');}
  endTourView();
  const arrive=()=>{
    try{
      player.teleport(safe.x,safe.z,target.yaw||0,safe.y);
      checkPlace();
      if(app.festival)festival.set(app.festival,player.position);
      if(target.area!=='gift'&&target.gu)sound.say(target.gu);
      toast(`Arrived at ${target.name}.`,'good');
      afterArrive?.();
    }catch(e){console.error('Metro arrival:',e);toast('Arrival could not complete. Please choose your destination again.','bad');}
  };
  if(player.areaId===target.area){closePanel();arrive();return;}
  metroJourney.start({from:explorationAreaLabel(player.areaId),to:target.name,night:clock.hour()<6||clock.hour()>18.5,onArrive:arrive});
}

// ---------- gigs ----------
let gig = null;
const gigBar = h("div", { id: "gig", hidden: true });
document.body.append(gigBar);
function marker(color) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 12, 14, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
  scene.add(m);
  return m;
}
function startGig(g) {
  if(!progress.missionsEnabled)return;
  if (gig) endGig(false, "Previous gig cancelled.");
  travel(g.place);
  setTimeout(() => {
    const base = player.position.clone();
    const a1 = Math.random() * Math.PI * 2, a2 = a1 + Math.PI * (0.6 + Math.random() * 0.8);
    const pick = new THREE.Vector3(base.x + Math.cos(a1) * 25, 0, base.z + Math.sin(a1) * 25);
    const drop = new THREE.Vector3(base.x + Math.cos(a2) * 110, 0, base.z + Math.sin(a2) * 110);
    const m1 = marker(0x2fb7a0); m1.position.set(pick.x, 6, pick.z);
    const m2 = marker(0xe0532f); m2.position.set(drop.x, 6, drop.z); m2.visible = false;
    gig = { g, pick, drop, m1, m2, phase: "pickup", left: g.seconds };
    gigBar.hidden = false;
    toast(`${g.emoji} ${g.brief} Follow the green light.`, "info", 5000);
  }, 1300);
}
function endGig(ok, msg) {
  if (!gig) return;
  scene.remove(gig.m1, gig.m2);
  if (ok) {
    const earned = progress.finishGig(gig.g, gig.left);
    backend.submitScore(gig.g.id, earned);
  } else toast(msg || "Gig failed. Try again!", "bad");
  gig = null; gigBar.hidden = true;
}
function updateGig(dt) {
  if (!gig) return;
  const p = player.position;
  if (gig.phase === "pickup") {
    gigBar.textContent = `${gig.g.emoji} Pick up at the green light · ${Math.round(p.distanceTo(gig.pick))} m`;
    if (Math.hypot(p.x - gig.pick.x, p.z - gig.pick.z) < 4) {
      gig.phase = "deliver"; gig.m1.visible = false; gig.m2.visible = true;
      toast("Got it! Deliver to the red light before time runs out.");
    }
  } else {
    gig.left -= dt;
    gigBar.textContent = `${gig.g.emoji} Deliver to the red light · ${Math.round(Math.hypot(p.x - gig.drop.x, p.z - gig.drop.z))} m · ⏱ ${Math.ceil(gig.left)} s`;
    if (Math.hypot(p.x - gig.drop.x, p.z - gig.drop.z) < 4) endGig(true);
    else if (gig.left <= 0) endGig(false, "Too late! The tiffin got cold.");
  }
}

// ---------- presence and realtime ----------
function presenceState() {
  const p = player.position;
  const me = app.me;
  return app.session && me?.name && me.visible !== false
    ? { key: app.session.userId, userId: app.session.userId, name: me.name, role: me.role, openTo: me.openTo, oneLiner: me.oneLiner,
        look: me.look, skin: me.skin, ...player.networkPose, x: Math.round(p.x*100)/100, y: player.networkPose?.y??p.y, z: Math.round(p.z*100)/100, heading:player.heading, vehicle:player.vehicle, place: player.areaId||explorationAreaForPlace(app.currentPlace?.id), placeName: app.currentPlace?.name }
    : { key: visitorKey, x: null, z: null, place: app.currentPlace?.id };
}
// With hundreds online, only the nearest players get a full 3D avatar (phones
// cannot animate 500 skinned characters). Everyone stays in lists and counts.
const MAX_RENDERED_PLAYERS = lowEnd?16:40;
let lastArrivalToast = 0;
backend.onPresence((list) => {
  const self = player.position;
  const members = list.filter((m) => m.userId && m.name && m.userId !== app.session?.userId && (m.x == null || !m.place || m.place === player.areaId))
    .map((m) => ({ ...m, id: m.userId, firstName: m.name.split(" ")[0], d: m.x == null ? Infinity : Math.hypot(m.x - self.x, m.z - self.z) }))
    .sort((a, b) => a.d - b.d).slice(0, MAX_RENDERED_PLAYERS);
  const before = new Set(people.all().filter((p) => !p.data.ai).map((p) => p.id));
  people.syncMembers(members, app.session?.userId);
  for (const m of members) {
    if (m.id !== app.session?.userId && !before.has(m.id) && !seenArrivals.has(m.id)) {
      seenArrivals.add(m.id);
      if (Date.now() - lastArrivalToast < 20000) continue; // no toast storm when many join
      lastArrivalToast = Date.now();
      hud.activity(`${m.name} just moved to Digital Gandhinagar`, { label: "👋 Say hi", fn: () => social.openCard(app, m) });
    }
  }
  hud.setOnline(app.onlineSummary().total);
});
const seenArrivals = new Set();
const locationSharing = createLocationSharing({ backend, isSignedIn: () => !!app.session, toast });
const unread = { chats: 0, world: 0 };
backend.onMessage?.((m) => {
  if (!app.session || m.from === app.session.userId) return;
  if (m.to && m.to !== app.session.userId) return; // local demo broadcasts every message
  notificationSounds.message();
  if (!document.hidden&&app.openThreadKey && (app.openThreadKey === m.thread || app.openThreadKey.includes(m.from))) return app.reloadThread?.();
  unread.chats++; hud.setBadge("chats", unread.chats);
  void showAppNotification('BRO · New message','Open BRO to read your message.',{tag:`bro-message:${m.id}`});
  toast("💬 New message", "info", 4000, { label: "Open", fn: () => social.openChats(app) });
});
backend.onWorld?.((m) => {
  if (app.worldOpen) return app.reloadWorld?.();
  if (m.from === app.session?.userId) return;
  unread.world++; hud.setBadge("world", unread.world);
  void showAppNotification('BRO · City chat','There is a new message in city chat.',{tag:`bro-world:${m.id}`,tab:'world'});
});
backend.onWave?.((w) => {
  if (!app.session || w.to !== app.session.userId) return;
  void showAppNotification('BRO · Wave','Someone waved at you. Open BRO to say hello.',{tag:`bro-wave:${w.from}`});
  backend.getProfile(w.from).then((p) => toast(`👋 ${p?.name || "Someone"} waved at you!`, "good", 6000,
    p ? { label: "View", fn: () => social.openCard(app, p) } : undefined));
});
backend.onCall?.(call=>{
  // Keep the ringtone independent from the WebRTC UI. A call can arrive
  // before the peer connection is ready, and ending/declining must silence it.
  notificationSounds.call(call,app.session?.userId);
  if(call?.callee===app.session?.userId&&call.status==='ringing')void showAppNotification('BRO · Incoming call','Open BRO to answer your call.',{tag:`bro-call:${call.id}`});
});
backend.onPlans?.(() => {});
backend.onAuth?.(async session => {
  if(session?.userId === app.session?.userId) return;
  if(!session){notificationSounds.stop();app.voice?.end();app.voiceRoom?.leave(true);locationSharing.signedOut();}
  else locationSharing.signedIn();
  app.session=session;
  if(session)void syncAppNotifications();
  try {await app.refreshMe();await backend.joinPresence(presenceState());}
  catch(e){toast(e.message,'bad');}
});
void syncAppNotifications();
navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type!=='bro-notification-open')return;const params=new URL(event.data.url,location.origin).searchParams;if(params.has('incoming-call'))return;const tab=params.get('inbox');if(app.session){if(tab==='world')social.openWorld(app);else social.openChats(app);}});

progress.subscribe((e) => { if (e.toast) toast(e.toast, e.kind); });

// ---------- keyboard ----------
window.addEventListener("keydown", (e) => {
  if(metroJourney.active)return;
  if (isTyping(e)) return;
  if (e.key === "Escape") { if (panelOpen()) closePanel(); else hud.toggleMore(false); return; }
  if (panelOpen()) return;
  if (e.code === "KeyQ") act("wave");
  if (e.code === "KeyC") act("cycle");
  if (e.code === "KeyE" || e.code === "Enter") act(nearStall || nearStage || christmasAction ? "interact" : "nearest");
  if (e.code === "KeyL") openNamed("map");
  if (e.code === "KeyM") openNamed("travel");
  if (e.code === "KeyT") openNamed("ai");
});
// Freeze walking while a panel is open so typing does not move you.
const controls=createGameControls({player,hud});
const syncInputLock=()=>player.freeze(metroJourney.active||panelOpen()||hud.menuOpen||controls.rotationRequired||document.body.classList.contains("portrait-page-mode")||document.body.classList.contains("accident-active")||document.body.classList.contains("on-landing"));
const panelObserver = new MutationObserver(syncInputLock);
panelObserver.observe(document.body, { childList: true,attributes:true,attributeFilter:["class"] });
syncInputLock();

// ---------- place detection, hours, proximity ----------
let nearStall = null, nearStage = false, christmasAction = null, lastPresence = 0, lastHourTick = -2, lastPlaceCheck = 0;
function checkPlace() {
  const p = player.position;
  let best = null, bd = Infinity;
  for (const pl of placedPlaces()) {
    if (localPlaceAt(p.x,p.z)===pl.id) {
      best = pl; break;
    }
    const { x, z } = placePos(pl);
    const d = Math.hypot(p.x - x, p.z - z - 30);
    const r = pl.kind === "bridge" ? 70 : pl.hub ? 170 : 120;
    if (d < r && d < bd) { bd = d; best = pl; }
  }
  hud.setCampusAvailable(player.areaId === 'ldrp' || best?.id === 'ldrp');
  if (best?.id !== app.currentPlace?.id) {
    app.currentPlace = best;
    hud.setPlace(best);
    if (best) {
      if (entered) hud.arrive(best);
      progress.track("visit", { place: best.id });
    }
    backend.updatePresence(presenceState());
  }
  // Evening/night at a place (mission 6) and first morning/night.
  const hr = clock.hour();
  if (best && (hr >= 18 || hr < 5)) progress.track("night_at", { place: best.id });
}

function proximity() {
  const p = player.position;
  nearStall = world.stalls.find((s) => Math.hypot(p.x - s.x, p.z - s.z) < 5) || null;
  nearStage = !!world.stage && Math.hypot(p.x - world.stage.x, p.z - world.stage.z) < 9;
  christmasAction = christmas?.action() || null;
  hud.setInteract(christmasAction && (christmasWorld.isActive?.() || player.specialRide) ? christmasAction.label : nearStall ? (nearStall.street ? null : `${nearStall.emoji} ${nearStall.name} · Order (E)`) : nearStage ? "🎤 Open mic stage (E)" : christmasAction?.label || null);
  const n = people.nearest(p, 6);
  hud.setNearest(nearStall || nearStage || n?.data.ai ? null : n);
  hud.setNearbyAi(people.nearestAi(p,3.2));
  // Story checkpoints.
  const active = progress.missionsEnabled && progress.state.activeStory;
  if (active) for (const c of world.checkpoints) {
    if (c.story === active && c.mesh.visible && Math.hypot(p.x - c.x, p.z - c.z) < 3.5) {
      c.mesh.visible = false;
      progress.track("checkpoint", { story: c.story, index: c.index });
    }
  }
}

// ---------- AQI ticker on the landing page ----------
function updateTicker() {
  const el = document.querySelector(".ticker");
  const w = clock.weather;
  if (el) el.textContent = w.loaded ? `${w.temp}°C · ${clock.aqiText()}` : "Gandhinagar · live";
}
// Weather landing must reach the HUD chip immediately, not wait for the next
// hourly tick — and re-render the chip even while the arrival cinematic holds
// the hourly tick back.
function onWeatherLoaded() {
  updateTicker();
  try {
    const hr = clock.hour(), { night } = lightingSchedule(hr);
    const w = clock.weather;
    hud.setTime(`${fmtHour(hr)} ${clock.mode==='live'?'IST':'PREVIEW'}`, night, w.loaded ? `${w.temp}°C${w.stale?' (last update)':''}` : 'Weather unavailable');
  } catch { /* HUD not built yet; the hourly tick picks it up */ }
}

// ---------- landing ----------
async function beginAt(placeId,authMode=null){
 if(entered)return;
 const spawn=world.spawns[placeId];
 if(spawn){const safe=world.navigation.safePoint(spawn.x,spawn.z);player.teleport(safe.x,safe.z,spawn.yaw||0,safe.y);checkPlace();}
 skipVisitorToast=!!authMode;
 await enter();
 if(authMode==='signup')prof.openSignUp(app);
 else if(authMode==='signin')prof.openSignIn(app);
 else if(authMode==='account'&&app.me?.name)prof.openAccount(app);
}
if(document.getElementById('music-choice')?.open)setLoading('City ready · choose music to continue',96);
await window.gogMusic.ready;
setLoading('Opening the city…',97);
await paintLoading();
const titleScreen=createTitleScreen({
 signedIn:!!app.session,places:hubs(),renderer,scene,follow,world,cityObj,metro,lowEnd,tourMode,
 onPlay:id=>beginAt(id),onSignIn:id=>beginAt(id,app.session?'account':'signin'),onSignUp:id=>beginAt(id,'signup'),onCharacter:()=>prof.openCharacterPreview(app)
});
const landing=titleScreen.root,welcomeMusic=titleScreen.music,welcomeMotion=titleScreen;
document.body.classList.add("on-landing");
updateTicker();

let entered = false,skipVisitorToast=false;
let tourCamera = null;
const tourSubjects=[];
const endTourView = () => { tourCamera = null; for(const subject of tourSubjects){scene.remove(subject.root);subject.dispose();}tourSubjects.length=0; };
renderer.domElement.addEventListener('pointerdown', endTourView);
window.addEventListener('keydown', endTourView);
hud.joystick.addEventListener('pointerdown',endTourView);
async function enter() {
  if (entered) return;
  resetFrameBudget();
  entered = true;
  welcomeMotion?.dispose();
  document.body.classList.remove("on-landing");
  document.body.classList.add("game-started");
  if(welcomeMusic)document.body.append(welcomeMusic);
  landing.classList.add("gone");
  setTimeout(() => landing.remove(), 600);
  sound.start();
  sound.say(CONTENT.dialogues.guide.welcome);
  if(!tourMode)locationSharing.begin();
  if (app.session) await app.refreshMe();
  backend.joinPresence(presenceState());
  if (!app.session && !skipVisitorToast) toast("Exploring as a visitor. Walk up to an AI resident to chat without signing in.", "info", 6000);
  else if (app.session&&!app.me?.name) prof.openQuickJoin(app);
  if(app.session&&app.me?.name){const inbox=new URLSearchParams(location.search).get('inbox');if(inbox==='world')social.openWorld(app);else if(inbox==='chats')social.openChats(app);}
}

// ---------- loop ----------
const clockT = new THREE.Clock();
const greetingPoint=new THREE.Vector3();
const impactEffects=createImpactEffects(scene,camera);
let recoveryUntil=0;
const recoveryRoad=createDrivingSurface(mapData.roads.filter(r=>!r.campus),[]);
function recoverPlayer(){
 const p=player.position;let safe=null,best=Infinity;
 for(let r=3;r<=25;r+=2)for(let i=0;i<24;i++){
  const a=i*Math.PI/12,x=p.x+Math.cos(a)*r,z=p.z+Math.sin(a)*r;
  if(player.areaLocked&&!player.withinArea(x,z))continue;
  const y=world.navigation.surface(x,z,p.y,.38,.65);if(y===undefined)continue;
  if([[0,0],[.8,0],[-.8,0],[0,.8],[0,-.8]].some(([dx,dz])=>recoveryRoad.roadHeight(x+dx,z+dz)!==null))continue;
  if(traffic.vehicles.some(v=>v.pose&&Math.hypot(v.pose.x-x,v.pose.z-z)<v.length/2+3))continue;
  const score=r+(y<.25?6:0);if(score<best){safe={x,y,z};best=score;}
 }
 if(!safe){try{safe=world.navigation.safePoint(p.x,p.z,p.y,.38,8);}catch{safe={x:p.x,y:p.y,z:p.z};}}
 if(!player.withinArea(safe.x,safe.z)){const home=world.spawns[localPlaceAt(p.x,p.z)]||world.spawns[player.areaId];safe=world.navigation.safePoint(home.x,home.z);}
 player.recoverAt(safe);recoveryUntil=performance.now()+12000;toast('Sab theek hai. Safe jagah se aaraam se continue karo.','good');
}
const crashScene=createCrashScene({scene,camera,traffic,player,navigation:world.navigation,roads:mapData.roads,look:()=>app.me||{},say:text=>sound.say(text,'hi-IN'),onRecover:recoverPlayer});
const recoverButton=h('button',{class:'accident-recover',hidden:true,onclick:async()=>{
  if(crashScene.active)crashScene.finish();else{player.getUp();recoveryUntil=performance.now()+12000;}
}},'Khade ho · Get up');
document.body.append(recoverButton);
const collisions=createCollisionSystem(hit=>{impactEffects.burst(hit);if(hit.player||!hit.a.passive&&!hit.b.passive){endTourView();crashScene.start(hit);}if(hit.player)sound.impact();});
function collisionEntities(){
  const entities=traffic.vehicles.filter(v=>v.pose).map(v=>({id:`traffic-${v.id}`,trafficId:v.id,recovering:v.crashTime>0||v.departureSlow>0,...v.pose,width:v.width,length:v.length,motor:true,twoWheeler:['bike','scooter'].includes(v.type),
    stop:p=>traffic.stop(v.id,p)}));
  if(entered&&!player.specialRide){const p=player.position,spec=player.vehicleSpec,motor=!!spec.width;if(!player.crashed)entities.push({id:'player',x:p.x,y:p.y,z:p.z,yaw:player.heading,
    width:spec.width||.55,length:spec.length||(player.cycling?1.8:.55),twoWheeler:['bike','scooter'].includes(player.vehicle),
    motor,player:true,recovering:performance.now()<recoveryUntil,stop:p=>player.stopAt(p),hit:info=>{if(player.carrying)app.street?.releaseCarried();player.hit(info);}});
    if(player.crashed&&motor)entities.push({id:'stopped-player-car',x:p.x,y:p.y,z:p.z,yaw:player.heading,width:spec.width,length:spec.length,motor:true,passive:true,stop:()=>{}});
    if(player.fallen)entities.push({id:'fallen-player',x:p.x+Math.sin(player.heading)*.65,y:p.y,z:p.z+Math.cos(player.heading)*.65,yaw:player.heading,width:.65,length:1.7,passive:true,stop:()=>{}});
    const wreck=player.wreck;if(wreck)entities.push({id:'player-wreck',...wreck,width:wreck.width,length:wreck.length,motor:true,passive:true,stop:()=>{}});
    for(const a of app.campus?.actors||[])if(a.avatar.root.visible){const q=a.avatar.root.position;entities.push({id:`campus-${a.index}`,x:q.x,y:q.y,z:q.z,width:.5,length:.5,stop:()=>{},hit:()=>{if(!a.fall)a.fall={t:0};}});}
    for(const p of people.all())if(p.data.ai&&Math.hypot(p.x-player.position.x,p.z-player.position.z)<90)entities.push({id:`ai-${p.id}`,x:p.x,y:p.y,z:p.z,width:.5,length:.5,
      stop:q=>{p.x=q.x;p.z=q.z;p.tx=q.x;p.tz=q.z;p.wait=5;p.avatar.root.position.set(p.x,p.y,p.z);},hit:info=>{if(!p.fall){p.fall={t:0,dx:info.direction.x*Math.min(3,info.speed*.2),dz:info.direction.z*Math.min(3,info.speed*.2)};p.avatar.root.rotation.y=Math.atan2(info.direction.x,info.direction.z);}}});
  }
  return entities;
}
// Everything drivers must brake for: the player, residents, students and other visitors.
function trafficObstacles(){
  const list=[],c=entered?player.position:showcase;
  if(entered&&!player.specialRide){const p=player.position,spec=VEHICLES[player.vehicle];list.push({x:p.x,y:p.y,z:p.z,r:spec.length?spec.length/2:player.cycling?.9:.45});if(player.wreck)list.push({x:player.wreck.x,y:player.wreck.y,z:player.wreck.z,r:2.3});}
  for(const p of people.all())if(Math.abs(p.x-c.x)<220&&Math.abs(p.z-c.z)<220)list.push({x:p.x,y:p.y,z:p.z,r:.45});
  for(const a of app.campus?.actors||[])if(a.avatar.root.visible){const q=a.avatar.root.position;list.push({x:q.x,y:q.y,z:q.z,r:.45});}
  if(crashScene.obstacle)list.push(crashScene.obstacle);
  return list;
}
// Standing next to another real player: one tap to call or chat them directly.
const nearChip=h('div',{class:'near-player',hidden:true});document.body.append(nearChip);
let nearKey='',nearCheck=0;
function nearPlayerChip(){
  const now=performance.now();if(now-nearCheck<400)return;nearCheck=now;
  const me=app.session?.userId,p=player.position;
  const other=entered&&me&&!app.voice?.active?backend.presenceList().filter(m=>m.userId&&m.userId!==me&&m.x!=null&&m.name).map(m=>({m,d:Math.hypot(m.x-p.x,m.z-p.z)})).filter(o=>o.d<7).sort((a,b)=>a.d-b.d)[0]?.m:null;
  const key=other?other.userId:'';if(key===nearKey)return;nearKey=key;nearChip.hidden=!other;
  if(other){const target={...other,id:other.userId};nearChip.replaceChildren(h('span',{},`${other.name.split(' ')[0]} paas mein hai`),
    h('button',{type:'button',onclick:()=>app.voice?.start(target)},'🎙 Call'),h('button',{type:'button',onclick:()=>social.openCard(app,target)},'💬 Chat'));}
}
let t = 0,honkAt=0,lastFrameAt=0,lastPeopleManage=-1,lastBusinessMinute=-1;
const tourSamples=[];
function frame(stamp=performance.now()) {
  requestAnimationFrame(frame);
  if(document.hidden){clockT.getDelta();resetFrameBudget();phonePacing.reset();return;}
  const pagePaused=panelOpen()||hud.menuOpen||landscape.required||document.body.classList.contains('portrait-page-mode');
  const fps=pagePaused?5:!entered?(lowEnd?12:24):lowEnd?phonePacing.fps:30,interval=1000/fps;
  if(stamp-lastFrameAt<interval)return;
  lastFrameAt=stamp-(stamp-lastFrameAt)%interval;
  const workStarted=performance.now();
  let stageAt=workStarted;const stages=tourMode?{}:null,stage=name=>{if(stages){const now=performance.now();stages[name]=now-stageAt;stageAt=now;}};
  const timing=frameTime(clockT.getDelta(),crashScene.timeScale),realDt=Math.min(timing.elapsed,.25),dt=timing.dt;
  if(tourMode){const now=performance.now();tourSamples.push({at:now,elapsed:timing.elapsed,work:0});while(tourSamples.length>1&&tourSamples[0].at<now-10000)tourSamples.shift();}
  t += dt;
  controls.update();
  app.entertainment.update(realDt,{running:entered,transit:metroJourney.active});
  // Swarnim and Mahatma share a travel area; music follows the actual park plots.
  const musicPlace=player.areaId==='dandi'?localPlaceAt(player.position.x,player.position.z):player.areaId;
  window.gogMusic.update({entered,place:metroJourney.active?null:musicPlace,vehicle:player.crashed?'walk':player.vehicle,inside:entered&&player.areaId===explorationAreaForPlace('ldrp')});
  if(!entered){if(!pagePaused)welcomeMotion?.render(realDt);recordFrame(performance.now()-workStarted);return;}
  if(metroJourney.update(realDt)){recordFrame(performance.now()-workStarted);return;}
  // Account/menu pages do not need a running 3D simulation. Keep calls and
  // presence alive, without animating hidden crowds, traffic or campus effects.
  if(pagePaused){
    resetFrameBudget();phonePacing.reset();
    app.voice?.updateDistance?.();
    if(t-lastPresence>1&&app.session&&app.me?.name){lastPresence=t;backend.updatePresence(presenceState());}
    return;
  }
  player.update(dt,timing.elapsed);
  stage('playerAndCamera');
  const businessMinute=istWeekday()*1440+Math.floor(clock.hour()*60);
  if(businessMinute!==lastBusinessMinute){lastBusinessMinute=businessMinute;for(const market of world.markets)market.setBusinessTime?.(clock.hour(),istWeekday());}
  app.street?.update(dt);
  app.campus?.update(dt);
  app.garden.update();
  stage('streetAndCampus');
  if (player.cycling) { cycAcc += player.speed * dt; if (cycAcc >= 25) { progress.track("cycle_m", { m: cycAcc }); cycAcc = 0; } }
  if(t-lastPeopleManage>=.5){lastPeopleManage=t;people.manage(player.position,localPlaceAt(player.position.x,player.position.z)||player.areaId||app.currentPlace?.id);}
  people.update(dt, player.position);
  christmas.update(dt, t);
  stage('people');
  for(const subject of tourSubjects)subject.update(dt,0);
  festival.update(dt, t);
  cityObj.update(t);
  world.update(t,player.position);
  metro.trains?.update(t, entered ? player.position : showcase);
  stage('world');
  traffic.update(dt, entered ? player.position : showcase, {obstacles:trafficObstacles(),density:trafficDensity(clock.hour()),deferRender:true});
  if(entered&&t>honkAt){const p=player.position;if(traffic.vehicles.some(v=>v.pose&&v.waiting>3&&Math.hypot(v.pose.x-p.x,v.pose.z-p.z)<12)){sound.honk?.();honkAt=t+9;}}
  if(entered){collisions.update(dt,collisionEntities());traffic.render();}
  stage('trafficAndCollisions');
  crashScene.update(realDt);
  recoverButton.hidden=crashScene.active||!player.canGetUp;
  updateGig(dt);
  if (!entered) {
    // Landing: slow cinematic orbit around Akshardham.
    const a = t * 0.06;
    camera.position.set(showcase.x + Math.sin(a) * 170, 55, showcase.z + Math.cos(a) * 170);
    camera.lookAt(showcase.x, 14, showcase.z);
    follow(camera.position);
  } else follow(player.position);
  if (tourCamera) {
    camera.position.copy(tourCamera.position);
    camera.lookAt(tourCamera.target);
    follow(tourCamera.target);
  }
  if(hud.greetingActive){
    camera.updateMatrixWorld();greetingPoint.copy(player.position);greetingPoint.y+=2.65;greetingPoint.project(camera);
    const firstPerson=player.cameraMode==='eyes';
    hud.positionGreeting(firstPerson?innerWidth/2:(greetingPoint.x*.5+.5)*innerWidth,firstPerson?innerHeight*.45:(-.5*greetingPoint.y+.5)*innerHeight,firstPerson||greetingPoint.z<1&&Math.abs(greetingPoint.x)<1.2);
  }

  if (t - lastPlaceCheck > 0.5) { lastPlaceCheck = t; checkPlace(); proximity(); }
  if (t - lastMini > 0.2) {
    lastMini = t;
    const parkingStats=updateParkedVehicles(scene,player.position,{lowEnd});
    hud.setVehicle(player.vehicle);hud.setDrive(player.vehicle,player.speedKmh,player.areaLocked,player.driveDirection,explorationAreaLabel(player.areaId),player.speedLimitKmh);
    hud.setBoundary(player.areaId&&explorationBoundaryDistance(player.position.x,player.position.z,player.areaId)<8);
    const dots = people.all().map((p) => ({ x: p.x, z: p.z, real: !p.data.ai }));
    minimap.draw(player.position, player.heading, dots);
    if (tourMode) {
      renderer.domElement.dataset.playerPosition = JSON.stringify({ x: player.position.x, y: player.position.y, z: player.position.z });
      renderer.domElement.dataset.trafficSummary=JSON.stringify(traffic.stats);
      renderer.domElement.dataset.trafficPositions=JSON.stringify(traffic.vehicles.filter(v=>v.pose).map(v=>({id:v.id,type:v.type,...v.pose})));
      renderer.domElement.dataset.humanAssets='male,female';
      renderer.domElement.dataset.parkingStats=JSON.stringify(parkingStats);
      renderer.domElement.dataset.soleHeight=String(player.soleHeight);
      renderer.domElement.dataset.vehicleMotion=JSON.stringify(player.motionState);
      renderer.domElement.dataset.driving=JSON.stringify({vehicle:player.vehicle,kmh:player.speedKmh,areaLocked:player.areaLocked});
      renderer.domElement.dataset.accidents=JSON.stringify({count:collisions.impacts,player:player.crashed});
      renderer.domElement.dataset.renderStats=JSON.stringify({calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,pixelRatio:renderer.getPixelRatio(),width:renderer.domElement.width,height:renderer.domElement.height});
      const elapsed=tourSamples.reduce((sum,s)=>sum+s.elapsed,0),work=tourSamples.map(s=>s.work).sort((a,b)=>a-b);
      renderer.domElement.dataset.frameStats=JSON.stringify({samples:tourSamples.length,fps:elapsed?tourSamples.length/elapsed:0,workP95:work[Math.floor(work.length*.95)]||0,elapsed:timing.elapsed,simulationDt:dt,now:performance.now()});
    }
  }
  if (t - lastHourTick > 1) {
    lastHourTick = t;
    const hr = clock.hour();
    const { night, dusk,lightsOn } = setHour(hr,clock.solar);
    cityObj.setNight(lightsOn, false);
    traffic.setNight(lightsOn);
    metro.trains?.setNight(lightsOn);
    player.setNight(lightsOn);
    for(const market of world.markets)market.setNight(lightsOn,player.position);
    if (lightsOn !== wasNight) { wasNight = lightsOn; setLandmarksNight(lightsOn); }
    const w = clock.weather;
    hud.setTime(`${fmtHour(hr)} ${clock.mode==='live'?'IST':'PREVIEW'}`, night, w.loaded ? `${w.temp}°C${w.stale?' (last update)':''}` : 'Weather unavailable');
    progress.track("hour", { hour: hr });
  }
  if (t - lastPresence > 0.1 && app.session && app.me?.name) {
    lastPresence = t;
    backend.updatePresence(presenceState());
  }
  sound.update({ near: { road: true, water: app.currentPlace?.kind === "park" || app.currentPlace?.id === "lakegarden" }, speed: player.speed });
  impactEffects.update(dt);
  const weatherState=campusWeather?.update(dt,player.position,clock.weather);
  sound.setCampus?.({near:app.currentPlace?.id==='ldrp',night:lightingSchedule(clock.hour()).night,rain:weatherState?.rain});
  app.voice?.updateDistance?.();
  nearPlayerChip();
  crashScene.camera();
  stage('hudAndEffects');
  if(!pagePaused)renderer.render(scene, camera);
  stage('render');if(tourMode)renderer.domElement.dataset.frameStages=JSON.stringify(stages);
  const frameWork=performance.now()-workStarted;
  recordFrame(frameWork,timing.elapsed*1000);if(lowEnd)phonePacing.sample(frameWork,timing.elapsed*1000);
  if(tourMode&&tourSamples.length)tourSamples[tourSamples.length-1].work=performance.now()-workStarted;
}
let cycAcc = 0;
let lastMini = 0;
let wasNight = null;
const showcase = placePos(placeById("ldrp"));
const minimap = createMinimap(hud.miniCanvas, cityObj.map,world.spawns);
// Hour tracking every second would spam saves; throttle "hour" events to place changes and minutes.
const origTrack = progress.track;
let lastHourSaved = -1;
progress.track = (ev, payload) => {
  if (ev === "hour") { const hh = Math.floor(payload.hour); if (hh === lastHourSaved) return; lastHourSaved = hh; }
  if (ev === "night_at") { const k = payload.place + Math.floor(clock.hour()); if (k === lastNightKey) return; lastNightKey = k; }
  return origTrack(ev, payload);
};
let lastNightKey = "";


// Handy for debugging in the browser console. `?tour` skips the landing and popups and
// adds shot(placeId) to frame a landmark from the south.
window.__gnr = { app, world, cityObj, camera, renderer, scene, traffic, counts: cityObj.counts, view:(p,t)=>{tourCamera={position:new THREE.Vector3(...p),target:new THREE.Vector3(...t)};} };
if (new URLSearchParams(location.search).has("tour")) {
  enter();
  window.__gnr.shot = async (id, back = 45, dist = 60, pitch = 0.3, side = 0) => {
    document.querySelectorAll(".sheet-back,.toast,.hint").forEach((e) => e.remove());
    const p = placePos(placeById(id));
    player.teleport(p.x + side, p.z + back, 0);
    player.setView(dist, pitch);
    await new Promise((r) => setTimeout(r, 1300));
    document.querySelectorAll(".sheet-back,.toast").forEach((e) => e.remove());
    return app.currentPlace?.name;
  };
  // Reproducible reference views for visual QA. Any key/drag returns to walking.
  const params = new URLSearchParams(location.search);
  if(['swarnim','swagat','gift'].includes(params.get('place'))){
    const id=params.get('place'),spawn=world.spawns[id];
    clock.setPreset(params.get('night')==='1'?'Night':'Day');
    player.teleport(spawn.x,spawn.z,spawn.yaw||0);player.setView(8,.22);
    if(params.get('view')!=='walk'){
      const {districtFrame}=await import('./world/exploration-areas.js'),f=districtFrame(id);
      const poses={swarnim:{camera:[-350,310,-1370],target:[0,0,-1150]},swagat:{camera:[-72,42,-100],target:[0,9,3]},gift:{camera:[-520,360,780],target:[360,45,150]}};
      const pose=poses[id],cp=f.toWorld(pose.camera[0],pose.camera[2]),tp=f.toWorld(pose.target[0],pose.target[2]);
      tourCamera={position:new THREE.Vector3(cp.x,pose.camera[1],cp.z),target:new THREE.Vector3(tp.x,pose.target[1],tp.z)};
    }
  }
  if(params.get('place')==='gift'&&['club','juice','club-exterior','concert'].includes(params.get('view'))){
    const view=params.get('view'),isClub=view!=='concert',spawn=venueEntry(isClub?CLUB.id:ARENA.id),p=isClub?clubPoint(0,4):spawn;
    player.teleport(p.x,p.z,0,.18);player.setView(5,.15);
    const from=view==='juice'?[3,2.5,7]:view==='club-exterior'?[26,8,44]:[14,3.2,17],to=view==='juice'?[16,1.7,-4]:view==='club-exterior'?[0,2,8]:[-5,1.7,-9];
    const cp=isClub?clubPoint(from[0],from[2]):entertainmentPoint(ARENA.u+72,128),tp=isClub?clubPoint(to[0],to[2]):entertainmentPoint(ARENA.u,-30);
    tourCamera={position:new THREE.Vector3(cp.x,isClub?from[1]:36,cp.z),target:new THREE.Vector3(tp.x,isClub?to[1]:8,tp.z)};
  }
  if(params.get('place')==='swarnim'&&params.get('view')?.startsWith('underpass-')){
    const {fromCivic,underpassHeight,underpassLaneV,UNDERPASS_ID,GUNDERPASS_ID}=await import('./world/swarnim-layout.js'),view=params.get('view');
    const onG=view.startsWith('g-underpass'),centreV=onG?968:1777,westBore=onG?underpassLaneV(GUNDERPASS_ID):underpassLaneV(UNDERPASS_ID),eastBore=onG?underpassLaneV(386748566):underpassLaneV(326048215);
    const poses={'underpass-west':{camera:[-105,1.7,underpassLaneV(UNDERPASS_ID)],target:[-35,2.2,1777]},'underpass-east':{camera:[129,1.7,1772.15],target:[55,2.2,1777]},'underpass-inside':{camera:[0,1.7,underpassLaneV(UNDERPASS_ID)],target:[105,2.0,underpassLaneV(UNDERPASS_ID)]},'underpass-aerial':{camera:[-145,110,1650],target:[10,0,1777]},
      'g-underpass-west':{camera:[-105,1.7,westBore],target:[-35,2.2,centreV]},'g-underpass-east':{camera:[129,1.7,eastBore],target:[55,2.2,centreV]},'g-underpass-inside':{camera:[0,1.7,westBore],target:[105,2.0,westBore]},'g-underpass-aerial':{camera:[-145,110,centreV-127],target:[10,0,centreV]}};
    const pose=poses[view]||poses['underpass-west'],cp=fromCivic(pose.camera[0],pose.camera[2]),tp=fromCivic(pose.target[0],pose.target[2]),aerial=view.endsWith('aerial'),sp=aerial?fromCivic(5,centreV):fromCivic(pose.camera[0]+(view.endsWith('east')?3:-3),pose.camera[2]);
    player.teleport(sp.x,sp.z,1.04+Math.PI/2,aerial?.133:underpassHeight(sp.x,sp.z));
    tourCamera={position:new THREE.Vector3(cp.x,pose.camera[1]+(aerial?0:underpassHeight(cp.x,cp.z)),cp.z),target:new THREE.Vector3(tp.x,pose.target[1]+(aerial?0:underpassHeight(tp.x,tp.z)),tp.z)};
  }
  if(params.get('place')==='ldrp') {
    if(params.get('night')==='1')clock.setPreset('Night');else if(params.get('day')==='1')clock.setPreset('Day');
    const at=placePos(placeById('ldrp')),spawn=world.spawns.ldrp;
    player.teleport(spawn.x,spawn.z,spawn.yaw);player.setView(8,0.22);
    const garden=params.get('view')==='garden';
    tourCamera={position:new THREE.Vector3(at.x+(garden?-25:140),garden?2.2:140,at.z+(garden?-76:-180)),target:new THREE.Vector3(at.x-28,garden?3:0,at.z-20)};
    const view=params.get('view');
    if(view==='parking-road'){
      const f=world.campuses[0].frame,cp=f.toWorld(-100,-18),target=f.toWorld(-50,-10),sp=f.toWorld(-94,-15);
      player.teleport(sp.x,sp.z,0);tourCamera={position:new THREE.Vector3(cp.x,2.1,cp.z),target:new THREE.Vector3(target.x,.8,target.z)};
    }
    if(['metro','circle','market','babu','chintu','seats','tea-seats','lalbhai','masi','patel','sarpanch','natu','ajit'].includes(view)) {
      const s=MARKET_SHOPS.find(s=>s.id===(view==='tea-seats'?'masi':view))||MARKET_SHOPS[0],seating=['seats','tea-seats'].includes(view);
      const spawnPoint=shopPoint(s,seating?-4.8:0,seating?-6:3.5),sp=marketPoint(at,...spawnPoint);
      player.teleport(sp.x,sp.z,MARKET.yaw+(s.v>0?0:Math.PI));player.setView(5,0.12);
      if(view==='metro'){const sp=marketPoint(at,-165,-3.2);player.teleport(sp.x,sp.z,MARKET.yaw);const cam=marketPoint(at,-174,-3.6),target=marketPoint(at,-132,1.1);tourCamera={position:new THREE.Vector3(cam.x,3.3,cam.z),target:new THREE.Vector3(target.x,2.5,target.z)};}
      else if(view==='circle'){const sp=marketPoint(at,-22,12);player.teleport(sp.x,sp.z,MARKET.yaw);const cam=marketPoint(at,-26,26),target=marketPoint(at,0,0);tourCamera={position:new THREE.Vector3(cam.x,7,cam.z),target:new THREE.Vector3(target.x,2,target.z)};}
      else if(view==='market') {const cam=marketPoint(at,-20,205),target=marketPoint(at,-10,0);tourCamera={position:new THREE.Vector3(cam.x,145,cam.z),target:new THREE.Vector3(target.x,0,target.z)};}
      else {const cp=shopPoint(s,seating?-4.8:5.7,seating?-7:9),tp=shopPoint(s,0,seating?-6:0);const cam=marketPoint(at,...cp),target=marketPoint(at,...tp);tourCamera={position:new THREE.Vector3(cam.x,seating?2.1:2.5,cam.z),target:new THREE.Vector3(target.x,1.1,target.z)};}
    }
  }
  if(params.get('place')==='ldrp'&&params.get('view')==='vehicle'){
    const type=['car','auto','bike','scooter'].includes(params.get('ride'))?params.get('ride'):'auto';
    clock.setPreset(params.get('night')==='1'?'Night':'Day');
    const selected=app.setVehicle(type,params.get('design'));
    if(!selected.error){const p=player.position,a=player.heading,side=Number(params.get('side'))||4,front=5;
      tourCamera={position:new THREE.Vector3(p.x+Math.cos(a)*side+Math.sin(a)*front,p.y+2.4,p.z-Math.sin(a)*side+Math.cos(a)*front),target:new THREE.Vector3(p.x,p.y+1,p.z)};
    }
  }
  if (params.get('place') === 'dandi') {
    clock.setPreset(params.get('night') === '1' ? 'Night' : 'Day');
    const origin = placePos(placeById('dandi'));
    const view = params.get('view') || 'entrance';
    const poses = {
      overview: { camera: [-195, 185, -200], target: [0, 15, 160], spawn: [0, -110] },
      aerial: { camera: [-285, 360, 65], target: [0, 0, 230], spawn: [0, -110] },
      bridge: { camera: [55, 32, 145], target: [0, 42, 215], spawn: [0, 205] },
      waterside: { camera: [-46, 2.1, 62], target: [-15, 1.8, 76], spawn: [-46, 62] },
      courtyard: { camera: [0, 2.2, -50], target: [0, 18, 0], spawn: [0, -50] },
      entrance: { camera: [0, 19, -155], target: [0, 15, 15], spawn: [0, -110] },
      boundary: { camera: [147, 2.0, 35], target: [118, 1.0, 16], spawn:[124,0] },
      road: { camera: [-22, 3.5, 156], target: [40, 1, 154], spawn:[0,162] },
      people: { camera:[0,1.25,-93.8],target:[0,0.95,-98.5],spawn:[8,-98] },
      'cycle-front': { camera:[0,1.1,-94.1],target:[0,1,-98.5],spawn:[8,-98] },
      'cycle-side': { camera:[4.1,1.2,-98.5],target:[0,1,-98.5],spawn:[8,-98] },
      paving: { camera:[114,12,-38],target:[93,0,12],spawn:[8,-98] },
    };
    const pose = poses[view] || poses.entrance;
    const sp = siteToWorld(origin, ...pose.spawn);
    player.teleport(sp.x, sp.z, MAHATMA.yaw + Math.PI, view === 'bridge' ? bridgeHeight(pose.spawn[1]) : 0);
    player.setView(7, 0.3);
    const p = siteToWorld(origin, pose.camera[0], pose.camera[2]);
    const target = siteToWorld(origin, pose.target[0], pose.target[2]);
    tourCamera = { position: new THREE.Vector3(p.x, pose.camera[1], p.z), target: new THREE.Vector3(target.x, pose.target[1], target.z) };
    if(view==='people') for(const [u,look] of [[-0.65,'casual'],[0.65,'fcasual']]) {
      const sample=createAvatar(look,0xc58c63),at=siteToWorld(origin,u,-98.5);
      sample.root.position.set(at.x,MAHATMA.ground,at.z);sample.root.rotation.y=MAHATMA.yaw;
      sample.update(0,0);scene.add(sample.root);tourSubjects.push(sample);
    }
    if(view.startsWith('cycle-')) {
      const sample=createAvatar(params.get('gender')==='female'?'fcasual':'casual',0xc58c63),at=siteToWorld(origin,0,-98.5);
      sample.root.position.set(at.x,MAHATMA.ground,at.z);sample.root.rotation.y=MAHATMA.yaw;
      sample.setCycling(true);sample.update(0,0);scene.add(sample.root);tourSubjects.push(sample);
    }
  }
}

// Start the loop with drawing paused: the first updates create lazily built
// objects (people, parked vehicles), then every shader compiles in the background
// and textures upload in small batches, all behind the loading screen. Without
// this the first visible frame froze the title screen for several seconds.
setLoading('Preparing graphics…',98);
await paintLoading();
const drawScene=renderer.render;
renderer.render=()=>{};
frame();
await paintLoading();
if(!lowEnd)try{
  // Compile the complete visible scene once while the loading screen is still
  // up. Three's compileAsync assumes every material already has a current
  // program; lazily-created campaign/vehicle materials do not, which caused
  // the boot-time "reading 'isReady'" error in software-rendered browsers.
  // Lights stay as they are: they change shader variants.
  const hidden=[];scene.traverse(o=>{if(!o.visible&&!o.isLight){hidden.push(o);o.visible=true;}});
  try{renderer.compile(scene,camera);}
  finally{for(const o of hidden)o.visible=false;}
  const textures=new Set();
  scene.traverse(o=>{for(const m of [].concat(o.material||[]))for(const value of Object.values(m))if(value?.isTexture)textures.add(value);});
  let uploaded=0;for(const texture of textures){try{renderer.initTexture(texture);}catch{}if(++uploaded%6===0)await paintLoading();}
}catch(error){console.warn('Graphics warm-up skipped:',error);}
renderer.render=drawScene;
// One real frame under the loading screen, then reveal the city.
await paintLoading();await paintLoading();
setLoading("Ready",100);if(loading){loadingFinished().then(()=>{loading.classList.add("ld-burst");setTimeout(()=>{loading.classList.add("done");setTimeout(()=>loading.remove(),650);},480);});}
