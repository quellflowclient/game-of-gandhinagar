import * as THREE from 'three';
import {preloadAvatarAssets} from '../world/avatar.js';
import {createCampaignAvatar} from '../world/campaign-avatar.js';

export async function mountHumanPreview(stage,character){
  await preloadAvatarAssets();
  if(!stage.isConnected)return null;
  const scene=new THREE.Scene();scene.background=new THREE.Color(0xe9eef0);
  scene.add(new THREE.HemisphereLight(0xffffff,0x748077,2.2));
  const key=new THREE.DirectionalLight(0xfff4e9,2.3);key.position.set(2,4,4);scene.add(key);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshStandardMaterial({color:0xd6dfdc,roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-.015;scene.add(floor);
  const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.domElement.setAttribute('aria-label','3D human representative');renderer.domElement.setAttribute('role','img');
  stage.replaceChildren(renderer.domElement);
  const camera=new THREE.PerspectiveCamera(35,1,.1,30);camera.position.set(1.5,1.35,3.8);camera.lookAt(0,1.02,0);
  let avatar,stamp='',ended=false,last=performance.now();
  function setCharacter(c){
    const next=JSON.stringify([c.plan,c.gender,c.look,c.skin,c.heightCm]);if(stamp===next)return;stamp=next;
    if(avatar){scene.remove(avatar.root);avatar.dispose();}
    avatar=createCampaignAvatar(c);avatar.root.rotation.y=-.12;scene.add(avatar.root);
    renderer.domElement.setAttribute('aria-label',`${avatar.gender==='female'?'Female':'Male'} human representative, ${avatar.heightCm} cm`);
  }
  function resize(){if(ended)return;const w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight);renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}
  const observer=new ResizeObserver(resize);observer.observe(stage);resize();setCharacter(character);
  function dispose(){if(ended)return;ended=true;observer.disconnect();avatar?.dispose();floor.geometry.dispose();floor.material.dispose();renderer.dispose();}
  function frame(now){
    if(!stage.isConnected){dispose();return;}if(ended)return;
    const dt=Math.min(.1,(now-last)/1000);last=now;avatar?.update(dt,0);renderer.render(scene,camera);requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return {setCharacter,dispose};
}
