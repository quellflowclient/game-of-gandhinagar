import {CONTENT} from '../systems/game-content.js';
import * as THREE from "three";
import { createAvatar } from "./avatar.js";
import {cameraMode as modeDefinition} from './camera-modes.js';
import {VEHICLES,drivingSpeed,vehicleSpec,moveDrivenVehicle} from './driving.js';
import {createVehicleRig} from './vehicle-rig.js';
import {createVehicleMotion,advanceVehicleMotion,steeringAngle} from './vehicle-motion.js';
import {createVehicleModel} from './vehicle-models.js';
import {damageVehicle} from './vehicle-damage.js';
import {createRideTwoWheeler} from './parked-models.js';
import {vehicleDesign} from './vehicle-designs.js';
import {createCameraCollision} from './camera-collision.js';

// Player character, keyboard and touch input, and the third-person follow camera.
// Desktop: WASD / arrows to walk, drag to look, Shift to run, C to toggle the cycle.
// Phone: left thumb joystick to walk, drag anywhere else to look.
export function createPlayer({ scene, camera, dom, joystickEl, bounds, navigation, cameraObstacles = [],driving,playArea }) {
  let avatar = createAvatar("casual");
  scene.add(avatar.root);
  const pos = new THREE.Vector3(); // Ground position used by navigation.
  const airbornePosition=new THREE.Vector3();let jumpHeight=0,jumpVelocity=0,networkWave=0,networkActivity=null;

  let yaw = Math.PI;      // camera yaw around the player
  let pitch = 0.32;       // camera pitch
  let heading = Math.PI;  // direction the character faces
  let cycling = false;
  let vehicle='walk',vehicleStyle=null,vehicleRoot=null,vehicleModel=null,specialRide=null,driveSpeed=0,areaLocked=false,areaId=null,steeringNow=0,lastLookAt=0,vehiclePitch=0,night=false;
  let vehicleMotion=createVehicleMotion();
  let helmetMesh=null,mountT=2,mountFrom=null,gesture=null,gestureTime=0,sittingGround=false,eventSpot=null;
  const withinArea=(x,z)=>!playArea||!!playArea(x,z)&&(!areaId||playArea(x,z)===areaId);
  function removeVehicle(){if(vehicleRoot){scene.remove(vehicleRoot);if(vehicleRoot.userData.owned!==false)vehicleRoot.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});}vehicleRoot=null;vehicleModel=null;specialRide=null;driveSpeed=0;vehicleMotion=createVehicleMotion();}
  function leaveSpecialRide(){
    if(!specialRide)return false;
    const ride=specialRide;scene.remove(vehicleRoot);vehicleRoot=null;vehicleModel=null;specialRide=null;vehicle='walk';vehicleStyle=null;driveSpeed=0;actualSpeed=0;mountT=2;mountFrom=null;
    ride.onLeave?.();avatar.setMotorcycle(false);avatar.setActivity(null);avatar.root.visible=true;
    const safe=navigation?.safePoint(pos.x,pos.z,0,.38,4);if(safe)pos.set(safe.x,safe.y,safe.z);avatar.root.position.copy(pos);return true;
  }
  function mountSpecialVehicle(ride){
    if(!ride?.root||vehicleRoot||sitting||carrying)return{error:'Pehle current activity complete karo.'};
    specialRide=ride;vehicle='sleigh';vehicleStyle='christmas';vehicleRoot=ride.root;vehicleRoot.userData.owned=false;if(vehicleRoot.parent)vehicleRoot.parent.remove(vehicleRoot);scene.add(vehicleRoot);
    const spawn=ride.spawn();mountFrom=pos.clone();mountT=0;pos.set(spawn.x,spawn.y,spawn.z);heading=spawn.heading??heading;yaw=heading+Math.PI;vehiclePitch=0;driveSpeed=0;actualSpeed=0;avatar.root.visible=true;avatar.setBuild?.(.9);avatar.setActivity('sit');return{ok:true};
  }
  function setVehicle(type,style){
    if(specialRide&&type==='walk')return{ok:leaveSpecialRide()};
    if(specialRide)return{error:'Pehle Santa ki sleigh se utro.'};
    if(type==='sleigh')return{error:'Santa ki sleigh ko paas jaa kar board karo.'};
    if(eventSpot&&type!=='walk')return{error:'Leave your concert spot before choosing a vehicle.'};
    if(jumpHeight>0)return{error:'Pehle zameen par land hone do.'};
    if(crashed)return{error:'Accident ke baad pehle safe jagah recover karo.'};
    if(!(type in VEHICLES))return{error:'Unknown vehicle'};
    if(sitting||carrying)return{error:sitting?'Pehle utho, phir ride chuno.':'Pehle table rakh do, phir ride chuno.'};
    const selected=vehicleDesign(type,style);
    if(type===vehicle&&(selected?.id||null)===vehicleStyle)return{ok:true};
    if(type===vehicle&&actualSpeed>1/3.6)return{error:'Stop before changing your vehicle design.'};
    if(['car','auto','bike','scooter'].includes(type)){
      const two=['bike','scooter'].includes(type);
      if(!two&&navigation?.zones.some(z=>z.id==='ldrp-campus'&&z.contains(pos.x,pos.z)))return{error:'Guard: Gaadi bahar parking ma muki ne aavo. Campus mein car/auto allowed nahi.'};
      const pose=driving?.nearest(pos.x,pos.z,heading,type,two?6:14,pos.y,vehicleSpec(type,selected?.id));
      if(!pose||!withinArea(pose.x,pose.z))return{error:two?'Bike/scooter ke liye khule raaste ke paas jao (6 m ke andar).':'Car/auto ke liye public road ke paas jao (14 m ke andar).'};
      mountFrom=pos.clone();mountT=two?0:2;removeVehicle();vehicle=type;cycling=false;avatar.setCycling(false);avatar.setMotorcycle(false);avatar.root.visible=true;
      vehicleStyle=selected?.id||null;
      if(two&&['sport','activa'].includes(vehicleStyle)){vehicleRoot=createRideTwoWheeler(type);vehicleModel={setNight:vehicleRoot.userData.setNight};}
      else{vehicleModel=createVehicleModel(type==='car'?vehicleStyle:type,{occupied:false,design:vehicleStyle});vehicleRoot=createVehicleRig(vehicleModel,selected?.color||0x00894e);}
      vehicleModel?.setNight(night);
      vehicleRoot.name=`Player ${type} ${vehicleStyle||''}`;scene.add(vehicleRoot);
      pos.set(pose.x,pose.y,pose.z);heading=pose.yaw;vehiclePitch=pose.pitch||0;yaw=heading+Math.PI;steeringNow=0;speedNow=0;return{ok:true};
    }
    if(vehicleRoot){
      let exit=null;
      exit=findExit(pos,heading,vehicle);
      if(!exit)return{error:'Yahan utarne ki jagah nahi. Thoda aage clear road par jao.'};
      const two=['bike','scooter'].includes(vehicle);mountFrom=pos.clone();mountT=two?0:2;pos.set(exit.x,exit.y,exit.z);removeVehicle();avatar.setMotorcycle(false);if(helmetMesh)helmetMesh.visible=false;
    }
    vehicle=type;vehicleStyle=null;cycling=type==='cycle';avatar.root.visible=true;avatar.setCycling(cycling);speedNow=0;return{ok:true};
  }
  let frozen = false,crashed=false,fall=null,fallenBike=null,wreck=null,wreckAge=0;
  function clearFallenBike(){if(fallenBike){scene.remove(fallenBike);if(fallenBike.userData.owned)fallenBike.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}fallenBike=null;}
  function launch(hit){
    avatar.setFirstPerson(false);
    if(cycling){fallenBike=avatar.cloneCycle();if(fallenBike){fallenBike.position.copy(pos);fallenBike.position.y+=.35;fallenBike.rotation.set(0,heading,1.35);scene.add(fallenBike);const box=new THREE.Box3().setFromObject(fallenBike);fallenBike.position.y+=Math.max(0,pos.y+.02-box.min.y);}cycling=false;vehicle='walk';avatar.setCycling(false);}
    const force=hit?.direction||{x:Math.sin(heading),z:Math.cos(heading)};
    fall={t:0,duration:.9,dx:force.x*Math.min(4,1+(hit?.speed||3)*.15),dz:force.z*Math.min(4,1+(hit?.speed||3)*.15),rise:null};
    avatar.root.rotation.y=Math.atan2(force.x,force.z);heading=avatar.root.rotation.y;avatar.setActivity(null);
  }
  let speedNow = 0;
  let actualSpeed = 0;
  let distanceCycled = 0;
  let sitting=null,carrying=false,runToggle=false,eatTime=0,foodProp=null,payTime=0,sitAnim=null,payProp=null;
  const listeners = { move: [] };

  // ---------- keyboard ----------
  const keys = new Set();
  window.addEventListener("keydown", (e) => {
    if (isTyping(e)) return;
    if(e.code==='Space'&&!e.repeat&&vehicle==='walk'){e.preventDefault();jump();}
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
    keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());

  // ---------- touch joystick ----------
  const driveInput = {steer:0, throttle:0, brake:0, gear:1};
  const joy = { x: 0, y: 0, id: null };
  if (joystickEl) {
    const knob = joystickEl.querySelector(".knob");
    let joyBounds=null;
    const radius = () => Math.max(18,((joyBounds?.width||joystickEl.clientWidth)-44)/2);
    const start = (e) => {
      if(joy.id!==null)return;
      joy.id = e.pointerId;joyBounds=joystickEl.getBoundingClientRect();
      joystickEl.setPointerCapture(e.pointerId);
      moveJoy(e);
    };
    const moveJoy = (e) => {
      if (e.pointerId !== joy.id) return;
      const b = joyBounds||joystickEl.getBoundingClientRect();
      let dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2);
      const r=radius(),len = Math.hypot(dx, dy);
      if (len > r) { dx = (dx / len) * r; dy = (dy / len) * r; }
      joy.x = dx / r; joy.y = dy / r;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const end = (e) => {
      if (e.pointerId !== joy.id) return;
      joy.id = null; joyBounds=null;joy.x = joy.y = 0;
      knob.style.transform = "";
    };
    window.addEventListener('resize',()=>{joyBounds=null;});
    joystickEl.addEventListener("pointerdown", start);
    joystickEl.addEventListener("pointermove", moveJoy);
    joystickEl.addEventListener("pointerup", end);
    joystickEl.addEventListener("pointercancel", end);
    joystickEl.addEventListener("lostpointercapture", end);
  }

  // ---------- drag to look ----------
  let dragId = null, lastX = 0, lastY = 0, dragDist = 0,pinchDistance=null;
  const pointers=new Map();
  dom.addEventListener("pointerdown", (e) => {
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});dom.setPointerCapture(e.pointerId);
    if(pointers.size>1){const p=[...pointers.values()];pinchDistance=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);return;}
    dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; dragDist = 0;
  });
  dom.addEventListener("pointermove", (e) => {
    if(pointers.has(e.pointerId))pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size>1){const p=[...pointers.values()],d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);if(pinchDistance&&d>10){camDist=THREE.MathUtils.clamp(camDist*pinchDistance/d,3,45);dragDist=20;}pinchDistance=d;return;}
    if (e.pointerId !== dragId) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    dragDist += Math.abs(dx) + Math.abs(dy);
    lastLookAt=performance.now();yaw -= dx * 0.005;
    pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, viewMode==='eyes'?-0.85:0.05, viewMode==='eyes'?1.05:1.2);
    lastX = e.clientX; lastY = e.clientY;
  });
  const endDrag = (e) => {pointers.delete(e.pointerId);pinchDistance=null;if(e.pointerId===dragId)dragId=null;if(pointers.size===1){const [id,p]=[...pointers.entries()][0];dragId=id;lastX=p.x;lastY=p.y;}};
  dom.addEventListener("pointerup", endDrag);
  dom.addEventListener("pointercancel", endDrag);
  dom.addEventListener("wheel", (e) => { camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.02, 3, 60); }, { passive: true });

  let camDist = 6.5;
  let viewMode='follow';
  function setCameraMode(id){const m=modeDefinition(id);viewMode=m.id;camDist=m.distance||6.5;pitch=m.id==='eyes'?0:0.26;camera.fov=m.fov;camera.near=m.id==='eyes'?0.06:0.18;camera.updateProjectionMatrix();avatar.setFirstPerson(m.id==='eyes');}
  const camTarget = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const constrainCamera=createCameraCollision(cameraObstacles);
  function findExit(point,angle,type){
    const halfLength=vehicleSpec(type,vehicleStyle)?.length/2||.8,side=['bike','scooter','cycle'].includes(type)?.95:1.9;
    for(const [across,along] of [[-side,0],[side,0],[0,halfLength+.75],[0,-halfLength-.75],[-side,halfLength],[side,halfLength],[-side,-halfLength],[side,-halfLength]]){
      const x=point.x+Math.cos(angle)*across+Math.sin(angle)*along,z=point.z-Math.sin(angle)*across+Math.cos(angle)*along,y=navigation?.surface(x,z,point.y,.38);
      if(y!==undefined&&withinArea(x,z))return{x,y,z};
    }
    return null;
  }

  function jump(){
    if(frozen||crashed||sitting||carrying||eventSpot||vehicle!=='walk'||jumpHeight>0||jumpVelocity>0)return false;
    jumpVelocity=4.2;jumpHeight=.001;return true;
  }
  function update(dt,elapsedDt=dt) {
    actualSpeed = 0;
    if(!frozen&&(jumpHeight>0||jumpVelocity>0)){jumpVelocity-=9.8*dt;jumpHeight=Math.max(0,jumpHeight+jumpVelocity*dt);if(jumpHeight===0)jumpVelocity=0;}
    mountT=Math.min(2,mountT+dt);gestureTime=Math.max(0,gestureTime-dt);
    const twoWheeler=['bike','scooter'].includes(vehicle);
    if(vehicleRoot&&!specialRide)avatar.setMotorcycle(mountT>.6,vehicleRoot.userData.rider);
    else if(specialRide)avatar.setMotorcycle(false);
    if(wreck){wreckAge+=dt;if(wreckAge>65){scene.remove(wreck.root);wreck.root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});wreck=null;}}
    if(fall){
      fall.t+=dt;
      if(fall.t>=fall.duration&&fall.rise===null&&(keys.has('KeyW')||keys.has('Space')||Math.hypot(joy.x,joy.y)>.3))fall.rise=0;
      if(fall.t<fall.duration){const factor=Math.max(0,1-fall.t/fall.duration);const oldX=pos.x,oldZ=pos.z;navigation?.move(pos,fall.dx*factor*dt,fall.dz*factor*dt,.38);if(!withinArea(pos.x,pos.z)){pos.x=oldX;pos.z=oldZ;}}
      if(fall.rise!==null){fall.rise=Math.min(1,fall.rise+dt/.65);avatar.setFall((1-fall.rise)*Math.PI/2,0);if(fall.rise>=1){fall=null;avatar.setFall();avatar.setFirstPerson(viewMode==='eyes');crashed=false;clearFallenBike();}}
      else avatar.setFall(Math.min(1,fall.t/.65)*Math.PI/2,Math.max(0,Math.sin(Math.min(1,fall.t/fall.duration)*Math.PI))*.95);
    }
    if(navigation&&!sitting&&!vehicleRoot){const h=navigation.surface(pos.x,pos.z,pos.y,cycling?0.52:0.38);if(h!==undefined)pos.y=h;else{const p=navigation.safePoint(pos.x,pos.z,pos.y,cycling?0.52:0.38,.65);if(withinArea(p.x,p.z))pos.set(p.x,p.y,p.z);}}
    let ix = 0, iz = 0;
    if (!frozen && !crashed && mountT>1.1) {
      if (keys.has("KeyW") || keys.has("ArrowUp")) iz -= 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) iz += 1;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) ix -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) ix += 1;
      ix += joy.x; iz += joy.y;
      if(vehicleRoot&&!specialRide){ix += driveInput.steer; iz += driveInput.brake-driveInput.throttle;}
    }
    if(sitting||payTime>0||eventSpot){ix=0;iz=0;speedNow=0;}
    const len = Math.hypot(ix, iz);
    if (len > 1) { if(vehicleRoot){ix=THREE.MathUtils.clamp(ix,-1,1);iz=THREE.MathUtils.clamp(iz,-1,1);}else{ix /= len; iz /= len;} }
    const run = runToggle||Math.hypot(joy.x,joy.y)>0.88||keys.has("ShiftLeft") || keys.has("ShiftRight");
    // Bicycles obey the same campus limit as bikes and scooters.
    const cycleKmh=cycling&&navigation?.zones.some(z=>z.id==='ldrp-campus'&&z.contains(pos.x,pos.z))?Math.min(VEHICLES.cycle.maxKmh,CONTENT.gameplay.campusMaxKmh):VEHICLES.cycle.maxKmh;
    const maxSpeed = carrying?1.2:cycling ? cycleKmh/3.6 : run ? 5.2 : 1.8;
    const target = Math.min(len, 1) * maxSpeed;
    // Keep on-foot movement responsive without snapping: accelerate into a
    // walk/run and brake a little faster when the thumb is released. A bicycle
    // still builds up and coasts down over roughly two seconds.
    const speedResponse = cycling ? 1.1 : target > speedNow ? 8 : 12;
    speedNow += (target - speedNow) * Math.min(1, dt * speedResponse);

    if(specialRide){
      const input={steer:THREE.MathUtils.clamp(ix,-1,1),throttle:THREE.MathUtils.clamp(-iz,-1,1),brake:keys.has('Space')||driveInput.brake>0};
      const moved=specialRide.update(dt,input,{x:pos.x,y:pos.y,z:pos.z,yaw:heading});
      if(moved){pos.set(moved.x,moved.y,moved.z);heading=moved.yaw??heading;vehiclePitch=moved.pitch||0;actualSpeed=moved.actualSpeed||0;driveSpeed=actualSpeed;}
      vehicleRoot.position.copy(pos);vehicleRoot.rotation.set(vehiclePitch,heading,0,'YXZ');
      avatar.root.rotation.set(0,heading,0,'YXZ');avatar.setActivity('sit');
    } else if(vehicleRoot){
      const forward=driveInput.throttle>0||keys.has('KeyW')||keys.has('ArrowUp');
      const backward=driveInput.brake>0||keys.has('KeyS')||keys.has('ArrowDown');
      const braking=keys.has('Space')||(forward&&backward);
      driveSpeed=crashed||frozen?0:braking?Math.sign(driveSpeed)*Math.max(0,Math.abs(driveSpeed)-VEHICLES[vehicle].brake*dt):drivingSpeed(driveSpeed,-iz,dt,vehicle);
      steeringNow+=(THREE.MathUtils.clamp(ix,-1,1)-steeringNow)*(1-Math.exp(-dt*8));
      if(twoWheeler&&navigation?.zones.some(z=>z.id==='ldrp-campus'&&z.contains(pos.x,pos.z)))driveSpeed=Math.min(driveSpeed,CONTENT.gameplay.campusMaxKmh/3.6);
      // Bicycle-model steering: yaw rate follows signed speed, so the vehicle
      // only turns while rolling, turns tighter when slow and the nose swings
      // the opposite way when reversing, like a real car or bike.
      const spec=vehicleSpec(vehicle,vehicleStyle),wheelbase=spec.wheelbase||(vehicle==='auto'?1.74:vehicleRoot.userData.physics?.wheelbase||1.29);
      const sp=Math.abs(driveSpeed),steer=steeringAngle(steeringNow,sp,vehicle,wheelbase);
      const moved=moveDrivenVehicle({x:pos.x,y:pos.y,z:pos.z,yaw:heading,pitch:vehiclePitch},{speed:driveSpeed,steer,wheelbase,dt,elapsed:elapsedDt,type:vehicle,spec,surface:driving,allowed:withinArea});
      pos.set(moved.x,moved.y,moved.z);heading=moved.yaw;vehiclePitch=moved.pitch;driveSpeed=moved.speed;actualSpeed=moved.actualSpeed;
      const distance=moved.distance;
      advanceVehicleMotion(vehicleMotion,{dt,distance,speed:driveSpeed,steer,type:vehicle,wheelbase});
      vehicleRoot.userData.updateMotion?.(vehicleMotion);
      if(vehicleRoot.userData.rider){vehicleRoot.userData.rider.type=vehicle;vehicleRoot.userData.rider.steer=steer;vehicleRoot.userData.rider.frontZ=spec.frontAxleZ??(twoWheeler?.65:.96);}
      vehicleRoot.position.copy(pos);vehicleRoot.rotation.set(vehiclePitch,heading,twoWheeler?vehicleMotion.roll:0,'YXZ');
      // The rider must always face the vehicle's front. Mounting snaps the
      // vehicle to the road's yaw, so without this a bike/scooter rider kept
      // their on-foot facing and could sit backwards.
      avatar.root.rotation.y=heading;
      if(actualSpeed>0)for(const fn of listeners.move)fn(Math.abs(distance),pos);
    } else if (len > 0.05) {
      // Move relative to where the camera is looking.
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const mx = fx * -iz + rx * ix, mz = fz * -iz + rz * ix;
      const ml = Math.hypot(mx, mz) || 1;
      let step = speedNow * dt, dirX = mx / ml, dirZ = mz / ml;
      const oldX = pos.x, oldZ = pos.z;
      if (cycling) {
        // A bicycle rolls along its heading and turns in an arc (min ~2.2 m
        // radius); it slows to turn sharply instead of sliding sideways.
        let d = Math.atan2(Math.sin(Math.atan2(mx, mz) - heading), Math.cos(Math.atan2(mx, mz) - heading));
        const rate = Math.max(.9, speedNow / 2.2) * dt;
        heading += Math.max(-rate, Math.min(rate, d));
        step *= Math.max(.25, Math.cos(Math.min(Math.abs(d), 1.3)));
        dirX = Math.sin(heading); dirZ = Math.cos(heading);
      }
      let nx = pos.x + dirX * step, nz = pos.z + dirZ * step;
      if (bounds) { nx = THREE.MathUtils.clamp(nx, bounds.minX, bounds.maxX); nz = THREE.MathUtils.clamp(nz, bounds.minZ, bounds.maxZ); }
      if (navigation) navigation.move(pos, nx-pos.x, nz-pos.z, cycling ? 0.52 : 0.38);
      else { pos.x = nx; pos.z = nz; }
      if(!withinArea(pos.x,pos.z)){pos.x=oldX;pos.z=oldZ;}
      const moved = Math.hypot(pos.x-oldX, pos.z-oldZ);
      actualSpeed = elapsedDt > 0 ? moved / elapsedDt : 0;
      if (!cycling) {
        const want = Math.atan2(mx, mz);
        let d = want - heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        heading += d * Math.min(1, dt * 10);
      }
      avatar.root.rotation.y = heading;
      if (cycling) distanceCycled += moved;
      if (moved > 0) for (const fn of listeners.move) fn(moved, pos);
    }
    if(specialRide){
      // Special rides can expose a local passenger seat. The Christmas
      // sleigh keeps the player beside Santa instead of stacking both avatars
      // in the driver's seat.
      const seat=specialRide.passengerOffset||{x:0,y:1.02,z:-.42};
      const seatX=pos.x+Math.cos(heading)*seat.x+Math.sin(heading)*seat.z;
      const seatZ=pos.z-Math.sin(heading)*seat.x+Math.cos(heading)*seat.z;
      avatar.root.position.set(seatX,pos.y+seat.y,seatZ);avatar.root.rotation.set(0,heading,0,'YXZ');
    }else avatar.root.position.copy(pos);
    if(vehicleRoot&&!specialRide)avatar.root.rotation.set(vehiclePitch+(twoWheeler?0:vehicleMotion.pitch),heading,vehicleMotion.roll,'YXZ');else if(!specialRide)avatar.root.rotation.x=0;
    if(cycling){const fx=Math.sin(heading)*.57,fz=Math.cos(heading)*.57,front=navigation?.surface(pos.x+fx,pos.z+fz,pos.y,.52,Infinity),rear=navigation?.surface(pos.x-fx,pos.z-fz,pos.y,.52,Infinity);if(front!==undefined&&rear!==undefined)avatar.root.rotation.set(-Math.atan2(front-rear,1.14),heading,0,'YXZ');}
    if(vehicleRoot)vehicleRoot.visible=true;
    if(!specialRide&&mountT<1.1&&mountFrom)avatar.root.position.lerpVectors(mountFrom,pos,Math.min(1,mountT/1.1));
    avatar.root.position.y+=jumpHeight;
    if(sitAnim){sitAnim.time+=dt;if(sitAnim.time<0.55)avatar.root.position.lerpVectors(sitAnim.from,pos,sitAnim.time/0.55);else sitAnim=null;}
    eatTime=Math.max(0,eatTime-dt);
    payTime=Math.max(0,payTime-dt);
    networkActivity=specialRide?'sit':jumpHeight>0?'jump':mountT<.6?'helmet':gestureTime>0?gesture:payTime>0?'pay':eatTime>0?(sitting?'eat':'eat-standing'):sitting&&!sitAnim?(sittingGround?'ground-sit':'sit'):carrying?'carry':null;
    avatar.setActivity(networkActivity);
    avatar.update(dt, sitAnim?1.4:actualSpeed);
    if (specialRide?.passengerSeat) {
      // Align the animated pelvis with the sleigh's actual cushion after the
      // sit pose has been applied. This prevents the seat from looking like a
      // floating platform below a standing rider.
      avatar.root.updateWorldMatrix(true, true);
      const hip=avatar.socket('Hips');
      const seat=specialRide.passengerSeat;
      const targetY=pos.y+seat.y;
      avatar.root.position.y+=targetY-(avatar.root.position.y+hip.y);
    }
    if(twoWheeler&&mountT>.55){if(!helmetMesh){helmetMesh=new THREE.Mesh(new THREE.SphereGeometry(.14,18,12,0,Math.PI*2,0,Math.PI*.65),new THREE.MeshStandardMaterial({color:0x252e30,roughness:.38}));avatar.root.add(helmetMesh);}helmetMesh.visible=viewMode!=='eyes';helmetMesh.position.copy(avatar.socket('Head')).add(new THREE.Vector3(0,.15,0));}else if(helmetMesh)helmetMesh.visible=false;
    if(foodProp){foodProp.visible=eatTime>0;foodProp.position.copy(avatar.socket('LeftHand'));}
    if(payProp){payProp.visible=payTime>0;payProp.position.copy(avatar.socket('RightHand'));}

    // Re-centre behind a moving vehicle after the player finishes looking.
    // This keeps on-screen left/right consistent with the vehicle's front.
    if(vehicleRoot&&Math.abs(driveSpeed)>.15&&dragId===null&&performance.now()-lastLookAt>1400&&['follow','wide','eyes'].includes(viewMode)){
      const delta=Math.atan2(Math.sin(heading+Math.PI-yaw),Math.cos(heading+Math.PI-yaw));
      yaw+=delta*Math.min(1,dt*(viewMode==='eyes'?7:3));
    }
    // Follow camera.
    camTarget.set(pos.x, pos.y + jumpHeight + (specialRide ? 1.8 : vehicleRoot ? 1.0 : 1.6), pos.z);
    if(viewMode==='eyes') {
      // Use the seated character's actual eye position, including right-hand
      // drive seat offset, steering pose, slope and lean. Keep the dashboard.
      const eyes=avatar.socket('Head').add(new THREE.Vector3(0,.06,.08));
      avatar.root.updateWorldMatrix(true,false);camTarget.copy(avatar.root.localToWorld(eyes));
      tmp.copy(camTarget).add(new THREE.Vector3(-Math.sin(yaw)*.06,0,-Math.cos(yaw)*.06));
      constrainCamera(camTarget,tmp);camera.position.copy(tmp);
      camera.lookAt(camera.position.x-Math.sin(yaw)*Math.cos(pitch),camera.position.y-Math.sin(pitch),camera.position.z-Math.cos(yaw)*Math.cos(pitch));return;
    }
    // The Christmas sleigh is a long, tall vehicle with a team behind it.
    // Pull the follow camera back so the rider, sleigh and reindeer read as
    // one believable composition instead of a red wall filling the viewport.
    const dist = Math.max(3,camDist + (specialRide ? 5.2 : vehicleRoot ? (twoWheeler?-1:.4) : cycling ? 1.5 : 0)),cameraYaw=viewMode==='front'?heading:yaw;
    tmp.set(
      camTarget.x + Math.sin(cameraYaw) * Math.cos(pitch) * dist,
      camTarget.y + Math.sin(pitch) * dist,
      camTarget.z + Math.cos(cameraYaw) * Math.cos(pitch) * dist
    );
    camera.position.lerp(tmp,1-Math.exp(-dt*8));
    camera.position.y=Math.max(pos.y+0.2,camera.position.y);
    constrainCamera(camTarget,camera.position);
    const closeLens=camera.position.distanceTo(camTarget)<.9;
    avatar.setFirstPerson(closeLens);if(closeLens&&helmetMesh)helmetMesh.visible=false;
    camera.lookAt(camTarget);
  }

  return {
    get crashed(){return crashed;},
    get canGetUp(){return !!fall&&fall.t>fall.duration&&fall.rise===null;},
    get fallen(){return !!fall;},get wreck(){return wreck;},
    getUp(){if(!fall||fall.t<fall.duration)return false;fall.rise=0;return true;},
    recoverAt(point){
      removeVehicle();clearFallenBike();if(wreck){scene.remove(wreck.root);wreck.root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});wreck=null;}
      crashed=false;fall=null;vehicle='walk';cycling=false;speedNow=actualSpeed=driveSpeed=0;mountT=2;mountFrom=null;
      keys.clear();joy.x=joy.y=0;joy.id=null;driveInput.steer=driveInput.throttle=driveInput.brake=0;
      avatar.setFall();avatar.setMotorcycle(false);avatar.setCycling(false);avatar.setActivity(null);avatar.setFirstPerson(viewMode==='eyes');avatar.root.visible=true;if(helmetMesh)helmetMesh.visible=false;
      if(point)pos.set(point.x,point.y,point.z);avatar.root.position.copy(pos);
    },
    poseWreck(p){if(!wreck)return;Object.assign(wreck,p);wreck.root.position.set(p.x,p.y,p.z);wreck.root.rotation.y=p.yaw;},
    resumeAfterAccident(){if(fall)return;crashed=false;avatar.root.visible=true;},
    leaveWreck(hide=false){if(!vehicleRoot)return false;const type=vehicle,root=vehicleRoot;wreck={root,x:pos.x,y:pos.y,z:pos.z,yaw:heading,type,...vehicleSpec(type,vehicleStyle)};wreckAge=0;vehicleRoot=null;vehicleModel=null;vehicle='walk';vehicleStyle=null;cycling=false;avatar.setMotorcycle(false);avatar.root.visible=!hide;const x=pos.x+Math.cos(heading)*1.8,z=pos.z-Math.sin(heading)*1.8,p=navigation?.safePoint(x,z,pos.y,.38,3)||{x,y:pos.y,z};pos.set(p.x,p.y,p.z);avatar.root.position.copy(pos);return true;},
    stopAt(p){pos.set(p.x,(p.y||0)-jumpHeight,p.z);heading=p.yaw??heading;speedNow=actualSpeed=driveSpeed=0;avatar.root.position.copy(pos);if(vehicleRoot){vehicleRoot.position.copy(pos);vehicleRoot.rotation.set(vehiclePitch,heading,0,'YXZ');}},
    hit(info){if(crashed)return;jumpHeight=jumpVelocity=0;crashed=true;speedNow=actualSpeed=driveSpeed=0;keys.clear();if(vehicleRoot&&['bike','scooter'].includes(vehicle)){fallenBike=vehicleRoot;fallenBike.userData.owned=true;fallenBike.position.copy(pos);fallenBike.rotation.set(0,heading,1.3);const box=new THREE.Box3().setFromObject(fallenBike);fallenBike.position.y+=Math.max(0,pos.y+.02-box.min.y);vehicleRoot=null;vehicleModel=null;vehicle='walk';avatar.setMotorcycle(false);avatar.root.visible=true;launch(info);}else if(vehicleRoot){vehicleRoot.rotation.z=.025;damageVehicle(vehicleRoot,Math.min(1.5,(info?.speed||5)/8));}else launch(info);},
    get position() { airbornePosition.copy(pos);airbornePosition.y+=jumpHeight;return airbornePosition; },
    get heading() { return heading; },
    get cycling() { return cycling; },
    get vehicle(){return vehicle;},get vehicleDesign(){return vehicleStyle;},get vehicleSpec(){return vehicleSpec(vehicle,vehicleStyle);},get motionState(){return {...vehicleMotion,design:vehicleStyle};},get driveDirection(){return driveSpeed<-.02?'R':driveSpeed>.02?'D':'STOP';},get speedKmh(){return actualSpeed*3.6;},get areaLocked(){return areaLocked;},get specialRide(){return !!specialRide;},setVehicle,mountSpecialVehicle,
    get speedLimitKmh(){const max=VEHICLES[vehicle].maxKmh;return ['cycle','bike','scooter'].includes(vehicle)&&navigation?.zones.some(z=>z.id==='ldrp-campus'&&z.contains(pos.x,pos.z))?Math.min(max,CONTENT.gameplay.campusMaxKmh):max;},
    get soleHeight(){return avatar.soleHeight;},
    setNight(on){night=on;vehicleModel?.setNight(on);},
    gesture(kind,seconds=1.8){gesture=kind;gestureTime=seconds;},
    boardParked(record){const before=pos.clone();if(record.type!=='cycle'&&!driving.pose(record.x,record.z,record.yaw,record.type,record.y,vehicleSpec(record.type,record.design)))return{error:'Vehicle ke paas khuli jagah chahiye.'};pos.set(record.x,record.y,record.z);const result=setVehicle(record.type,record.design);if(result.error)pos.copy(before);else{heading=record.yaw;mountFrom=before;mountT=0;}return result;},
    parkAt(record){
      const exit=findExit(record,record.yaw,vehicle);if(!exit)return{error:'Is bay ka rasta blocked hai. Paas ka khula bay choose karo.'};
      removeVehicle();vehicle='walk';cycling=false;avatar.setCycling(false);avatar.setMotorcycle(false);avatar.root.visible=true;if(helmetMesh)helmetMesh.visible=false;
      pos.set(exit.x,exit.y,exit.z);avatar.root.position.copy(pos);speedNow=actualSpeed=0;mountT=2;return{ok:true};
    },
    get cameraMode(){return viewMode;},get cameraFov(){return camera.fov;},setCameraMode,
    setCameraFov(value){camera.fov=THREE.MathUtils.clamp(value,45,90);camera.updateProjectionMatrix();},
    get sitting(){return sitting;},get carrying(){return carrying;},get running(){return runToggle;},
    toggleRun(){runToggle=!runToggle;return runToggle;},
    setCarrying(on){carrying=on;if(on&&cycling){vehicle='walk';cycling=false;avatar.setCycling(false);}},
    eat(item=''){
      eatTime=10;if(foodProp){avatar.root.remove(foodProp);foodProp.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
      foodProp=new THREE.Group();avatar.root.add(foodProp);
      const tea=/chai|coffee|soda/i.test(item),mat=new THREE.MeshStandardMaterial({color:tea?0xd9cdb1:0xb5bfbc,metalness:tea?0:0.7,roughness:0.5});
      const dish=new THREE.Mesh(new THREE.CylinderGeometry(tea?0.045:0.18,tea?0.032:0.18,tea?0.08:0.015,20),mat);dish.position.y=0.02;foodProp.add(dish);
      const food=new THREE.Mesh(new THREE.CylinderGeometry(tea?0.038:0.08,tea?0.038:0.08,0.015,16),new THREE.MeshStandardMaterial({color:tea?0x815837:0x9b5d2f}));food.position.set(tea?0:-0.04,tea?0.065:0.04,0);foodProp.add(food);
    },
    pay(){payTime=2.5;if(!payProp){payProp=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.003,0.045),new THREE.MeshStandardMaterial({color:0xb0bc8f,roughness:1}));avatar.root.add(payProp);}},
    sit(seat){if(vehicleRoot||jumpHeight>0)return false;if(cycling){vehicle='walk';cycling=false;avatar.setCycling(false);}sitAnim={from:pos.clone(),time:0};sitting=seat.id;sittingGround=seat.kind==='ground';pos.set(seat.x,seat.y??0.04,seat.z);heading=seat.yaw;avatar.root.rotation.y=heading;return true;},
    stand(){if(!sitting)return;const safe=navigation?.safePoint(pos.x,pos.z,0,0.38)||pos;pos.set(safe.x,safe.y,safe.z);sitting=null;sitAnim=null;sittingGround=false;},
    get speed() { return actualSpeed; },
    get distanceCycled() { return distanceCycled; },
    get wasDrag() { return dragDist > 8; },
    update,
    jump,
    onMove(fn) { listeners.move.push(fn); },
    // faceYaw 0 = camera south of the player looking north, toward the landmark.
    teleport(x, z, faceYaw = 0, height = 0) {
      if(sitting||carrying)return false;
      const safe = navigation ? navigation.safePoint(x, z, height) : { x, y: 0, z };
      const destinationArea=playArea?.(safe.x,safe.z);if(playArea&&!destinationArea)return false;
      areaId=destinationArea;
      jumpHeight=jumpVelocity=0;crashed=false;fall=null;avatar.setFall();clearFallenBike();removeVehicle();vehicle='walk';cycling=false;avatar.setCycling(false);avatar.root.visible=true;areaLocked=!!playArea?.(x,z);
      pos.set(safe.x, safe.y, safe.z);
      speedNow = actualSpeed = 0;
      avatar.root.position.copy(pos);
      yaw = faceYaw; heading = faceYaw + Math.PI;
      avatar.root.rotation.y = heading;
      camera.position.set(pos.x + Math.sin(yaw) * 8, pos.y + 5, pos.z + Math.cos(yaw) * 8);
    },
    setLook(lookId, skin) {
      scene.remove(avatar.root);
      avatar.dispose?.();
      avatar = createAvatar(lookId, skin);
      if(helmetMesh)avatar.root.add(helmetMesh);
      avatar.root.position.copy(pos);
      avatar.root.rotation.y = heading;
      avatar.setCycling(cycling);
      avatar.setFirstPerson(viewMode==='eyes');
      avatar.root.visible=true;
      scene.add(avatar.root);
    },
    // Camera distance and pitch (also used for the "photo" overview of a place).
    setView(dist, p) { camDist = dist; if (p != null) pitch = p; },
    toggleCycle(on = !cycling) {
      setVehicle(on?'cycle':'walk');return cycling;
    },
    wave() { networkWave++;avatar.wave(); },
    get networkPose(){return {speed:actualSpeed,y:pos.y+jumpHeight,activity:networkActivity,wave:networkWave,pitch:vehiclePitch};},
    setEmote(kind,phase=0){avatar.setEmote(kind,phase);},
    setEventSpot(point){
      if(!point){eventSpot=null;avatar.setEmote(null);return;}
      jumpHeight=jumpVelocity=0;
      if(!eventSpot){setVehicle('walk');this.teleport(point.x,point.z,point.heading||0,point.y);}
      eventSpot={...point};pos.set(point.x,point.y,point.z);avatar.root.position.copy(pos);speedNow=actualSpeed=0;
    },
    get eventSpot(){return eventSpot;},
    setDriveInput(input) { Object.assign(driveInput,input); },
    resetInput(){keys.clear();joy.x=joy.y=0;joy.id=null;driveInput.steer=driveInput.throttle=driveInput.brake=0;steeringNow=0;if(joystickEl)joystickEl.querySelector(".knob").style.transform="";},
    freeze(on) { frozen = on; if (on) {keys.clear();joy.x=joy.y=0;driveInput.steer=driveInput.throttle=driveInput.brake=0;driveSpeed=0;if(joystickEl)joystickEl.querySelector(".knob").style.transform="";} },
    withinArea,get areaId(){return areaId;},
    keys,
  };
}

export function isTyping(e) {
  const t = e.target;
  return t && (t.closest?.("input,textarea,select,[contenteditable=true]") || t.isContentEditable);
}
