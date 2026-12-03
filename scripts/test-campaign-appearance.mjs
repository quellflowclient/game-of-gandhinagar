import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createCampaignAvatar} from '../src/world/campaign-avatar.js';
import {campaignAppearance,campaignHumanAppearance} from '../src/systems/campaign-appearance.js';
import {validateCharacter,publicCharacter} from '../src/systems/ai-characters.js';
import {createCampaignPeople} from '../src/world/campaign-people.js';

const fixture={id:'example',name:'Example guide',company:'Example Company',role:'AI representative',summary:'Approved company content',facts:['We build websites.'],plan:'basic',place:'ldrp',type:'company',look:'business',skin:0xa86b47,enabled:true,revision:1};
for(const gender of ['male','female']){
  const heights=[];
  for(const plan of ['basic','reach','prime']){
    let requestedLook,requestedSkin,waves=0,updates=0,disposed=0;
    const c=validateCharacter({...fixture,plan,gender,look:gender==='male'?'suit':'jacket'});
    const nativeHeight=gender==='female'?1.66:1.76;
    const avatarFactory=(look,skin)=>{
      requestedLook=look;requestedSkin=skin;const root=new THREE.Group();
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(.5,nativeHeight,.3));mesh.position.y=nativeHeight/2;root.add(mesh);
      return {root,gender,wave(){waves++;},update(){updates++;},setFall(){},dispose(){disposed++;}};
    };
    const avatar=createCampaignAvatar(c,{avatarFactory});heights.push(avatar.heightCm);
    assert.equal(requestedLook,c.look);assert.equal(requestedSkin,c.skin);
    const bounds=new THREE.Box3().setFromObject(avatar.root);
    assert(Math.abs(bounds.max.y-avatar.heightCm/100)<.00001);
    assert(Math.abs(bounds.min.y)<.00001,'Uniform human scaling keeps feet on the ground');
    assert.equal(avatar.root.scale.x,avatar.root.scale.y,'Keep natural human proportions');
    assert.equal(avatar.root.scale.y,avatar.root.scale.z);
    assert.equal(avatar.root.children.length,1,'Do not add robot parts, halos or crests');
    assert(avatar.labelHeight>bounds.max.y+.3);
    avatar.root.position.set(4,2,8);avatar.wave();avatar.update(.1,1.4);avatar.setFall();
    assert.deepEqual(avatar.root.position.toArray(),[4,2,8]);assert.equal(waves,1);assert.equal(updates,1);
    avatar.dispose();assert.equal(disposed,1,'Preserve the human avatar resource lifecycle');
  }
  assert(heights[0]<heights[1]&&heights[1]<heights[2]);
}
const female=validateCharacter({...fixture,look:'fcasual'});assert.equal(female.gender,'female','Infer gender for existing Sheet rows');
assert.equal(publicCharacter({...fixture,look:'fcasual'}).gender,'female');
const custom=validateCharacter({...fixture,gender:'female',look:'dress',heightCm:'178'});
assert.equal(custom.heightCm,178);assert.equal(publicCharacter(custom).heightCm,178);assert.equal(campaignHumanAppearance(custom).heightCm,178);
assert.equal(campaignHumanAppearance({...custom,plan:'prime'}).heightCm,178,'Preserve admin custom height on a plan change');
assert.equal(validateCharacter({...fixture,heightCm:''}).heightCm,null);
for(const heightCm of [149,211,180.5,'invalid'])assert.throws(()=>validateCharacter({...fixture,heightCm}));
assert.throws(()=>validateCharacter({...fixture,gender:'female'}));assert.throws(()=>validateCharacter({...fixture,gender:'other'}));
assert.equal(campaignAppearance('premium'),campaignAppearance('prime'));

const active=new Map();let removals=0;
const manager=createCampaignPeople({active,spawns:{ldrp:{x:0,z:0}},navigation:{safePoint:(x,z)=>({x,y:0,z})},lowEnd:true,
  addPerson(data,x,z,home){const p={data,x,z,home};active.set(data.id,p);return p;},removePerson(id){removals++;active.delete(id);}});
manager.setCharacters([fixture]);manager.manage({x:0,z:0},'ldrp');
const old=active.get('campaign-example');old.chatting=true;
manager.setCharacters([{...fixture,gender:'female',look:'jacket',heightCm:178}]);manager.manage({x:0,z:0},'ldrp');
const changed=active.get('campaign-example');assert.notEqual(changed,old);assert.equal(changed.data.gender,'female');assert.equal(changed.data.heightCm,178);assert.equal(removals,1);
console.log('Human campaign appearance passed: admin gender/outfit/skin/height, legacy gender inference, natural proportions, plan default heights, custom-height persistence, human animation delegation and live appearance updates.');
