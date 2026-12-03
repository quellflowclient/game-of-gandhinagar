import {CHARACTERS} from '../data/content.js';
// Humans use the same models and captured animations as real players. Plans
// change default height and label styling; admin owns gender, outfit and skin.
const styles = {
  basic: { id:'basic', planName:'Basic', name:'Company guide', description:'Human representative · subtle teal AI label', shell:'#70c9b0', dark:'#173d40', accent:'#b5ead9', maleHeight:184, femaleHeight:174 },
  reach: { id:'reach', planName:'Reach', name:'Company ambassador', description:'Human representative · subtle blue AI label', shell:'#447fc5', dark:'#172d4a', accent:'#c4e5f6', maleHeight:192, femaleHeight:182 },
  prime: { id:'prime', planName:'Premium', name:'Premium representative', description:'Human representative · subtle gold AI label', shell:'#d8ad55', dark:'#242b38', accent:'#fff0c5', maleHeight:200, femaleHeight:190 },
};
export const campaignAppearance = plan => styles[plan==='premium'?'prime':plan] || styles.basic;
export const campaignGender = c => c.gender==='male'||c.gender==='female'?c.gender:CHARACTERS.female.some(l=>l.id===c.look)?'female':'male';
export const campaignDefaultLook = gender => gender==='female'?'jacket':'business';
export function campaignHumanAppearance(c){
  const style=campaignAppearance(c.plan),gender=campaignGender(c);
  const look=CHARACTERS[gender].find(l=>l.id===c.look)?.id||campaignDefaultLook(gender);
  const custom=Number(c.heightCm);
  const heightCm=Number.isInteger(custom)&&custom>=150&&custom<=210?custom:style[`${gender}Height`];
  return {style,gender,look,heightCm,skin:c.skin};
}
