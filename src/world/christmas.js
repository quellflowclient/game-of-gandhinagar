import * as THREE from 'three';
import * as T from './textures.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: .72, metalness: .04, ...options });
}

function addMesh(group, geometry, mat, x = 0, y = 0, z = 0, ry = 0) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function beam(group, a, b, radius, mat) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const d = to.clone().sub(from), mid = from.clone().add(to).multiplyScalar(.5);
  const mesh = addMesh(group, new THREE.CylinderGeometry(radius, radius, d.length(), 18), mat);
  mesh.position.copy(mid);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return mesh;
}

function fitModel(root, targetDimension, axis = 'max') {
  root.updateMatrixWorld(true);
  const before = new THREE.Box3().setFromObject(root), size = before.getSize(new THREE.Vector3());
  const dimension = axis === 'y' ? size.y : axis === 'z' ? size.z : Math.max(size.x, size.z);
  if (dimension > 0) root.scale.multiplyScalar(targetDimension / dimension);
  root.updateMatrixWorld(true);
  const after = new THREE.Box3().setFromObject(root);
  root.position.y -= after.min.y;
  return new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
}

function playFirstAnimation(gltf, root, mixerKey) {
  if (!gltf.animations?.length) return null;
  const mixer = new THREE.AnimationMixer(root);
  const clip = gltf.animations.find(a => /idle|look|stand/i.test(a.name)) || gltf.animations[0];
  mixer.clipAction(clip).play();
  mixer.name = mixerKey;
  return mixer;
}

async function loadRealChristmasModels(sleighRoot, renderer) {
  if (!renderer) return;
  const ktx = new KTX2Loader().setTranscoderPath('/models/vehicles/basis/').detectSupport(renderer);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx);
  try {
    const [santa, reindeer, sleigh] = await Promise.all([
      loader.loadAsync('/models/christmas/santa-real.glb'),
      loader.loadAsync('/models/christmas/reindeer-real.glb'),
      loader.loadAsync('/models/christmas/sleigh-real.glb'),
    ]);
    sleighRoot.userData.installRealModels?.({ santa, reindeer, sleigh });
  } catch (error) {
    console.warn('Real Christmas models unavailable; keeping fallback models.', error);
  } finally {
    ktx.dispose();
  }
}

