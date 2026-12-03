import {createAvatar} from './avatar.js';
import {campaignHumanAppearance} from '../systems/campaign-appearance.js';

export function createCampaignAvatar(character,{avatarFactory=createAvatar}={}){
  const appearance=campaignHumanAppearance(character);
  const avatar=avatarFactory(appearance.look,appearance.skin);
  // Uniform scaling preserves natural human proportions and existing sole
  // contact, walk, wave and fall behavior. Navigation still owns root position.
  avatar.root.scale.setScalar(appearance.heightCm/(appearance.gender==='female'?166:176));
  avatar.root.userData.campaignStyle=`human-${appearance.style.id}`;
  return Object.assign(avatar,{style:appearance.style,heightCm:appearance.heightCm,labelHeight:appearance.heightCm/100+.4});
}
