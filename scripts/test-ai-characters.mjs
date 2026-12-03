import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createAIHandler } from '../api/ai.js';
import { createCharactersHandler } from '../api/characters.js';
import { createAuth } from '../server/ai-auth.js';
import { createSheetStore } from '../server/ai-sheets.js';
import { groundedReply, languageOf, factsFor } from '../server/ai-policy.js';
import { validateCharacter, characterAtPlace, characterIsLive, campaignTarget, isPremiumCharacter } from '../src/systems/ai-characters.js';
import { placedPlaces } from '../src/data/places.js';
import { createCampaignPeople } from '../src/world/campaign-people.js';
const c = validateCharacter({ id: 'test-company', name: 'Nisha', company: 'Example Co', role: 'Hiring representative', summary: 'Engineering hiring at Example Co.', type: 'hiring', plan: 'basic', place: 'ldrp', enabled: true, facts: ['We are hiring 2 frontend engineers.', 'React experience is required.'], questions: ['Which role interests you?'], look: 'business' });
const good = { status: 'answer', answers: [{ factId: 'f1', quote: c.facts[0], text: c.facts[0] }], questionId: 0, question: c.questions[0] };
assert.equal(groundedReply(good, c, 'en'), 'We are hiring 2 frontend engineers. Which role interests you?');
assert.equal(groundedReply({ ...good, answers: [{ ...good.answers[0], text: 'We guarantee a job offer.' }] }, c, 'en'), 'We are hiring 2 frontend engineers. Which role interests you?');
assert.match(groundedReply({ ...good, answers: [{ ...good.answers[0], text: 'हम २ फ्रंटएंड इंजीनियर भर्ती कर रहे हैं।' }], question: 'आपको कौन सी भूमिका पसंद है?' }, c, 'hi'), /हम २/);
for (const answer of [
  { ...good.answers[0], factId: 'fake' }, { ...good.answers[0], quote: 'Hiring 20 engineers' },
  { ...good.answers[0], text: 'We pay 50000 per month.' }, { ...good.answers[0], text: 'Email hr@madeup.example' },
  { ...good.answers[0], text: '<script>alert(1)</script>' },
]) assert.equal(groundedReply({ ...good, answers: [answer] }, c, 'en'), null);
assert.equal(groundedReply({ ...good, questionId: 100 }, c, 'en'), null);
assert.equal(groundedReply({ ...good, question: 'Call 9876543210 now?' }, c, 'en'), null);
assert.match(groundedReply({ status: 'off_topic' }, c, 'hi-Latn'), /sirf is campaign/);
assert.match(groundedReply({ status: 'unknown' }, c, 'gu'), /માહિતી/);
assert.equal(factsFor(c).length, 4);
for (const [text, language] of [['क्या काम है?', 'hi'], ['શું કામ છે?', 'gu'], ['bhai kya role hai', 'hi-Latn'], ['tame shu karo cho', 'gu-Latn'], ['What roles are open?', 'en']]) assert.equal(languageOf(text), language);
assert.equal(languageOf('salary?', 'en', [{ role: 'user', content: 'bhai company mein kya job hai' }]), 'hi-Latn');
assert.equal(characterAtPlace(c, 'gift'), false);
assert.equal(characterAtPlace({ ...c, plan: 'reach' }, 'gift'), true);
assert.equal(characterAtPlace({ ...c, plan: 'prime' }, 'gift'), true);
assert.equal(validateCharacter({...c,plan:'premium'}).plan,'prime');
assert.equal(isPremiumCharacter({plan:'prime'}),true);assert.equal(isPremiumCharacter({plan:'premium'}),true);
assert.equal(characterIsLive({ ...c, endsAt: '2026-01-02T00:00:00Z' }, Date.parse('2026-01-02T00:00:00Z')), false);
assert.equal(characterIsLive({ ...c, startsAt: '2026-01-02T00:00:00Z' }, Date.parse('2026-01-01T00:00:00Z')), false);
assert.throws(() => validateCharacter({ ...c, facts: ['x'.repeat(501)] }));
assert.throws(() => validateCharacter({ ...c, facts: [] }));
assert.throws(() => validateCharacter({ ...c, place: 'invalid' }));
assert.throws(() => validateCharacter({ ...c, plan: 'paid' }));
assert.throws(() => validateCharacter({ ...c, startsAt: '2026-01-02', endsAt: '2026-01-01' }));
assert.equal(campaignTarget({ data: c, home: { x: 0, z: 0, r: 16 } }, { x: 90, z: 90 }, 1), null);
assert(campaignTarget({ data: c, home: { x: 0, z: 0, r: 16 } }, { x: 0, z: 0 }, 1));

