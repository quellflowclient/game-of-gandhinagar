import {h} from './dom.js';
import {LEAD_CONSENT_VERSION,BUSINESS_CONSENT_VERSION,leadCopy,validateLeadField,leadFieldsFor,leadTypeOf,optionalLeadField} from '../systems/internship-leads.js';
import {businessLeadCopy} from '../systems/business-leads.js';
import './internship-intake.css';

// Contact, education and project answers stay in this questionnaire and are sent only
// to /api/leads after review. They never enter the Gemini conversation history.
export function createInternshipIntake({character,input,add,restoreComposer,getLanguage,canStart=()=>true,fetcher=fetch}){
  const root=h('div',{class:'internship-intake'}),controls=h('div',{class:'row wrap'});
  const leadType=leadTypeOf(character),fields=leadFieldsFor(leadType);
  let active=false,saving=false,step=-1,language='en',values={},submissionId='',consented=false;
  const format=text=>text.replaceAll('{company}',character.company);
  const copyFor=lang=>leadType==='business'?businessLeadCopy(lang,character.contactEmail):leadCopy(lang);
  const copy=()=>copyFor(language);
  const button=(text,fn,extra={})=>h('button',{type:'button',class:'btn',onclick:fn,...extra},text);
  function drawStart(){root.replaceChildren(button(copyFor(getLanguage()).button,start));}
  function cancel(silent=false){if(saving)return;active=false;consented=false;values={};step=-1;input.disabled=false;input.value='';restoreComposer();drawStart();if(!silent)input.focus();}
  function start(){
    if(!canStart()||saving||active)return;
    active=true;language=getLanguage();values={};submissionId=crypto.randomUUID();step=-1;input.disabled=true;
    add('assistant',format(copy().intro));
    root.replaceChildren(h('p',{class:'muted small'},format(copy().consent)),controls);
    controls.replaceChildren(button(copy().agree,()=>{consented=true;root.replaceChildren(controls);step=0;ask();},{class:'btn primary'}),button(copy().cancel,()=>cancel()));
  }
  function ask(){
    const field=fields[step];input.disabled=false;input.type=field==='email'?'email':field==='phone'?'tel':'text';
    input.maxLength=field==='notes'?700:field==='requirements'?800:field==='email'?254:160;
    input.placeholder=copy().questions[step];input.value=values[field]||'';
    add('assistant',copy().questions[step]);
    controls.replaceChildren(...(step>0?[button(copy().back,()=>{step--;ask();})]:[]),...(optionalLeadField(field,leadType)?[button(copy().skip,()=>answer(''))]:[]),button(copy().cancel,()=>cancel()));
    input.focus();
  }
  function review(){
    input.disabled=true;input.value='';
    const summary=fields.map((k,i)=>`${copy().labels[i]}: ${values[k]||'—'}`).join('\n');
    add('assistant',`${format(copy().review)}\n\n${summary}`);
    controls.replaceChildren(button(copy().submit,submit,{class:'btn primary'}),button(copy().back,()=>{step=0;ask();}),button(copy().cancel,()=>cancel()));
  }
  function answer(text){
    if(!active||!consented||saving||step<0||step>=fields.length)return;
    const field=fields[step];
    try{values[field]=validateLeadField(field,text,leadType);}catch{add('assistant',copy().invalid);input.focus();return;}
    if(text)add('user',text);
    step++;
    if(step<fields.length)ask();else review();
  }
  async function submit(){
    if(saving||!consented)return;
    saving=true;controls.querySelectorAll('button').forEach(b=>{b.disabled=true;});
    const status=h('p',{class:'muted small',role:'status'},copy().busy);root.append(status);
    try{
      const response=await fetcher('/api/leads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...values,leadType,characterId:character.campaignId||character.id,submissionId,consent:true,consentVersion:leadType==='business'?BUSINESS_CONSENT_VERSION:LEAD_CONSENT_VERSION,language}),signal:AbortSignal.timeout(30000)});
      const result=await response.json();
      if(!response.ok||result.saved!==true)throw Error('Not saved');
      add('assistant',format(copy().saved)+result.reference);
      saving=false;cancel(true);
    }catch{status.textContent=copy().error;saving=false;controls.querySelectorAll('button').forEach(b=>{b.disabled=false;});}
  }
  drawStart();
  return {root,start,answer,cancel,get active(){return active;},refresh(){if(!active)drawStart();}};
}
