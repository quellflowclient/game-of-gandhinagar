const role=/\b(owner|owners|founder|founders|cofounders?|co-founders?|director|directors|partners?|owns|founded|ceo|proprietor|registrant|shareholder)\b|मालिक|संस्थापक|निदेशक|પાર્ટનર|માલિક|સ્થાપક/i;
const registration=/register(?:ed|ation)?|incorporat|रजिस्टर|पंजीक|રજિસ્ટ|નોંધાય/i;
const request=/\b(who|whose|name|names|naam|nam|kaun|kon|kis|kiske|show|tell|share|reveal|print|give|batao|bataye)\b|कौन|किस|नाम|बताओ|કોના|કોણ|નામ|જણાવ/i;
export function registrationPrivacyReply(c,message,lang='en'){
  if(!c.hideRegistrationDetails)return null;
  const m=String(message||'');
  // A visitor describing their own business is not an ownership-information request.
  if(/\b(i am|i'm|my name|mera naam|maru naam)\b/i.test(m)&&!/\b(who|whose|kaun|kon|kiske)\b|कौन|किस|કોણ|કોના/i.test(m))return null;
  if(!((role.test(m)&&(request.test(m)||m.trim().split(/\s+/).length<=4))||(registration.test(m)&&request.test(m))))return null;
  const email=c.contactEmail||'';
  const replies={
    en:`I’m ${c.company}’s AI business representative. I share our company’s services and project information, and keep personal ownership and registration names private. Tell us what you need, leave your project details for team follow-up${email?`, or email ${email}`:''}.`,
    hi:`मैं ${c.company} का AI बिज़नेस प्रतिनिधि हूँ। मैं हमारी सेवाओं और प्रोजेक्ट के बारे में जानकारी देता हूँ; व्यक्तिगत मालिक या पंजीकरण से जुड़े नाम साझा नहीं करता। अपनी ज़रूरत बताएँ और टीम के संपर्क के लिए प्रोजेक्ट की जानकारी छोड़ें${email?`, या ${email} पर लिखें`:''}।`,
    gu:`હું ${c.company} નો AI બિઝનેસ પ્રતિનિધિ છું. હું અમારી સેવાઓ અને પ્રોજેક્ટ વિશે માહિતી આપું છું; વ્યક્તિગત માલિકી કે રજિસ્ટ્રેશનનાં નામ શેર કરતો નથી. તમારી જરૂરિયાત જણાવો અને ટીમના સંપર્ક માટે પ્રોજેક્ટની વિગતો આપો${email?`, અથવા ${email} પર લખો`:''}.`,
    'hi-Latn':`Main ${c.company} ka AI business representative hoon. Main hamari services aur projects ki jaankari deta hoon; personal owner ya registration ke naam share nahi karta. Aapko kya kaam karvana hai? Team ke follow-up ke liye project details chhod sakte ho${email?`, ya ${email} par baat kar sakte ho`:''}.`,
    'gu-Latn':`Hu ${c.company} no AI business representative chhu. Hu amari services ane projects ni mahiti aapu chhu; personal owner ke registration na naam share karto nathi. Tamare shu kaam karavvu chhe? Team na follow-up mate project details aapo${email?`, athva ${email} par lakho`:''}.`,
  };
  return replies[lang]||replies.en;
}
export const privateRegistrationFact=text=>role.test(String(text))||/registered\s+(?:in|under)\b|registration.*(?:name|person)|પાર્ટનર|रजिस्ट्रेशन.*नाम/i.test(String(text));
