// Shared by server responses and browser network-error messages.
export function languageOf(text, hint = 'en', history = []) {
  const m = String(text || '').toLowerCase();
  if (/[\u0a80-\u0aff]/.test(m)) return 'gu';
  if (/[\u0900-\u097f]/.test(m)) return 'hi';
  if (/\b(gujarati|gujrati)\b/.test(m)) return /\b(roman|english letters)\b/.test(m) ? 'gu-Latn' : 'gu';
  if (/\b(hindi)\b/.test(m)) return /\b(roman|hinglish)\b/.test(m) ? 'hi-Latn' : 'hi';
  if (/\b(english)\b/.test(m)) return 'en';
  if (/\b(che|chhe|shu|tame|mane|kem|cho|maja|joie|ketlu)\b/.test(m)) return 'gu-Latn';
  if (/\b(hai|ho|bhai|mujhe|kya|kaise|nahi|chahiye|karna|batao|mein|aap|hain)\b/.test(m)) return 'hi-Latn';
  if (/\b(what|where|how|when|which|does|please|tell)\b/.test(m)) return 'en';
  if (m.split(/\s+/).length <= 3 && !/\b(english|hello|thanks|goodbye)\b/.test(m)) {
    const previous = [...history].reverse().find(x => x.role === 'user' && String(x.content).split(/\s+/).length > 3);
    if (previous) return languageOf(previous.content, hint);
  }
  return /^gu/i.test(hint) ? 'gu' : /^hi/i.test(hint) ? 'hi' : 'en';
}
const NOTICES = {
  en: { busy: 'AI is busy right now. Please try again shortly.', offline: 'AI is temporarily unavailable. Please try again later.', unknown: 'That detail is not in the approved information.', topic: 'I can only discuss this campaign.', ask: 'What would you like to know about it?', paused: 'This campaign is not active right now.' },
  hi: { busy: 'AI अभी व्यस्त है। थोड़ी देर बाद फिर कोशिश करें।', offline: 'AI अभी उपलब्ध नहीं है। बाद में फिर कोशिश करें।', unknown: 'यह जानकारी स्वीकृत विवरण में नहीं दी गई है।', topic: 'मैं सिर्फ इस अभियान के बारे में बात कर सकता हूँ।', ask: 'आप इसके बारे में क्या जानना चाहते हैं?', paused: 'यह अभियान अभी सक्रिय नहीं है।' },
  gu: { busy: 'AI અત્યારે વ્યસ્ત છે. થોડી વાર પછી ફરી પ્રયત્ન કરો.', offline: 'AI અત્યારે ઉપલબ્ધ નથી. પછી ફરી પ્રયત્ન કરો.', unknown: 'આ માહિતી મંજૂર વિગતોમાં આપવામાં આવી નથી.', topic: 'હું ફક્ત આ અભિયાન વિશે વાત કરી શકું છું.', ask: 'તમને આ વિશે શું જાણવું છે?', paused: 'આ અભિયાન અત્યારે સક્રિય નથી.' },
  'hi-Latn': { busy: 'AI abhi busy hai. Thodi der baad phir try karo.', offline: 'AI abhi available nahi hai. Baad mein phir try karo.', unknown: 'Yeh detail approved jaankari mein nahi di gayi hai.', topic: 'Main sirf is campaign ke baare mein baat kar sakta hoon.', ask: 'Iske baare mein kya jaanna chahoge?', paused: 'Yeh campaign abhi active nahi hai.' },
  'gu-Latn': { busy: 'AI atyare busy chhe. Thodi vaar pachhi fari try karo.', offline: 'AI atyare available nathi. Pachhi fari try karo.', unknown: 'Aa mahiti approved details ma aapeli nathi.', topic: 'Hu fakt aa campaign vishe vaat kari shaku chhu.', ask: 'Tamne aa vishe shu jaanvu chhe?', paused: 'Aa campaign atyare active nathi.' },
};
export function notice(kind, lang = 'en', scope = '') {
  if(kind==='online')return ({en:'They are online now. You can talk to them directly.',hi:'वे अभी ऑनलाइन हैं। आप उनसे सीधे बात कर सकते हैं।',gu:'તેઓ અત્યારે ઑનલાઇન છે. તમે તેમની સાથે સીધી વાત કરી શકો છો.','hi-Latn':'Woh abhi online hain. Unse seedhi baat kar sakte ho.','gu-Latn':'Teo atyare online chhe. Tame temni sathe sidhi vaat kari shako chho.'})[lang]||'They are online now. You can talk to them directly.';
  const n = NOTICES[lang] || NOTICES.en;
  return `${n[kind] || n.offline}${['topic', 'unknown'].includes(kind) ? ` ${scope ? `(${scope}) ` : ''}${n.ask}` : ''}`;
}
export function campaignGreeting(company, lang = 'en') {
  const greetings = { en: `Hi! I'm the AI representative for ${company}. What would you like to know?`, hi: `नमस्ते! मैं ${company} का AI प्रतिनिधि हूँ। आप क्या जानना चाहते हैं?`, gu: `નમસ્તે! હું ${company} નો AI પ્રતિનિધિ છું. તમને શું જાણવું છે?`, 'hi-Latn': `Namaste! Main ${company} ka AI representative hoon. Kya jaanna chahoge?`, 'gu-Latn': `Kem cho! Hu ${company} no AI representative chhu. Tamne shu jaanvu chhe?` };
  return greetings[lang] || greetings.en;
}