const response = () => ({ code: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(s) { this.code = s; return this; }, json(data) { this.data = data; return this; } });
let reserveCalls = 0, providerCalls = 0, logged = [];
const store = { configured: true, async list() { return [c, { ...c, id: 'paused', enabled: false }]; }, async reserve() { reserveCalls++; return { allowed: true }; }, async log(row) { logged.push(row); }, async save(c) { return { ...c, revision: 1 }; } };
const auth = { async admin() { throw Object.assign(Error('Admin access required.'), { status: 403 }); }, async user() { return null; } };
const fetcher = async (url, opts) => { providerCalls++; assert(!url.includes('key=')); const body = JSON.parse(opts.body); assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'low'); assert(!body.systemInstruction.parts[0].text.includes('FAKE BROWSER FACT')); return { ok: true, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(good) }] } }] }) }; };
const env = { GEMINI_API_KEY: 'test-key-not-real', AI_SHEETS_SECRET: 'test-secret' };
async function chat(body = {}, extra = {}) { const res = response(); await createAIHandler(env, { store, auth, fetcher, ...extra })({ method: 'POST', headers: {}, body: { kind: 'campaign', characterId: c.id, message: 'What roles are open?', history: [], persona: { facts: ['FAKE BROWSER FACT'] }, ...body } }, res); return res; }
let r = await chat(); assert.equal(r.code, 200); assert.equal(r.data.source, 'gemini'); assert.equal(logged.length, 1); assert.equal(logged[0].kind, 'campaign'); assert.equal(logged[0].visitorHash.length, 32); assert.equal(logged[0].question, 'What roles are open?');
r = await chat({ characterId: 'paused' }); assert.equal(r.code, 404);
r = await chat({ previewCharacter: c }); assert.equal(r.code, 403); // unauthorised preview cannot call the model
assert.equal(providerCalls, 1);
r = await chat({}, { store: { ...store, reserve: async () => ({ allowed: false, retryAfter: 20 }) } }); assert.equal(r.code, 429); assert.equal(r.headers['Retry-After'], '20'); assert.equal(providerCalls, 1);
r = await chat({}, { store: { ...store, list: async () => { throw Error('Sheet down'); } } }); assert.equal(r.code, 503); assert.equal(providerCalls, 1);
r = await chat({ message: 'x'.repeat(601) }); assert.equal(r.code, 400);
r = await chat({ history: {} }); assert.equal(r.code, 400);
r = await chat({}, { fetcher: async () => ({ ok: true, json: async () => ({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: JSON.stringify(good) }] } }] }) }) }); assert.equal(r.data.source, 'guardrail');
r = await chat({}, { store: { ...store, log: async () => { throw Error('write failed'); } } }); assert.equal(r.data.recorded, false);
r = await chat({}, { fetcher: async () => ({ ok: false, status: 429 }) }); assert.equal(r.code, 429);
assert.equal(r.data.reason,'provider_quota');
r = await chat({}, { fetcher: async () => ({ ok: false, status: 503 }) }); assert.equal(r.code,503);assert.equal(r.data.reason,'provider_busy');assert.match(r.data.reply,/busy/);
r = await chat({}, { fetcher: async () => ({ ok: false, status: 400 }) }); assert.equal(r.code,503);assert.equal(r.data.reason,'provider_request');assert.equal(r.data.retryAfter,undefined);
r = await chat({}, { db: { from() { throw Error('Campaign must never touch the database'); } } }); assert.equal(r.code, 200);
const ownerId='00000000-0000-0000-0000-000000000001';let twinWrites=0;
const twinDb={from(table){return {
  select(){return this;},eq(){return this;},async maybeSingle(){return {data:table==='twins'?{enabled:true,adult:true,answers:{work:c.facts[0]}}:{name:'Member',role:'Engineer',one_liner:'Engineering',last_seen:'2020-01-01T00:00:00Z'}};},
  async insert(row){assert.equal(table,'twin_chats');assert.equal(row.owner,ownerId);assert.equal(row.asker,'signed-in-member');twinWrites++;return {};},
};}};
r=await chat({kind:'twin',ownerId},{db:twinDb,auth:{user:async()=>({id:'signed-in-member'})}});assert.equal(r.code,200);assert.equal(twinWrites,1);
r=await chat({kind:'twin',ownerId},{db:twinDb});assert.equal(r.code,401);assert.equal(twinWrites,1);

