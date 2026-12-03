import { characterAtPlace, characterIsLive, isPremiumCharacter } from '../systems/ai-characters.js';

// Every visitor, including guests, has an independent set of campaign avatars.
// A Premium bot can therefore appear in all occupied locations simultaneously;
// another visitor chatting with it never moves or locks the bot for anyone else.
// They are never broadcast as real users or written into presence / positions.
export function createCampaignPeople({ active, addPerson, removePerson, spawns, navigation, lowEnd }) {
  let characters = [], failures = new Map();
  function setCharacters(list) { characters = list; failures.clear(); }
  function manage(visitor, placeId, now = Date.now()) {
    const home = spawns[placeId], limit = lowEnd ? 3 : 6;
    if (!home) { for (const [id, p] of active) if (p.data.campaignId && !p.chatting) removePerson(id); return; }
    const eligible = characters.filter(c => characterIsLive(c, now) && characterAtPlace(c, placeId));
    // Premium is always included. Only Basic/Reach campaigns share rotation slots.
    const round = Math.floor(now / 120000);
    const premium=eligible.filter(isPremiumCharacter),others=eligible.filter(c=>!isPremiumCharacter(c));
    const offset=round%Math.max(1,others.length);
    const ranked=others.map((c,i)=>({c,rank:(i-offset+others.length)%others.length})).sort((a,b)=>a.rank-b.rank);
    const chosen = [...premium,...ranked.slice(0,limit).map(x=>x.c)];
    const desired = new Set(chosen.map(c => `campaign-${c.id}`));
    for (const [id, p] of active) if (p.data.campaignId) {
      const fresh = characters.find(c => c.id === p.data.campaignId);
      if ((!p.chatting && (!desired.has(id) || (p.data.plan !== 'basic' && Math.hypot(p.x-visitor.x,p.z-visitor.z)>100))) || !fresh || !characterIsLive(fresh, now) || p.data.revision !== fresh.revision || ['plan','look','skin','gender','heightCm'].some(k=>p.data[k]!==fresh[k]) || p.data.place !== placeId) removePerson(id);
    }
    chosen.forEach((c, slot) => {
      const id = `campaign-${c.id}`;
      if (active.has(id) || (failures.get(id) || 0) > now) return;
      const roaming = c.plan !== 'basic';
      // Premium starts at the main arrival point; Reach meets visitors through the venue.
      const nearEntry = Math.hypot(visitor.x - home.x, visitor.z - home.z) < 32;
      const premium=isPremiumCharacter(c);
      const base = premium && nearEntry ? home : roaming ? visitor : home;
      const angle = slot * 2.39996 + 0.6, radius = premium ? 7+Math.floor(slot/8)*3 : 8+slot%6;
      const desiredSpot = { x: base.x + Math.cos(angle) * radius, z: base.z + Math.sin(angle) * radius };
      try {
        let safe;
        try{safe=navigation?navigation.safePoint(desiredSpot.x,desiredSpot.z,visitor.y||0):{...desiredSpot,y:0};}
        catch(e){if(!premium)throw e;}
        if(!safe||Math.hypot(safe.x-base.x,safe.z-base.z)>25){
          if(!premium){failures.set(id,now+10000);return;}
          // An obstructed arrival-point offset must not hide a Premium bot.
          safe=navigation?navigation.safePoint(visitor.x,visitor.z,visitor.y||0):{x:visitor.x,y:visitor.y||0,z:visitor.z};
        }
        const p = addPerson({ id, campaignId: c.id, ai: true, name: c.name, firstName: c.name.split(' ')[0], company: c.company, role: c.role,
          oneLiner: c.summary, type: c.type, plan: c.plan, place: placeId, look: c.look, skin: c.skin,gender:c.gender,heightCm:c.heightCm, y: safe.y, revision: c.revision, leadCapture:c.leadCapture===true,leadType:c.leadType,contactEmail:c.contactEmail,greetings:c.greetings },
          safe.x, safe.z, { x: base.x, z: base.z, r: roaming ? 100 : 16 });
        p.campaignSlot = slot; p.followClock = 0; p.wait = 0;
      } catch { failures.set(id, now + 10000); }
    });
  }
  return { setCharacters, manage };
}
