import { h } from '../ui/dom.js';
import { CHARACTERS,SKIN_TONES } from '../data/content.js';
import {createCampaignAppearancePreview} from '../ui/campaign-identity.js';
import {campaignGender,campaignDefaultLook,campaignHumanAppearance} from '../systems/campaign-appearance.js';
import { placedPlaces } from '../data/places.js';
import { CHARACTER_PLANS, CAMPAIGN_TYPES, validateCharacter, DEFAULT_QUESTIONS } from '../systems/ai-characters.js';
import sheetScript from '../../scripts/ai-sheets.gs?raw';
import './character-editor.css';

const fresh = () => ({ id: '', revision: 0, name: '', company: '', role: '', summary: '', type: 'company', plan: 'basic', place: 'ldrp', look: 'business',gender:'male',heightCm:null, skin: SKIN_TONES[1], facts: [], questions: [], enabled: false, leadCapture:false,leadType:'business',contactEmail:'',hideRegistrationDetails:false,greetings:{}, startsAt: '', endsAt: '' });
const lines = text => text.split('\n').map(s => s.trim()).filter(Boolean);
const dateInput = value => value ? new Date(Date.parse(value) + 19800000).toISOString().slice(0, 16) : '';
export function createCharacterEditor(sb, { mock = false } = {}) {
  let characters = [], current = fresh(), busy = false, ready = mock, dirty = false, testHistory = [];
  const root = h('section', { class: 'content-editor ai-editor' });
  const status = h('p', { class: 'content-status', role: 'status', 'aria-live': 'polite' }, 'Connecting to Google Sheets…');
  const list = h('div', { class: 'ai-character-list' }), fields = {}, form = h('form', { class: 'content-fields', onsubmit: save });
  const previewLog = h('div', { class: 'ai-test-log', role: 'log', 'aria-live': 'polite' });
  const testInput = h('input', { class: 'in', placeholder: 'Ask in Hindi, Gujarati, Hinglish or English…', maxlength: 600, 'aria-label': 'Test character message' });
  const saveButton = h('button', { type: 'submit', class: 'btn primary' }, 'Save character');
  const testButton = h('button', { type: 'submit', class: 'btn' }, 'Test reply');
  const makeInput = (key, label, opts = {}) => {
    const node = h(opts.multiline ? 'textarea' : 'input', { class: 'in', type: opts.type || 'text', rows: opts.rows || 3, maxlength: opts.max || 240,min:opts.minValue,max:opts.maxValue,step:opts.step, required: opts.required, 'aria-label': label });
    fields[key] = node; return h('label', { class: 'content-field' }, h('span', {}, label), node, opts.help ? h('small', {}, opts.help) : null);
  };
  const makeSelect = (key, label, options) => {
    const node = h('select', { class: 'in', 'aria-label': label }, options.map(o => h('option', { value: o.id }, o.name || o.label)));
    fields[key] = node; return h('label', { class: 'content-field' }, h('span', {}, label), node);
  };
  const plans = h('p', { class: 'muted', role: 'status' });
  const appearance=createCampaignAppearancePreview();
  form.append(h('h3', {}, 'Campaign details'),
    h('div', { class: 'grid2' }, makeInput('name', 'Character name', { max: 60, required: true }), makeInput('company', 'Company / business', { max: 100, required: true })),
    h('div', { class: 'grid2' }, makeSelect('type', 'Campaign purpose', CAMPAIGN_TYPES), makeInput('role', 'Character role', { max: 100, required: true })),
    makeInput('summary', 'Public introduction', { multiline: true, max: 240, required: true, help: 'Shown on the character card. Use only approved, public information.' }),
    h('details',{class:'content-group'},h('summary',{},'Visitor greetings · optional'),h('p',{class:'muted small'},'Public welcome messages. Use {company} and {email} placeholders. Leave a language empty for the default greeting. Keep personal ownership information out of public text.'),...Object.entries({en:'English',hi:'Hindi',gu:'Gujarati','hi-Latn':'Hinglish','gu-Latn':'Roman Gujarati'}).map(([lang,label])=>makeInput(`greeting-${lang}`,`${label} greeting`,{multiline:true,max:800}))),
    h('div', { class: 'grid2' }, makeSelect('plan', 'Subscription plan', CHARACTER_PLANS), makeSelect('place', 'Home location', placedPlaces())), plans,
    h('h3',{},'Human character'),
    h('div',{class:'grid2'},makeSelect('gender','Character gender',[{id:'male',name:'Male'},{id:'female',name:'Female'}]),makeSelect('look','Outfit',CHARACTERS.male)),
    h('div',{class:'grid2'},makeSelect('skin','Skin tone',SKIN_TONES.map((v,i)=>({id:v,name:`Tone ${i+1}`}))),makeInput('heightCm','Height in cm · optional',{type:'number',minValue:150,maxValue:210,step:1,help:'150–210 cm. Leave blank to use the plan’s default height.'})),
    appearance.root,
    makeInput('facts', 'Approved facts · one per line', { multiline: true, rows: 8, max: 10020, required: true, help: '1–20 facts, up to 500 characters each. Include actual roles, eligibility, offer terms, business details or founder requirements. Missing information stays unknown.' }),
    makeInput('questions', 'Relevant follow-up questions · one per line', { multiline: true, rows: 3, max: 910, help: 'Up to 5 questions, 180 characters each. Leave blank for a question based on the campaign purpose.' }),
    h('div', { class: 'grid2' }, makeInput('startsAt', 'Starts at · India time (optional)', { type: 'datetime-local' }), makeInput('endsAt', 'Ends at · India time (optional)', { type: 'datetime-local' })),
  );
  fields.enabled = h('input', { type: 'checkbox' });
  fields.leadCapture=h('input',{type:'checkbox'});
  fields.hideRegistrationDetails=h('input',{type:'checkbox'});
  form.append(h('label',{class:'content-check'},fields.leadCapture,'Collect visitor details for team follow-up'),makeSelect('leadType','Enquiry form',[{id:'business',name:'Business / project enquiry'},{id:'internship',name:'General internship interest'}]),makeInput('contactEmail','Published business contact email',{type:'email',max:254}),h('label',{class:'content-check'},fields.hideRegistrationDetails,'Keep personal owners / registration names private'),h('p',{class:'muted small'},'The questionnaire asks for consent and review before saving. In the connected AIChats-YYYY-MM Sheet tab, filter source = business_lead or internship_lead.'),h('label', { class: 'content-check' }, fields.enabled, 'Active · visible to guests and signed-in visitors'), saveButton);
  function fillLooks(look){const gender=fields.gender.value;fields.look.replaceChildren(...CHARACTERS[gender].map(o=>h('option',{value:o.id},o.label)));fields.look.value=CHARACTERS[gender].some(o=>o.id===look)?look:campaignDefaultLook(gender);}
  fields.gender.addEventListener('input',()=>fillLooks(fields.look.value));
  form.addEventListener('input', () => { dirty = true; testHistory=[]; status.textContent = 'Unsaved changes.'; describePlan(); });
  const testForm = h('form', { class: 'content-fields', onsubmit: test }, h('h3', {}, 'Test this character'),
    h('p', { class: 'muted' }, 'Tests use these form details without publishing and are recorded in the Sheet. Gemini replies use the shared quota.'),
    previewLog, testInput, testButton);
  const setup = h('details', { class: 'content-group' }, h('summary', {}, 'Connect Gemini and Google Sheets'),
    h('ol', {}, h('li', {}, 'Create a private Google Sheet. Open Extensions → Apps Script and paste the downloaded script.'),
      h('li', {}, 'Run setupAICharacters once. Copy AI_SHEETS_SECRET from Project Settings → Script properties.'),
      h('li', {}, 'Deploy as Web app: execute as yourself, access Anyone. Keep the Sheet private. Copy the /exec deployment URL.'),
      h('li', {}, 'Set server-only GEMINI_API_KEY, GEMINI_MODEL, AI_SHEETS_URL and AI_SHEETS_SECRET in .env.local and hosting settings. Restart / redeploy.'),
      h('li', {}, 'Match GEMINI_RPM and GEMINI_RPD to your free-tier project limits in Google AI Studio.')),
    h('button', { type: 'button', class: 'btn', onclick: () => { const url = URL.createObjectURL(new Blob([sheetScript], { type: 'text/plain' })); h('a', { href: url, download: 'ai-sheets.gs' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000); } }, 'Download Sheet setup script'));
  root.append(h('div', { class: 'top' }, h('h2', {}, 'AI characters'), h('button', { type: 'button', class: 'btn', onclick: () => select(fresh()) }, '+ New character')),
    h('p', { class: 'muted' }, 'Create an AI representative for an advertisement, hiring campaign, cofounder search or business. Plans control placement; no prices or payments are shown.'),
    status, setup, h('div', { class: 'ai-editor-layout' }, list, h('div', {}, form, testForm)));
  async function api(path, options = {}) {
    const { data } = await sb.auth.getSession();
    const response = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` }, signal: AbortSignal.timeout(60000) });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || result.reply || 'Request failed.');
    return result;
  }
  function read() {
    return validateCharacter({ ...current, ...Object.fromEntries(['name', 'company', 'role', 'summary', 'type', 'plan', 'place','gender','look'].map(k => [k, fields[k].value])),skin:Number(fields.skin.value),heightCm:fields.heightCm.value,
      enabled: fields.enabled.checked, leadCapture:fields.leadCapture.checked,leadType:fields.leadType.value,contactEmail:fields.contactEmail.value,hideRegistrationDetails:fields.hideRegistrationDetails.checked,greetings:Object.fromEntries(['en','hi','gu','hi-Latn','gu-Latn'].map(lang=>[lang,fields[`greeting-${lang}`].value])), facts: lines(fields.facts.value), questions: lines(fields.questions.value),
      startsAt: fields.startsAt.value ? new Date(fields.startsAt.value + ':00+05:30').toISOString() : '',
      endsAt: fields.endsAt.value ? new Date(fields.endsAt.value + ':00+05:30').toISOString() : '' });
  }
  function describePlan() {
    plans.textContent = CHARACTER_PLANS.find(p => p.id === fields.plan.value)?.description || '';
    const human={plan:fields.plan.value,gender:fields.gender.value,look:fields.look.value,skin:Number(fields.skin.value),heightCm:fields.heightCm.value};
    fields.heightCm.placeholder=`Plan default: ${campaignHumanAppearance({...human,heightCm:null}).heightCm} cm`;
    appearance.update(human);
    fields.questions.placeholder = DEFAULT_QUESTIONS[fields.type.value];
    fields.place.disabled = busy || fields.plan.value !== 'basic';
  }
  function drawList() {
    list.replaceChildren(h('h3', {}, `Characters (${characters.length})`), ...characters.map(c => h('button', {
      type: 'button', class: `ai-character-item${current.id === c.id ? ' selected' : ''}`, onclick: () => select(c),
    }, h('b', {}, c.name), h('span', {}, c.company), h('small', {}, `${c.enabled ? 'Active' : 'Paused'} · ${CHARACTER_PLANS.find(p => p.id === c.plan)?.name}`))),
    ...(!characters.length ? [h('p', { class: 'muted' }, 'Add your first character.')] : []));
  }
  function select(c, force = false) {
    if (busy || (!force && dirty && !confirm('Discard unsaved character changes?'))) return;
    current = structuredClone(c); dirty = false; testHistory=[];
    for (const k of ['name', 'company', 'role', 'summary', 'type', 'plan', 'place']) fields[k].value = k==='plan'&&current[k]==='premium'?'prime':current[k];
    fields.gender.value=campaignGender(current);fillLooks(current.look);fields.skin.value=current.skin;fields.heightCm.value=current.heightCm??'';
    fields.facts.value = current.facts.join('\n'); fields.questions.value = current.questions.join('\n');
    fields.questions.placeholder = DEFAULT_QUESTIONS[current.type]; fields.enabled.checked = current.enabled;
    fields.leadCapture.checked=current.leadCapture===true;
    fields.leadType.value=current.leadType||'internship';fields.contactEmail.value=current.contactEmail||'';fields.hideRegistrationDetails.checked=current.hideRegistrationDetails===true;
    for(const lang of ['en','hi','gu','hi-Latn','gu-Latn'])fields[`greeting-${lang}`].value=current.greetings?.[lang]||'';
    fields.startsAt.value = dateInput(current.startsAt); fields.endsAt.value = dateInput(current.endsAt);
    previewLog.replaceChildren(); describePlan(); drawList();
  }
  function setBusy(value) {
    busy = value;
    form.querySelectorAll('input,textarea,select,button').forEach(n => { n.disabled = value; });
    saveButton.disabled = value || !ready; testButton.disabled = value || !ready || mock;
    testInput.disabled = value; describePlan();
  }
  async function save(e) {
    e.preventDefault(); if (busy || !ready) return;
    try {
      const character = read(); setBusy(true); status.textContent = 'Saving to Google Sheets…';
      const result = mock ? { character: { ...character, id: character.id || 'mock-character', revision: (current.revision || 0) + 1 } } : await api('/api/characters', { method: 'POST', body: JSON.stringify({ character, expectedRevision: current.revision || 0 }) });
      characters = [...characters.filter(c => c.id !== result.character.id), result.character];
      setBusy(false); select(result.character, true);
      status.textContent = mock ? 'Local layout preview only. Nothing saved to Google Sheets.' : 'Saved to Google Sheets. Placement refreshes in the game within a minute.';
    } catch (err) { status.textContent = err.message; } finally { setBusy(false); }
  }
  async function test(e) {
    e.preventDefault(); if (busy || !testInput.value.trim() || mock) return;
    try {
      const previewCharacter = read(), message = testInput.value.trim(); setBusy(true);
      previewLog.append(h('p', { class: 'ai-test-user' }, message)); testInput.value = '';
      const r = await api('/api/ai', { method: 'POST', body: JSON.stringify({ kind: 'campaign', previewCharacter, message, history: testHistory.slice(-6), language: navigator.language }) });
      testHistory.push({role:'user',content:message},{role:'assistant',content:r.reply});if(testHistory.length>6)testHistory.splice(0,testHistory.length-6);
      previewLog.append(h('p', {}, r.reply));
      if (r.recorded === false) status.textContent = 'Reply received, but Sheet logging failed. Check the Sheet connection.';
    } catch (err) { previewLog.append(h('p', { class: 'err' }, err.message)); } finally { setBusy(false); }
  }
  async function load() {
    try {
      if (mock) { status.textContent = 'Local layout preview. No live Sheet or Gemini requests.'; return; }
      const result = await api('/api/characters?admin=1'); characters = result.characters; ready = result.configured;
      status.textContent = `Google Sheets connected · ${result.geminiConfigured ? result.model : 'Gemini key missing'} · budget ${result.limits.rpm}/minute, ${result.limits.rpd}/day.`;
      drawList();
    } catch (err) { status.textContent = err.message; } finally { setBusy(false); }
  }
  select(current, true); setBusy(false); load();
  return root;
}