let chars = createCharactersHandler(env, { store, auth });
r = response(); await chars({ method: 'GET', query: {}, headers: {} }, r); assert.equal(r.data.characters.length, 1); assert(!('facts' in r.data.characters[0]));
r = response(); await chars({ method: 'POST', headers: {}, body: { character: c } }, r); assert.equal(r.code, 403);
r = response(); await chars({ method: 'GET', query: { admin: '1' }, headers: {} }, r); assert.equal(r.code, 403); assert(!r.data.characters);
chars = createCharactersHandler(env, { store, auth: { admin: async () => ({ id: 'admin' }) } });
r = response(); await chars({ method: 'POST', headers: {}, body: { character: { ...c, id: '' }, expectedRevision: 0 } }, r); assert.equal(r.data.character.revision, 1); assert.match(r.data.character.id, /^[a-f0-9-]{36}$/);
const noSheet = createCharactersHandler({}, { store: { configured: false }, auth });
r = response(); await noSheet({ method: 'GET', query: {}, headers: {} }, r); assert.equal(r.code, 200); assert.deepEqual(r.data.characters, []);
let authCalls = [];
const realAuth = createAuth({}, async (url, opts) => { authCalls.push({ url, opts }); return { ok: true, json: async () => url.endsWith('is_admin') ? false : { id: 'ordinary-user' } }; });
assert.equal(await realAuth.user({ headers: {} }), null);
await assert.rejects(() => realAuth.admin({ headers: { authorization: 'Bearer valid-user-token' } }), { status: 403 });
assert(authCalls.every(x => x.opts.headers.Authorization === 'Bearer valid-user-token'));