function createSleigh() {
  const root = new THREE.Group();
  root.name = 'BRO Christmas Santa sleigh';
  const red = material(0x8d1722, { metalness: .42, roughness: .24 });
  const redDark = material(0x4f0e18, { metalness: .3, roughness: .3 });
  const gold = material(0xd9a83b, { metalness: .8, roughness: .22 });
  const leather = material(0x3c1715, { roughness: .5 });
  const cream = material(0xe9e0c9, { roughness: .9 });
  const skin = material(0x8c583d, { roughness: .8 });
  const white = material(0xf5f4ed, { roughness: .8 });
  const black = material(0x18191b, { roughness: .55 });
  const warm = new THREE.MeshStandardMaterial({ color: 0xffd36a, emissive: 0xff8a19, emissiveIntensity: 1.5, roughness: .26 });
  const lanterns = [];
  const santaGroup = new THREE.Group(); santaGroup.name = 'Santa placeholder'; root.add(santaGroup);

  // A deep lacquered body, a raised back and a real curved sleigh silhouette.
  // The bevelled extrusion keeps the vehicle from reading like stacked boxes.
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.58, 0); hullShape.lineTo(1.58, 0);
  hullShape.quadraticCurveTo(1.86, .12, 1.78, .5);
  hullShape.lineTo(1.46, 1.15); hullShape.lineTo(-1.46, 1.15);
  hullShape.quadraticCurveTo(-1.86, .5, -1.58, 0);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 2.36, bevelEnabled: true, bevelSegments: 3, bevelSize: .1, bevelThickness: .08, curveSegments: 5 });
  hullGeo.translate(0, 0, -1.18);
  addMesh(root, hullGeo, red, 0, .42, 0);
  // Low backrest: it frames Santa instead of hiding the driver behind a red wall.
  addMesh(root, new THREE.BoxGeometry(2.7, .72, .2), red, 0, 1.42, -.95);
  addMesh(root, new THREE.BoxGeometry(2.4, .18, 1.35), leather, 0, 1.23, .13);
  addMesh(root, new THREE.BoxGeometry(2.5, .12, 1.5), cream, 0, 1.37, .08);
  for (const z of [-1.08, 1.08]) beam(root, [-1.45, 1.47, z], [1.45, 1.47, z], .045, gold);
  for (const x of [-1.45, 1.45]) beam(root, [x, 1.47, -1.08], [x, 1.47, 1.08], .045, gold);
  for (const side of [-1, 1]) {
    beam(root, [side * 1.35, .32, -.96], [side * 1.88, .24, -1.55], .075, gold);
    beam(root, [side * 1.35, .32, 1.0], [side * 1.88, .24, 1.55], .075, gold);
    beam(root, [side * 1.88, .24, -1.55], [side * 1.92, .24, 1.55], .08, gold);
    beam(root, [side * 1.92, .24, -1.55], [side * 1.54, .28, -1.86], .06, gold);
  }
  for (const x of [-1.3, 1.3]) beam(root, [x, .45, -.94], [x, 1.95, -.94], .055, gold);
  beam(root, [-1.35, 1.92, -.94], [1.35, 1.92, -.94], .055, gold);
  // Premium side filigree and the tied gift sack give the sleigh the same
  // handcrafted silhouette as the approved concept instead of a plain box.
  for (const side of [-1, 1]) {
    const filigree = addMesh(root, new THREE.TorusGeometry(.52, .035, 10, 32, Math.PI * 1.35), gold, side * 1.64, .85, -.04);
    filigree.rotation.y = Math.PI / 2;
    const curl = addMesh(root, new THREE.TorusGeometry(.22, .026, 8, 24, Math.PI * 1.4), gold, side * 1.64, .9, .55);
    curl.rotation.y = Math.PI / 2;
  }
  const sack = addMesh(root, new THREE.SphereGeometry(.68, 24, 18), material(0x3f221b, { roughness: .76 }), 0, 2.05, -1.05);
  sack.scale.set(.78, 1.05, .72);
  beam(root, [-.22, 2.34, -1.05], [.22, 2.34, -1.05], .045, redDark);
  addMesh(root, new THREE.SphereGeometry(.13, 14, 10), red, 0, 2.36, -1.05);
  const addLantern = (x, z) => {
    const lamp = new THREE.Group(); lamp.position.set(x, 1.15, z);
    addMesh(lamp, new THREE.CylinderGeometry(.16, .2, .28, 16), gold, 0, 0, 0);
    addMesh(lamp, new THREE.SphereGeometry(.1, 16, 10), warm, 0, 0, 0);
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) beam(lamp, [Math.cos(a) * .13, -.1, Math.sin(a) * .13], [Math.cos(a) * .13, .1, Math.sin(a) * .13], .018, gold);
    root.add(lamp); lanterns.push(lamp);
  };
  addLantern(-1.52, -.72); addLantern(1.52, -.72);

  // Santa is seated in the driver position so the vehicle never looks empty.
  addMesh(santaGroup, new THREE.SphereGeometry(.28, 18, 12), skin, 0, 2.23, -.42);
  addMesh(santaGroup, new THREE.SphereGeometry(.31, 18, 12, 0, Math.PI * 2, 0, Math.PI * .58), white, 0, 2.45, -.42);
  addMesh(santaGroup, new THREE.SphereGeometry(.18, 16, 10), white, 0, 2.17, -.66).scale.set(.85, 1.25, .5);
  addMesh(santaGroup, new THREE.SphereGeometry(.075, 12, 8), skin, 0, 2.27, -.72);
  addMesh(santaGroup, new THREE.ConeGeometry(.38, .62, 24), red, 0, 2.72, -.42);
  addMesh(santaGroup, new THREE.SphereGeometry(.11, 14, 10), white, 0, 3.04, -.42);
  const coat = addMesh(santaGroup, new THREE.SphereGeometry(.52, 22, 14), red, 0, 1.78, -.42); coat.scale.set(.72, 1, .42);
  const belt = addMesh(santaGroup, new THREE.TorusGeometry(.37, .045, 8, 24), black, 0, 1.75, -.42); belt.rotation.x = Math.PI / 2; belt.scale.set(1, .72, 1);
  addMesh(santaGroup, new THREE.BoxGeometry(.16, .17, .06), gold, 0, 1.75, -.78);
  beam(santaGroup, [-.18, 1.9, -.42], [-.62, 1.48, .1], .075, red);
  beam(santaGroup, [.18, 1.9, -.42], [.62, 1.48, .1], .075, red);
  beam(santaGroup, [-.62, 1.48, .1], [-.38, 1.4, .28], .045, skin);
  beam(santaGroup, [.62, 1.48, .1], [.38, 1.4, .28], .045, skin);
  for (const x of [-.25, .25]) addMesh(santaGroup, new THREE.SphereGeometry(.09, 12, 8), white, x, 1.42, -.42);
  for (const x of [-.18, .18]) { addMesh(santaGroup, new THREE.CylinderGeometry(.1, .11, .42, 12), black, x, 1.08, -.42); addMesh(santaGroup, new THREE.SphereGeometry(.12, 12, 8), black, x, .83, -.62); }
  addMesh(santaGroup, new THREE.SphereGeometry(.07, 12, 8), white, -.09, 2.18, -.66);
  addMesh(santaGroup, new THREE.SphereGeometry(.07, 12, 8), white, .09, 2.18, -.66);
  addMesh(santaGroup, new THREE.TorusGeometry(.25, .025, 8, 24), black, -.1, 2.24, -.67);
  addMesh(santaGroup, new THREE.TorusGeometry(.25, .025, 8, 24), black, .1, 2.24, -.67);

  // A four-animal team matching the reference sleigh: layered bodies, faces,
  // ears, branching antlers, hooves and a separate gold harness line.
  const reindeerFur = material(0x6e3b26, { roughness: .86 });
  const reindeerDark = material(0x3b211a, { roughness: .9 });
  const reindeerCream = material(0xb9855f, { roughness: .88 });
  const reindeerBlack = material(0x171412, { roughness: .5 });
  const reindeer = [];
  for (const x of [-1.35, -.45, .45, 1.35]) {
    const z = 3.05 + Math.abs(x) * .28;
    const body = addMesh(root, new THREE.SphereGeometry(.5, 24, 16), reindeerFur, x, 1.08, z); body.scale.set(.82, .78, 1.5);
    const neck = addMesh(root, new THREE.CylinderGeometry(.23, .34, .95, 20), reindeerFur, x, 1.44, z + .48); neck.rotation.x = Math.PI / 2;
    const head = addMesh(root, new THREE.SphereGeometry(.3, 24, 16), reindeerFur, x, 1.62, z + .91); head.scale.set(.82, .76, 1.14);
    addMesh(root, new THREE.SphereGeometry(.17, 20, 12), reindeerCream, x, 1.57, z + 1.18).scale.set(.82, .7, 1.1);
    addMesh(root, new THREE.SphereGeometry(.07, 14, 10), reindeerBlack, x, 1.57, z + 1.34);
    const legs = [];
    for (const [side, front] of [[-1, -.48], [1, -.48], [-1, .48], [1, .48]]) {
      const leg = beam(root, [x + side * .2, .96, z + front], [x + side * .24, .27, z + front + (front < 0 ? -.06 : .06)], .055, body.material);
      legs.push(leg);
      addMesh(root, new THREE.ConeGeometry(.1, .2, 10), reindeerBlack, x + side * .24, .16, z + front + (front < 0 ? -.06 : .06));
    }
    for (const side of [-1, 1]) {
      beam(root, [x + side * .17, .85, z + .18], [x + side * .2, .48, z + .06], .045, body.material);
      const ear = addMesh(root, new THREE.ConeGeometry(.11, .3, 10), reindeerCream, x + side * .25, 1.82, z + .78); ear.rotation.z = side * .7;
    }
    addMesh(root, new THREE.SphereGeometry(.07, 12, 8), reindeerBlack, x - .11, 1.69, z + 1.08);
    addMesh(root, new THREE.SphereGeometry(.07, 12, 8), reindeerBlack, x + .11, 1.69, z + 1.08);
    beam(root, [x, 1.03, z - 1.02], [x + (x < 0 ? -.18 : .18), 1.18, z - 1.28], .045, reindeerDark);
    for (const side of [-1, 1]) {
      beam(root, [x + side * .16, 1.68, z + .8], [x + side * .32, 2.02, z + .6], .035, body.material);
      beam(root, [x + side * .28, 1.83, z + .6], [x + side * .55, 2.05, z + .65], .028, body.material);
      beam(root, [x + side * .35, 2.0, z + .63], [x + side * .35, 2.4, z + .64], .025, body.material);
      beam(root, [x + side * .5, 2.13, z + .65], [x + side * .78, 2.42, z + .68], .02, body.material);
      addMesh(root, new THREE.ConeGeometry(.11, .28, 6), reindeerDark, x + side * .2, .37, z + .06);
      addMesh(root, new THREE.ConeGeometry(.13, .25, 6), reindeerFur, x + side * .27, 1.84, z + .6, side * .55);
    }
    addMesh(root, new THREE.SphereGeometry(.055, 10, 8), warm, x - .11, 1.42, z + .92);
    addMesh(root, new THREE.SphereGeometry(.055, 10, 8), warm, x + .11, 1.42, z + .92);
    if (Math.abs(x) > 1.2) addMesh(root, new THREE.SphereGeometry(.095, 12, 8), warm, x, 1.35, z + .98);
    beam(root, [x, 1.06, z - .5], [0, 1.38, .12], .018, gold);
    reindeer.push({ body, legs });
  }
  beam(root, [-1.7, 1.28, 2.2], [1.7, 1.28, 2.2], .025, gold);
  beam(root, [-1.65, 1.28, 2.2], [-1.65, 1.28, 4.62], .025, gold);
  beam(root, [1.65, 1.28, 2.2], [1.65, 1.28, 4.62], .025, gold);
  addMesh(root, new THREE.SphereGeometry(.22, 16, 10), warm, -1.42, 1.05, -1.12);
  addMesh(root, new THREE.SphereGeometry(.22, 16, 10), warm, 1.42, 1.05, -1.12);
  for (const side of [-1, 1]) {
    const ornament = addMesh(root, new THREE.TorusGeometry(.42, .035, 10, 28, Math.PI * 1.55), gold, side * 1.67, .92, .08);
    ornament.rotation.y = Math.PI / 2;
  }
  root.userData.lights = root.children.filter(o => o.material === warm);
  root.userData.lanterns = lanterns;
  root.userData.reindeer = reindeer;
  root.userData.santaPlaceholder = santaGroup;
  const fallbackChildren = root.children.slice();
  root.userData.installRealModels = ({ santa, reindeer: reindeerAsset, sleigh: sleighAsset }) => {
    fallbackChildren.forEach(child => { child.visible = false; });
    root.userData.santaAvatar?.root && (root.userData.santaAvatar.root.visible = false);
    const prepareModel = model => model.traverse(object => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
      if (object.material) {
        object.material.envMapIntensity = 1.15;
        object.material.needsUpdate = true;
      }
    });
    const realSleigh = sleighAsset.scene;
    fitModel(realSleigh, 4.2, 'z');
    // Keep the runners visibly above the paving/terrain instead of letting
    // the imported mesh's lowest vertex disappear into the ground.
    realSleigh.position.y = .14;
    prepareModel(realSleigh);
    realSleigh.name = 'CC0 realistic ornate sleigh';
    // fitModel already normalises the imported runner to ground level; keep a
    // small visual lift so the runners and wheel/hoof line never disappear
    // into uneven roads or paving.
    realSleigh.position.set(0, .14, 0);
    root.add(realSleigh);
    const realSanta = santa.scene;
    fitModel(realSanta, 1.82, 'y');
    prepareModel(realSanta);
    realSanta.name = 'CC0 realistic Santa driver';
    realSanta.position.set(-.58, .72, -.5);
    // Mint's Santa faces the sleigh's forward (+Z) direction. The old PI
    // rotation made the driver visibly sit backwards.
    realSanta.rotation.y = 0;
    root.add(realSanta);

    const team = new THREE.Group();
    team.name = 'CC0 realistic reindeer team';
    const harness = new THREE.Group();
    harness.name = 'Leather harness and reins';
    const realMixers = [], deerRefs = [];
    fitModel(reindeerAsset.scene, 2.05, 'y');
    for (const [index, x] of [-1.2, -.4, .4, 1.2].entries()) {
      const deer = SkeletonUtils.clone(reindeerAsset.scene);
      prepareModel(deer);
      deer.name = `Real reindeer ${index + 1}`;
      deer.position.set(x, 0, 2.65 + Math.abs(x) * .16);
      // Normalise each imported deer independently. Some GLB poses keep the
      // hoof vertices below the asset origin, which makes the legs disappear
      // into the road even though the player avatar is correctly grounded.
      deer.updateMatrixWorld(true);
      const deerBounds = new THREE.Box3().setFromObject(deer);
      deer.position.y += Math.max(0, .1 - deerBounds.min.y);
      const deerBaseY = deer.position.y;
      team.add(deer);
      deerRefs.push({ deer, baseY: deerBaseY });
      const mixer = playFirstAnimation(reindeerAsset, deer, `reindeer-${index}`);
      if (mixer) realMixers.push(mixer);
      beam(harness, [x, 1.05, 2.02], [x, 1.04, 2.65 + Math.abs(x) * .16], .025, leather);
    }
    beam(harness, [-1.5, 1.12, 2.02], [1.5, 1.12, 2.02], .032, gold);
    beam(harness, [0, 1.12, 1.85], [0, 1.12, 2.02], .032, gold);
    team.add(harness);
    root.add(team);
    const santaMixer = playFirstAnimation(santa, realSanta, 'santa');
    if (santaMixer) realMixers.push(santaMixer);
    root.userData.realMixers = realMixers;
    root.userData.realModels = { sleigh: realSleigh, santa: realSanta, team };
    root.userData.updateGait = (state, time) => {
      const speed = Math.min(1, Math.abs(state?.speed || 0) / 8);
      const airborne = !!state?.airborne;
      for (const [index, ref] of deerRefs.entries()) {
        const deer = ref.deer;
        const phase = time * (airborne ? 1.8 : 5.8) + index * 1.55;
        const stride = airborne ? .45 : .8 + speed * .2;
        deer.position.y = ref.baseY + Math.sin(phase) * .018 * stride;
        deer.rotation.z = Math.sin(phase + Math.PI / 2) * .014 * stride;
        deer.rotation.x = Math.sin(phase) * .012 * stride;
      }
    };
    root.userData.realModelMode = true;
    return true;
  };
  root.userData.installSanta = (avatar) => {
    if (!avatar?.root) return false;
    // The imported Santa is the visible driver. Keep the player's controller
    // avatar attached for input/animation state, but do not render the default
    // blue-shirt avatar on top of the premium Santa model.
    if (root.userData.realModelMode) {
      const worldParent = root.parent?.parent || root.parent;
      if (worldParent && avatar.root.parent !== worldParent) {
        avatar.root.parent?.remove(avatar.root);
        worldParent.add(avatar.root);
      }
      avatar.setBuild(.96);
      avatar.setActivity('sit');
      avatar.root.visible = true;
      root.userData.santaAvatar = avatar;
      return true;
    }
    santaGroup.visible = false;
    avatar.setBuild(1.08);
    avatar.setClothes(0x8d1722, 0x3b2020);
    avatar.setActivity('sit');
    avatar.update(.1, 0);
    // The seat is above the sleigh floor. Keep Santa's feet on it so the
    // human model is visible from the rear and side camera angles.
    avatar.root.position.set(0, 1.28, -.42);
    avatar.root.rotation.y = Math.PI;
    avatar.root.name = 'Real Santa human model';
    root.add(avatar.root);
    const head = avatar.socket('Head');
    const beard = new THREE.Mesh(new THREE.SphereGeometry(.19, 20, 14), white);
    beard.scale.set(.86, 1.28, .66); beard.position.copy(head).add(new THREE.Vector3(0, -.13, -.09)); beard.name = 'Santa beard'; avatar.root.add(beard);
    const hat = new THREE.Group(); hat.name = 'Santa hat';
    addMesh(hat, new THREE.ConeGeometry(.24, .42, 20), red, 0, .2, 0);
    addMesh(hat, new THREE.TorusGeometry(.2, .045, 8, 20), white, 0, .02, 0);
    addMesh(hat, new THREE.SphereGeometry(.07, 12, 8), white, .08, .43, -.02);
    hat.position.copy(head).add(new THREE.Vector3(0, .26, 0)); avatar.root.add(hat);
    root.userData.santaAvatar = avatar;
    return true;
  };
  root.userData.rider = { type: 'sleigh', steer: 0 };
  return root;
}

