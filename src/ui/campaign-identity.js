import {h} from './dom.js';
import {campaignAppearance,campaignHumanAppearance} from '../systems/campaign-appearance.js';
import {lookById} from '../data/content.js';
import './campaign-identity.css';

export function campaignBadge(plan,{admin=false}={}){
  const s=campaignAppearance(plan);
  return h('span',{class:`campaign-badge campaign-${s.id}`,style:`--bot-accent:${s.accent};--bot-shell:${s.shell};--bot-dark:${s.dark}`},admin?`AI · ${s.planName}`:'AI representative');
}
export function createCampaignAppearancePreview(){
  let latest,viewer,loading=false;
  const stage=h('div',{class:'human-preview-stage','aria-label':'Human character preview'});
  const badge=h('div'),title=h('h4'),description=h('p'),details=h('p',{class:'human-preview-details'});
  const status=h('p',{class:'human-preview-status',role:'status'},'Preview the same human character models used by players.');
  const button=h('button',{type:'button',class:'btn',onclick:start},'Show 3D preview');
  stage.append(status,button);
  const root=h('div',{class:'campaign-appearance'},stage,h('div',{},badge,title,description,details,h('small',{},'Choose Male or Female, outfit, skin tone and optional height. Blank height uses the selected plan’s default.')));
  async function start(){
    if(loading)return;loading=true;button.disabled=true;status.textContent='Loading human character…';
    try{const {mountHumanPreview}=await import('./campaign-human-preview.js');viewer=await mountHumanPreview(stage,latest);viewer?.setCharacter(latest);}
    catch{stage.replaceChildren(status,button);status.textContent='Preview could not load. You can still save your appearance settings.';button.disabled=false;}
    finally{loading=false;}
  }
  return {root,update(character){
    latest={...character};const a=campaignHumanAppearance(latest),s=a.style;
    root.className=`campaign-appearance campaign-${s.id}`;root.style.cssText=`--bot-accent:${s.accent};--bot-shell:${s.shell};--bot-dark:${s.dark}`;
    badge.replaceChildren(campaignBadge(character.plan,{admin:true}));title.textContent=s.name;description.textContent=s.description;
    details.textContent=`${a.gender==='female'?'Female':'Male'} · ${lookById(a.look).label} · ${a.heightCm} cm${character.heightCm?'':' (plan default)'}`;
    viewer?.setCharacter(latest);
  }};
}