// Run the real Apps Script, including the lock, revision and quota logic, against
// an in-memory Sheet. No real credentials, production writes or provider calls.
const properties = new Map(), sheets = new Map(); let locked = false, flushes = 0;
function sheet(name) {
  const rows = [];
  const s = { rows, getLastRow: () => rows.length, appendRow: r => rows.push(r), setFrozenRows() {}, getRange(row, col, height, width) { return {
    getValues: () => Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => rows[row - 1 + i]?.[col - 1 + j] ?? '')),
    setValues(values) { for (let i = 0; i < height; i++) { rows[row - 1 + i] ||= []; for (let j = 0; j < width; j++) rows[row - 1 + i][col - 1 + j] = values[i][j]; } },
  }; } }; sheets.set(name, s); return s;
}
const book = { getId: () => 'private-sheet', getSheetByName: name => sheets.get(name), insertSheet: sheet };
const props = { getProperty: key => properties.get(key) ?? null, setProperty(key, value) { properties.set(key, String(value)); return this; }, deleteProperty: key => properties.delete(key) };
const script = vm.createContext({ console, PropertiesService: { getScriptProperties: () => props }, SpreadsheetApp: { getActiveSpreadsheet: () => book, openById: () => book, flush: () => flushes++ },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
  LockService: { getScriptLock: () => ({ waitLock() { assert.equal(locked, false); locked = true; }, hasLock: () => locked, releaseLock() { locked = false; } }) },
  Utilities: { getUuid: () => 'unit-test-secret', DigestAlgorithm: { SHA_256: 1 }, computeDigest: (_, text) => [...new TextEncoder().encode(text)], formatDate: (date, tz, fmt) => fmt === 'yyyy-MM' ? '2026-12' : '2026-12-03' },
});
vm.runInContext(readFileSync(new URL('./ai-sheets.gs', import.meta.url), 'utf8'), script);
script.setupAICharacters();
const secret = properties.get('AI_SHEETS_SECRET');
const scriptCall = data => JSON.parse(script.doPost({ postData: { contents: JSON.stringify({ secret, ...data }) } }).text);
assert.equal(scriptCall({ secret: 'wrong', action: 'list' }).status, 403);
let saved = scriptCall({ action: 'save', character: c, expectedRevision: 0, actor: 'admin' }); assert.equal(saved.character.revision, 1); assert.equal(flushes, 1);
assert.equal(scriptCall({ action: 'save', character: c, expectedRevision: 0 }).status, 409); assert.equal(locked, false);
assert.equal(scriptCall({ action: 'list' }).characters.length, 1);
assert.equal(scriptCall({ action: 'reserve', visitorHash: 'a'.repeat(32), rpm: 2, rpd: 3 }).allowed, true);
assert.equal(scriptCall({ action: 'reserve', visitorHash: 'a'.repeat(32), rpm: 2, rpd: 3 }).allowed, false);
assert.equal(scriptCall({ action: 'reserve', visitorHash: 'b'.repeat(32), rpm: 2, rpd: 3 }).allowed, true);
assert.equal(scriptCall({ action: 'reserve', visitorHash: 'c'.repeat(32), rpm: 2, rpd: 3 }).allowed, false);
assert.equal(locked, false);
properties.set('AI_BUDGET', JSON.stringify({ day: '2026-12-03', count: 3, recent: [], visitors: {} }));
assert.equal(scriptCall({ action: 'reserve', visitorHash: 'c'.repeat(32), rpm: 2, rpd: 3 }).allowed, false);
assert.equal(scriptCall({ action: 'log', record: { kind: 'campaign', characterId: c.id, question: '=IMPORTXML("evil")', answer: '+SUM(1,2)', source: 'gemini' } }).ok, true);
const chatSheet = sheets.get('AIChats-2026-12'); assert.equal(chatSheet.rows.length, 2); assert.equal(chatSheet.rows[1][5][0], "'"); assert.equal(chatSheet.rows[1][6][0], "'");

// HTTP bridge caches reads, not failed requests, and sends its secret in the body.
let bridgeCalls = 0;
const bridge = createSheetStore({ AI_SHEETS_URL: 'https://script.google.com/macros/s/test/exec', AI_SHEETS_SECRET: 'private' }, async (url, opts) => { bridgeCalls++; const data = JSON.parse(opts.body); assert.equal(data.secret, 'private'); return { ok: true, json: async () => ({ ok: true, characters: [c] }) }; });
await Promise.all([bridge.list(), bridge.list()]); assert.equal(bridgeCalls, 1); await bridge.list(); assert.equal(bridgeCalls, 1); await bridge.list(true); assert.equal(bridgeCalls, 2);

const active = new Map(), removed = [], spawn = { ldrp: { x: 0, z: 0 }, gift: { x: 1000, z: 1000 } };
const manager = createCampaignPeople({ active, spawns: spawn, navigation: { safePoint: (x, z) => ({ x, z, y: 0 }) }, addPerson(data, x, z, home) { const p = { data, x, z, home }; active.set(data.id, p); return p; }, removePerson(id) { removed.push(id); active.delete(id); }, lowEnd: true });
manager.setCharacters([c]); manager.manage({ x: 1000, z: 1000 }, 'gift'); assert.equal(active.size, 0);
manager.manage({ x: 0, z: 0 }, 'ldrp'); assert.equal(active.size, 1); assert.equal(active.values().next().value.data.ai, true);
manager.setCharacters([{ ...c, enabled: false }]); manager.manage({ x: 0, z: 0 }, 'ldrp'); assert.equal(active.size, 0);
manager.setCharacters(Array.from({ length: 10 }, (_, i) => ({ ...c, id: 'reach-' + i, plan: 'reach' })));
manager.manage({ x: 1000, z: 1000 }, 'gift'); assert.equal(active.size, 3);
manager.setCharacters([{ ...c, plan: 'prime' }]); manager.manage({ x: 1000, z: 1000 }, 'gift'); assert.equal(active.size, 1);
assert(Math.hypot(active.values().next().value.x - 1000, active.values().next().value.z - 1000) < 10);

