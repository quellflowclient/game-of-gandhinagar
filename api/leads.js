import { createHash } from 'node:crypto';
import { createSheetStore } from '../server/ai-sheets.js';
import { characterIsLive } from '../src/systems/ai-characters.js';
import { validateLead,leadTypeOf } from '../src/systems/internship-leads.js';

export function createLeadsHandler(env=process.env,deps={}){
  const store=deps.store||createSheetStore(env),hits=new Map(),receipts=new Map();
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'POST only.'});}
    const body=req.body||{};
    if(Buffer.byteLength(JSON.stringify(body))>10000)return res.status(413).json({error:'Details are too long.'});
    if(body.website)return res.status(400).json({error:'Invalid submission.'});
    const origin=req.headers?.origin,host=req.headers?.['x-forwarded-host']||req.headers?.host;
    if(origin&&host){try{if(new URL(origin).host!==host)return res.status(403).json({error:'Open this form in the app.'});}catch{return res.status(403).json({error:'Invalid origin.'});}}
    let lead;
    try{lead=validateLead(body,body.leadType||'internship');}catch{return res.status(400).json({error:'Check the required details and consent.'});}
    const ip=String(req.headers?.['x-real-ip']||req.headers?.['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
    const visitorHash=createHash('sha256').update(`${env.AI_SHEETS_SECRET||'local'}:${ip}`).digest('hex').slice(0,32);
    const now=Date.now(),key=`${visitorHash}:${String(body.characterId)}:${lead.submissionId}`;
    for(const[k,r]of receipts)if(now-r.at>600000)receipts.delete(k);
    if(receipts.has(key))return res.json(receipts.get(key).data);
    for(const[k,t]of hits)if(now-t.at>600000)hits.delete(k);
    const hit=hits.get(visitorHash)||{at:now,count:0};
    if(hit.count>=5||hits.size>4000)return res.status(429).json({error:'Please try again later.'});
    hit.count++;hits.set(visitorHash,hit);
    try{
      const character=(await store.list()).find(c=>c.id===body.characterId&&characterIsLive(c)&&c.leadCapture===true);
      if(!character)return res.status(404).json({error:'This interest form is not active.'});
      if(lead.leadType!==leadTypeOf(character))return res.status(400).json({error:'Open the current enquiry form for this character.'});
      const record={...lead,company:character.company,campaignId:character.id,consentAt:new Date().toISOString(),status:'New · awaiting team follow-up'};
      // Existing deployed Apps Script already supports log. Keeping this contract
      // saves live leads immediately, without new scopes or a script redeployment.
      await store.log({at:record.consentAt,characterId:character.id,kind:'campaign',visitorHash,language:String(body.language||'en').slice(0,20),
        question:`${lead.leadType==='business'?'Business enquiry':'Internship interest'} · ${lead.name}`,answer:JSON.stringify(record,null,2),source:lead.leadType==='business'?'business_lead':'internship_lead'});
      const data={saved:true,reference:lead.submissionId,storage:'Google Sheets',company:character.company,leadType:lead.leadType};
      receipts.set(key,{at:now,data});
      return res.json(data);
    }catch{return res.status(503).json({error:'Could not save your details. Please try again.'});}
  };
}
export default createLeadsHandler();