function createParty(scene, frame, pointOverride) {
  const group = new THREE.Group();
  group.name = 'GIFT City Christmas party';
  const point = pointOverride || frame.toWorld(4, 54);
  group.position.set(point.x, point.y || 0, point.z);
  scene.add(group);
  const platform = material(0x243844, { roughness: .42, metalness: .25 });
  const dark = material(0x18242a, { roughness: .62, metalness: .22 });
  const snow = material(0xe9f0ed, { roughness: .95 });
  const pine = material(0x1a4d3b, { roughness: .9 });
  const red = material(0xa5262c, { roughness: .45 });
  const gold = material(0xe1b95c, { metalness: .72, roughness: .25 });
  const partyGlows = [];
  addMesh(group, new THREE.CylinderGeometry(13, 13, .22, 48), platform, 0, .11, 0);
  addMesh(group, new THREE.CylinderGeometry(12.7, 12.7, .025, 48), snow, 0, .235, 0);
  addMesh(group, new THREE.CylinderGeometry(.65, .9, 9, 18), material(0x653c26), -7, 4.7, -1);
  for (const [r, y] of [[6.4, 4.2], [5.2, 6.9], [3.9, 9.3], [2.5, 11.25]]) addMesh(group, new THREE.ConeGeometry(r, 4.7, 32), pine, -7, y, -1);
  addMesh(group, new THREE.SphereGeometry(.45, 16, 10), gold, -7, 13.55, -1);
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * Math.PI * 2, r = 1.6 + (i % 3) * 1.35, y = 4 + (i % 4) * 2.2;
    addMesh(group, new THREE.SphereGeometry(.13, 10, 8), material(i % 2 ? 0xd6473f : 0xf2ce69, { emissive: i % 2 ? 0x4b0707 : 0x543300, emissiveIntensity: .3 }), -7 + Math.cos(a) * r, y, -1 + Math.sin(a) * r);
  }
  // Warm party cabin, bar counter and a restrained premium sign.
  addMesh(group, new THREE.BoxGeometry(8, 3.4, 4.4), material(0x5c2730, { roughness: .55 }), 5, 1.7, 1);
  addMesh(group, new THREE.BoxGeometry(8.4, .22, 4.8), gold, 5, 3.48, 1);
  addMesh(group, new THREE.BoxGeometry(8.2, 1.05, .45), red, 5, .8, -1.35);
  addMesh(group, new THREE.BoxGeometry(7.4, .11, .08), gold, 5, 1.85, -1.58);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.35), new THREE.MeshBasicMaterial({ map: T.textTexture(['GIFT CITY', 'CHRISTMAS NIGHT'], { bg: '#14232d', fg: '#e9c773', w: 1024, h: 220, font: '700 64px sans-serif' }) }));
  sign.position.set(5, 4.35, -1.25); sign.rotation.x = 0; group.add(sign);
  for (const x of [-3.5, 0, 3.5]) {
    addMesh(group, new THREE.CylinderGeometry(.08, .08, 5.2, 8), gold, x, 2.6, 5.2);
    addMesh(group, new THREE.SphereGeometry(.16, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffd56a, emissive: 0xff8c20, emissiveIntensity: 1.4 }), x, 5.25, 5.2);
  }
  // A small hospitality area makes the venue feel like a place people stay in,
  // not a prop dropped on the road.
  for (const [x, z] of [[-3.8, -3.6], [0, -4.7], [3.8, -3.6]]) {
    addMesh(group, new THREE.CylinderGeometry(.72, .8, .12, 24), gold, x, .82, z);
    for (const side of [-1, 1]) beam(group, [x + side * .42, .78, z], [x + side * .28, .28, z], .045, dark);
    addMesh(group, new THREE.SphereGeometry(.13, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffc866, emissive: 0xff8a19, emissiveIntensity: 1.5 }), x, 1.15, z);
  }
  for (const [x, z, color] of [[-8, 1, 0xffb44d], [5, 6, 0xffe1a1], [9, -2, 0xd84b5b]]) {
    const glow = new THREE.PointLight(color, 16, 24, 2); glow.position.set(x, 3.8, z); group.add(glow); partyGlows.push(glow);
  }
  const dancers = [];
  const skinTones = [0x8c583d, 0x6d432f, 0xb97952, 0x9a684d];
  const outfits = [0x304f68, 0xb43b38, 0x7c5a32, 0x5c3e72, 0x2f6b5b];
  const makeDancer = (x, z, index) => {
    const dancer = new THREE.Group();
    const shirt = material(outfits[index % outfits.length], { roughness: .8 });
    const skin = material(skinTones[index % skinTones.length], { roughness: .8 });
    addMesh(dancer, new THREE.CylinderGeometry(.16, .2, .7, 12), shirt, 0, .72, 0);
    addMesh(dancer, new THREE.SphereGeometry(.18, 14, 10), skin, 0, 1.25, 0);
    addMesh(dancer, new THREE.SphereGeometry(.2, 14, 8, 0, Math.PI * 2, 0, Math.PI * .48), material(0x241914, { roughness: .9 }), 0, 1.38, 0);
    for (const side of [-1, 1]) {
      beam(dancer, [side * .12, .86, 0], [side * .22, .38, .08], .045, shirt);
      beam(dancer, [side * .13, 1.03, 0], [side * .28, .75, .14], .04, skin);
      addMesh(dancer, new THREE.BoxGeometry(.12, .06, .24), material(0x17191b, { roughness: .9 }), side * .13, .08, .08);
    }
    dancer.position.set(x, .26, z);dancer.userData.phase=index * .7;dancer.userData.arm=dancer.children.slice(-4);
    group.add(dancer);dancers.push(dancer);
  };
  [[-4, 4], [-1.5, 5.2], [1.8, 5], [4.2, 3.8], [-3.4, 8], [3.2, 8], [0, 9]].forEach(([x, z], i) => makeDancer(x, z, i));
  const snowGeo = new THREE.BufferGeometry(), snowPos = [];
  for (let i = 0; i < 220; i++) snowPos.push((Math.random() - .5) * 38, Math.random() * 18 + 1, (Math.random() - .5) * 32);
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(snowPos, 3));
  const snowPoints = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xf7fbff, size: .09, transparent: true, opacity: .78 }));
  group.add(snowPoints);
  const sleigh = createSleigh(); sleigh.position.set(0, 0, -5.5); sleigh.visible = false; group.add(sleigh);
  return { group, point, sleigh, snowPoints, dancers, partyGlows };
}