// Five visitors in five different live locations at the SAME instant. Premium
// exceeds the normal mobile cap and must still exist for every visitor.
const livePlaces=placedPlaces(),sameTime=Date.parse('2026-12-03T08:00:00Z');
assert.equal(livePlaces.length,5);
const allSpawns=Object.fromEntries(livePlaces.map((place,i)=>[place.id,{x:i*1000,z:i*1000}]));
const premiumFleet=Array.from({length:8},(_,i)=>({...c,id:`premium-${i}`,plan:i===0?'premium':'prime',revision:1}));
const standardFleet=Array.from({length:8},(_,i)=>({...c,id:`standard-${i}`,plan:'reach',revision:1}));
const visitors=livePlaces.map(place=>{
 const people=new Map(),visitor={...allSpawns[place.id],y:0};
 const instance=createCampaignPeople({active:people,spawns:allSpawns,lowEnd:true,navigation:{safePoint:(x,z)=>({x,z,y:0})},
  addPerson(data,x,z,home){const p={data,x,z,home};people.set(data.id,p);return p;},removePerson:id=>people.delete(id)});
 instance.setCharacters([...premiumFleet,...standardFleet]);instance.manage(visitor,place.id,sameTime);
 for(const campaign of premiumFleet){const p=people.get(`campaign-${campaign.id}`);assert(p,`${campaign.id} must be visible in ${place.id}`);assert.equal(p.data.place,place.id);}
 assert.equal([...people.values()].filter(p=>!isPremiumCharacter(p.data)).length,3,'Only standard campaigns use the mobile rotation cap');
 return {instance,people,visitor,place};
});
const firstCopies=visitors.map(v=>v.people.get('campaign-premium-1'));
assert.equal(new Set(firstCopies).size,5,'Visitors receive independent copies, not a shared bot moved between locations');
firstCopies[0].chatting=true;
for(const v of visitors)v.instance.manage(v.visitor,v.place.id,sameTime+240000);
for(let i=0;i<visitors.length;i++){
 assert.equal(visitors[i].people.get('campaign-premium-1'),firstCopies[i],'Premium must not rotate out');
 assert.equal(firstCopies[i].chatting,i===0?true:undefined,'One visitor chatting cannot occupy another location’s bot');
}
const sameAreaVisitor={...allSpawns.ldrp,x:allSpawns.ldrp.x+500,z:allSpawns.ldrp.z+500};
visitors[0].people.get('campaign-premium-1').chatting=false;
visitors[0].instance.manage(sameAreaVisitor,'ldrp',sameTime+241000);
assert(Math.hypot(visitors[0].people.get('campaign-premium-1').x-sameAreaVisitor.x,visitors[0].people.get('campaign-premium-1').z-sameAreaVisitor.z)<15,'Premium follows visitors across the venue');
for(let i=1;i<visitors.length;i++)assert.equal(visitors[i].people.get('campaign-premium-1'),firstCopies[i]);
const fallbackPeople=new Map();
const fallbackManager=createCampaignPeople({active:fallbackPeople,spawns:allSpawns,lowEnd:true,navigation:{safePoint(x,z){if(x!==0||z!==0)throw Error('Obstructed offset');return {x,z,y:0};}},
 addPerson(data,x,z,home){const p={data,x,z,home};fallbackPeople.set(data.id,p);return p;},removePerson:id=>fallbackPeople.delete(id)});
fallbackManager.setCharacters([premiumFleet[1]]);fallbackManager.manage({x:0,z:0,y:0},'ldrp',sameTime);
assert(fallbackPeople.has('campaign-premium-1'),'An obstructed arrival-point offset must not hide Premium');
r=await chat({kind:'resident',residentId:'ai-ldrp-0'},{auth:{user(){throw Error('Public resident chat must not request a session');},admin(){throw Error('Public resident chat must not request admin access');}}});
assert.equal(r.code,200,'Guests can chat with ordinary AI residents');assert.equal(r.data.recorded,true);
console.log('AI characters passed: campaign validation, 5 language/script modes, quoted sources, invented numbers/contacts rejected, guest campaign/resident chat, admin access, Sheet quotas/revisions/safety, and 8 Premium bots simultaneously present for 5 visitors in all 5 live locations, including mobile and rotation changes. Live Gemini/Sheets credentials were not used.');
