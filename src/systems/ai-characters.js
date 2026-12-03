import { placedPlaces } from '../data/places.js';
import { ALL_LOOKS, SKIN_TONES } from '../data/content.js';
import {campaignGender} from './campaign-appearance.js';

export const CHARACTER_PLANS = [
  { id: 'basic', name: 'Basic', description: 'One selected location · nearby visitors' },
  { id: 'reach', name: 'Reach', description: 'Every live location · follows nearby visitors' },
  { id: 'prime', name: 'Premium', description: 'Every live location at the same time · always included · arrival-point priority' },
];
export const CAMPAIGN_TYPES = [
  { id: 'company', name: 'Company advertisement' }, { id: 'hiring', name: 'HR / hiring' },
  { id: 'cofounder', name: 'Find a cofounder' }, { id: 'business', name: 'Business promotion' },
];
export const DEFAULT_QUESTIONS = {
  company: 'Which product or service would you like to know about?',
  hiring: 'Which role and experience level are you interested in?',
  cofounder: 'What skills and experience would you bring as a cofounder?',
  business: 'What does your business need help with?',
};
const clean = (v, max) => {
  if (typeof v !== 'string') return '';
  if (v.trim().length > max) throw Error(`Enter at most ${max} characters per field or line.`);
  return v.trim();
};
export function validateCharacter(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Enter character details.');
  const c = {
    id: clean(input.id, 80), name: clean(input.name, 60), company: clean(input.company, 100),
    type: clean(input.type, 20), plan: input.plan==='premium'?'prime':clean(input.plan, 20), place: clean(input.place, 30),
    role: clean(input.role, 100), summary: clean(input.summary, 240),
    facts: (Array.isArray(input.facts) ? input.facts : []).map(v => clean(v, 500)).filter(Boolean),
    questions: (Array.isArray(input.questions) ? input.questions : []).map(v => clean(v, 180)).filter(Boolean),
    look: clean(input.look, 30) || 'business', skin: Number(input.skin ?? SKIN_TONES[1]),
    gender:campaignGender(input),heightCm:input.heightCm==null||input.heightCm===''?null:Number(input.heightCm),
    enabled: input.enabled === true, startsAt: clean(input.startsAt, 30), endsAt: clean(input.endsAt, 30),
    leadCapture: input.leadCapture === true,
    leadType: input.leadType==='business'?'business':'internship',
    contactEmail:clean(input.contactEmail,254).toLowerCase(),
    hideRegistrationDetails:input.hideRegistrationDetails===true,
    greetings:Object.fromEntries(['en','hi','gu','hi-Latn','gu-Latn'].map(lang=>[lang,clean(input.greetings?.[lang],800)])),
  };
  if (c.id && !/^[a-zA-Z0-9-]{1,80}$/.test(c.id)) throw Error('Invalid character ID.');
  if (!c.name || !c.company || !c.role || !c.summary) throw Error('Name, company, role and summary are required.');
  if (!CAMPAIGN_TYPES.some(p => p.id === c.type)) throw Error('Choose a campaign type.');
  if(input.leadType&&!['business','internship'].includes(input.leadType))throw Error('Choose a valid enquiry form.');
  if (!CHARACTER_PLANS.some(p => p.id === c.plan)) throw Error('Choose a plan.');
  if (!placedPlaces().some(p => p.id === c.place)) throw Error('Choose a live location.');
  if (!ALL_LOOKS.some(p => p.id === c.look) || !SKIN_TONES.includes(c.skin)) throw Error('Choose a valid appearance.');
  if(input.gender&&!['male','female'].includes(input.gender))throw Error('Choose Male or Female.');
  if(c.gender!==campaignGender({look:c.look}))throw Error('Choose an outfit for the selected character gender.');
  if(c.heightCm!==null&&(!Number.isInteger(c.heightCm)||c.heightCm<150||c.heightCm>210))throw Error('Enter a height from 150 to 210 cm, or leave it blank for the plan default.');
  if (!c.facts.length || c.facts.length > 20) throw Error('Enter 1–20 approved facts, one per line.');
  if(c.contactEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.contactEmail))throw Error('Enter a valid business contact email.');
  if(c.leadCapture&&c.leadType==='business'&&!c.contactEmail)throw Error('Enter a business contact email for business enquiries.');
  if (!c.questions.length) c.questions = [DEFAULT_QUESTIONS[c.type]];
  if (c.questions.length > 5) throw Error('Enter up to 5 relevant follow-up questions.');
  for (const k of ['startsAt', 'endsAt']) if (c[k] && !Number.isFinite(Date.parse(c[k]))) throw Error('Invalid campaign date.');
  if (c.startsAt && c.endsAt && Date.parse(c.endsAt) <= Date.parse(c.startsAt)) throw Error('End must be after start.');
  return c;
}
export function characterIsLive(c, now = Date.now()) {
  return c.enabled === true && (!c.startsAt || Date.parse(c.startsAt) <= now) && (!c.endsAt || now < Date.parse(c.endsAt));
}
export function characterAtPlace(c, place) { return c.plan !== 'basic' || c.place === place; }
// Keep the original stored "prime" ID compatible with the Premium admin label.
export function isPremiumCharacter(c) { return c.plan === 'prime' || c.plan === 'premium'; }
export function publicCharacter(c) {
  const { id, name, company, type, plan, place, role, summary, look, skin, enabled, startsAt, endsAt, revision, leadCapture,leadType,contactEmail,greetings } = c;
  return { id, name, company, type, plan, place, role, summary, look, skin,gender:campaignGender(c),heightCm:c.heightCm??null, enabled, startsAt, endsAt, revision, leadCapture:leadCapture===true,leadType:leadType==='business'?'business':'internship',contactEmail:contactEmail||'',greetings:greetings||{} };
}

// No API calls, random greetings, or movement history writes from the frame loop.
export function campaignTarget(person, visitor, seconds) {
  const slot = person.campaignSlot || 0, home = person.home;
  const nearby = Math.hypot(visitor.x - home.x, visitor.z - home.z) < (person.data.plan === 'basic' ? 22 : 65);
  if (!nearby || Math.hypot(visitor.x - home.x, visitor.z - home.z) > home.r) return null;
  const angle = slot * 2.39996 + seconds * 0.08;
  const radius = 5 + slot % 3;
  const target = { x: visitor.x + Math.cos(angle) * radius, z: visitor.z + Math.sin(angle) * radius };
  return Math.hypot(target.x - home.x, target.z - home.z) <= home.r ? target : null;
}