export function buildChristmasParty(scene, { frame, point, navigation, renderer, maxFlightHeight = 28, enabled = true } = {}) {
  if (!enabled) return { enabled: false, point: null, update() {} };
  const partyPoint = point ? { ...point, y: point.y ?? navigation?.surface(point.x, point.z, 0, .38, Infinity) ?? .18 } : point;
  const party = createParty(scene, frame, partyPoint);
  loadRealChristmasModels(party.sleigh, renderer);
  let phase = 'idle', phaseTime = 0, flight = null;
  let landing = null;
  const safeLanding = (target) => {
    if (!navigation) return { x: target.x, y: target.y || .4, z: target.z, heading: target.heading ?? Math.PI };
    // Try the player's actual open-space position first. The old list only
    // tried 12m offsets, which made a summon fail just outside LDRP when the
    // player was standing on a valid road but every offset crossed a curb,
    // wall or narrow footway.
    const heading = target.heading ?? Math.PI;
    const offsets = [[0, 0], [0, -4], [-4, -3], [4, -3], [-7, 0], [7, 0], [0, 6], [0, -10], [-10, -7], [10, -7], [-12, 0], [12, 0], [0, 12]];
    for (const [side, back] of offsets) {
      const x = target.x + Math.cos(heading) * side + Math.sin(heading) * back;
      const z = target.z - Math.sin(heading) * side + Math.cos(heading) * back;
      // The sleigh is wider than a pedestrian capsule. A landing point must
      // have a full clear footprint so its runners and reindeer never clip a
      // building, metro support, hedge or narrow sidewalk.
      const clearance = 1.35;
      const h = navigation.surface(x, z, target.y || 0, clearance, Infinity, 'sleigh');
      if (h !== undefined && !navigation.obstacleAt?.(x, z, clearance)) return { x, y: h + .35, z, heading };
    }
    return null;
  };
  const spawn = () => landing || { x: party.point.x, y: .4, z: party.point.z - 5.5, heading: Math.PI };
  const flightCeiling = Math.min(64, Math.max(12, maxFlightHeight));
  const rideController = {
    root: party.sleigh,
    spawn,
    // The avatar's sit pose places the hips about .57m above its root. The
    // gold cushion top is at about .56m, so this root offset seats the hips on the
    // cushion instead of leaving the rider visibly hovering above it.
    // Santa sits at (-.58, -.5); place the player on the same bench beside
    // him instead of creating a separate yellow platform.
    // Keep the seated hips and hanging feet above the sleigh floor after the
    // separate yellow platform is removed.
    passengerSeat: { x: .38, y: .78, z: -.5 },
    passengerOffset: { x: .38, y: .21, z: -.5 },
    flightCeiling,
    requestAltitude() {
      if (!flight) flight = { mode: 'ground', y: null, speed: 0, request: null };
      // Each press raises the target by one small, predictable step. The
      // player decides how high to go instead of being sent straight to the
      // ceiling; the E action is used for a controlled landing.
      const base = flight.y ?? spawn().y;
      flight.targetY = Math.min(this.flightCeiling, Math.max(base + 2.5, spawn().y + 2.5));
      flight.request = 'takeoff';
      return flight.targetY;
    },
    land() {
      if (!flight) flight = { mode: 'ground', y: null, speed: 0, request: null };
      if (flight.mode !== 'ground') flight.request = 'landing';
      return flight.mode;
    },
    mode() {
      return flight?.mode || 'ground';
    },
    update(dt, input, state) {
      if (!flight) flight = { mode: 'ground', y: state.y, speed: 0, request: null };
      if (flight.request === 'takeoff' && (flight.mode === 'ground' || flight.mode === 'cruise' || flight.mode === 'takeoff')) {
        flight.mode = 'takeoff'; flight.request = null; flight.y = flight.y ?? state.y;
      } else if (flight.request === 'landing' && flight.mode !== 'ground') {
        flight.mode = 'landing'; flight.request = null;
        try {
          const safe = navigation?.safePoint(state.x, state.z, state.y, .85, Infinity);
          flight.landing = safe ? { x: safe.x, y: safe.y, z: safe.z } : null;
        } catch { flight.landing = null; }
      }
      const steer = clamp(input.steer, -1, 1), throttle = clamp(input.throttle, -1, 1);
      const reverse = flight.speed < -.05 || (Math.abs(flight.speed) < .05 && throttle < 0) ? -1 : 1;
      // Invert the turn sign because the camera follows from behind: D/right
      // must move the sleigh toward the user's right, not mirror left.
      let yaw = state.yaw - steer * reverse * dt * (flight.mode === 'ground' ? .72 : .95);
      let targetSpeed = Math.abs(throttle) < .08 ? 0 : throttle * (flight.mode === 'ground' ? 8.5 : 14);
      if (flight.mode === 'landing' && flight.landing) {
        const dx = flight.landing.x - state.x, dz = flight.landing.z - state.z, distance = Math.hypot(dx, dz);
        if (distance > .35) {
          yaw = Math.atan2(dx, dz);
          targetSpeed = Math.max(Math.abs(targetSpeed), Math.min(5, distance * 2.2));
        }
      }
      flight.speed += (targetSpeed - flight.speed) * Math.min(1, dt * (flight.mode === 'ground' ? 5.5 : 2.2));
      const x = state.x + Math.sin(yaw) * flight.speed * dt;
      const z = state.z + Math.cos(yaw) * flight.speed * dt;
      const ground = navigation?.surface(x, z, state.y, .85, Infinity);
      const clearAir = navigation ? (navigation.flyable?.(x, z, .85, state.y) ?? (navigation.surface(x, z, 0, .85, Infinity, 'sleigh') !== undefined && !navigation.obstacleAt?.(x, z, .85))) : true;
      const moving = flight.mode !== 'ground';
      const canMove = moving ? clearAir : ground !== undefined;
      if (!canMove && Math.abs(flight.speed) > .1) flight.speed *= .18;
      const nextX = canMove ? x : state.x, nextZ = canMove ? z : state.z;
      const nextGround = navigation?.surface(nextX, nextZ, state.y, .85, Infinity) ?? state.y;
      if (flight.mode === 'ground') {
        flight.y = nextGround;
      } else if (flight.mode === 'takeoff') {
        flight.y = Math.min(flight.targetY ?? this.flightCeiling, flight.y + dt * 5.5);
        if (flight.y >= (flight.targetY ?? this.flightCeiling) - .02) flight.mode = 'cruise';
      } else if (flight.mode === 'landing') {
        if (ground !== undefined) flight.y = Math.max(nextGround, flight.y - dt * 6.5);
        if (ground !== undefined && flight.y <= nextGround + .08) { flight.y = nextGround; flight.mode = 'ground'; }
      }
      party.sleigh.userData.rideState = { speed: flight.speed, airborne: flight.mode !== 'ground' };
      return { x: nextX, y: flight.y, z: nextZ, yaw, pitch: flight.mode === 'takeoff' ? -.12 : (throttle > 0 && moving ? -.035 : 0), actualSpeed: Math.abs(flight.speed) };
    },
    onLeave() { flight = null; landing = null; party.sleigh.userData.rideState = { speed: 0, airborne: false }; if (party.sleigh.parent !== party.group) party.group.add(party.sleigh); party.sleigh.visible = false; party.sleigh.position.set(0, 0, -5.5); phase = 'idle'; phaseTime = 0; },
  };
  return {
    enabled: true,
    point: party.point,
    rideController,
    installSanta(avatar) { return party.sleigh.userData.installSanta?.(avatar) || false; },
    isActive: () => phase !== 'idle',
    isArriving: () => phase === 'arriving',
    summon(target = { x: party.point.x, y: .4, z: party.point.z }, options = {}) {
      if (phase !== 'idle') return false;
      landing = safeLanding(target);
      if (!landing) return false;
      phase = 'arriving'; phaseTime = 0; party.sleigh.visible = true;
      if (party.sleigh.parent !== scene) { party.sleigh.parent?.remove(party.sleigh); scene.add(party.sleigh); }
      party.sleigh.position.set(landing.x - 18, landing.y + 14, landing.z - 18); return true;
    },
    ready() { return phase === 'ready'; },
    landingPoint() { return landing; },
    markRiding(on) { if (on) phase = 'riding'; else rideController.onLeave(); },
    update(dt, time) {
      party.snowPoints.rotation.y = time * .012;
      if (phase === 'arriving') {
        phaseTime += dt;
        const p = clamp(phaseTime / 3.2, 0, 1), eased = 1 - (1 - p) ** 3, start = { x: landing.x - 18, y: landing.y + 14, z: landing.z - 18 };
        party.sleigh.position.set(start.x + (landing.x - start.x) * eased, start.y + (landing.y - start.y) * eased, start.z + (landing.z - start.z) * eased);
        party.sleigh.rotation.y = landing.heading + Math.sin(p * Math.PI) * .1;
        if (p >= 1) { phase = 'ready'; phaseTime = 0; }
      }
      party.sleigh.userData.santaAvatar?.update(Math.min(.05, dt), 0);
      for (const mixer of party.sleigh.userData.realMixers || []) mixer.update(dt);
      party.sleigh.userData.updateGait?.(party.sleigh.userData.rideState, time);
      for (const dancer of party.dancers) { const wave = Math.sin(time * 3 + dancer.userData.phase); dancer.position.y = .26 + Math.max(0, wave) * .06; dancer.rotation.y = wave * .08; }
      for (const [i, glow] of (party.partyGlows || []).entries()) glow.intensity = 14 + Math.sin(time * 2.2 + i) * 3;
      for (const lamp of party.sleigh.userData.lights || []) lamp.material.emissiveIntensity = 1.15 + Math.sin(time * 4) * .25;
    },
  };
}

export function createChristmasExperience({ world, player, app, notify = () => {} }) {
  if (!world?.enabled) return { action: () => null, update() {} };
  return {
    action() {
      if (!app.session || player.specialRide) {
        if (player.specialRide) {
          const airborne = world.rideController.mode() !== 'ground';
          return { label: airborne ? '🛬 Land sleigh (E)' : '🚶 Sleigh se utro (E)', fn: () => {
            if (airborne) { world.rideController.land(); notify('Sleigh controlled landing kar rahi hai. Ground par aane ke baad E dabao.'); }
            else { player.setVehicle('walk'); world.markRiding(false); notify('Safe landing. Santa ki sleigh party point par wapas aa gayi.'); }
          } };
        }
        return null;
      }
      const p = player.position, landing = world.rideController.landingPoint?.(), ride = world.rideController.root, distance = landing ? Math.hypot(p.x - landing.x, p.z - landing.z) : Infinity;
      if (world.isArriving()) return distance < 12 ? { label: '🎅 Santa aa raha hai…', fn: () => {} } : null;
      if (world.ready()) {
        // The landing target is offset to find a safe surface. Check the
        // sleigh's settled position too, otherwise the HUD can stay stale
        // when a safe landing point was selected around an obstacle.
        const settledDistance = ride?.visible ? Math.hypot(p.x - ride.position.x, p.z - ride.position.z) : distance;
        if (settledDistance > 16 && distance > 16) return null;
        return { label: '🛷 Sleigh me baitho (E)', fn: () => { const r = player.mountSpecialVehicle(world.rideController); if (r.error) notify(r.error); else { world.markRiding(true); notify('Sleigh ground par ready hai. W/A/S/D se chalao, ↑ Fly / land button se upar jao.'); } } };
      }
      return { label: '🎅 Santa ko bulao (E)', fn: () => { if (world.summon({ x: p.x, y: p.y, z: p.z, heading: player.heading })) notify('Santa tumhare paas safe landing point par aa raha hai.'); else notify('Yahan Santa ki sleigh land nahi kar sakti — open jagah par aao.'); } };
    },
    update(dt, time) { world.update(dt, time); },
  };
}
