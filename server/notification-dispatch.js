import webpush from 'web-push';
import {createNotificationEmailSender} from './notification-email.js';
import {validSubscription} from '../api/push.js';
import {PUBLIC_SUPABASE_PROJECT} from '../src/backend/project.js';

export function createNotificationDispatcher(env=process.env,{fetcher=fetch,transport,sendPush=(sub,payload,options)=>webpush.sendNotification(sub,payload,options)}={}){
 const url=env.SUPABASE_URL||PUBLIC_SUPABASE_PROJECT.url,key=env.SUPABASE_SERVICE_ROLE_KEY;
 const pushConfigured=!!(key&&env.VAPID_PUBLIC_KEY&&env.VAPID_PRIVATE_KEY&&env.VAPID_SUBJECT);
 const mail=createNotificationEmailSender(env,{fetcher,transport}),emailConfigured=!!key&&mail.configured;
 async function database(path,options={}){
  const result=await fetcher(`${url}/rest/v1/${path}`,{...options,headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json',...options.headers},signal:AbortSignal.timeout(7000)});
  if(!result.ok)throw Error('notification_storage');
  const text=await result.text();return text?JSON.parse(text):null;
 }
 const rpc=(name,body)=>database('rpc/'+name,{method:'POST',body:JSON.stringify(body)});
 async function push(job){
  if(!pushConfigured)throw Error('push_not_configured');
  const subscriptions=await database(`push_subscriptions?user_id=eq.${job.recipient}&select=endpoint,p256dh,auth&limit=500`);
  const call=job.kind==='call',reminder=job.stage==='reminder';
  const name=job.sender_name||'Someone';
  const title=call?'📞 BRO · Incoming call':reminder?'👀 BRO · Message waiting':'💬 BRO · New message';
  const payload={title,body:call?`${name} is calling you. Tap to answer.`:reminder?`${name} sent you a message earlier. Tap to reply.`:`${name} sent you a message. Tap to open the chat.`,kind:job.kind,stage:job.stage,tag:call?`bro-call:${job.call_id}`:`bro-message:${job.message_id}`,url:call?'/?app=1&incoming-call=1':'/?app=1&inbox=chats'};
  let delivered=0,retryable=0;
  await Promise.allSettled((subscriptions||[]).map(async sub=>{
   const subscription={endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}};
   if(!validSubscription(subscription))return;
   try{await sendPush(subscription,JSON.stringify(payload),{vapidDetails:{subject:env.VAPID_SUBJECT,publicKey:env.VAPID_PUBLIC_KEY,privateKey:env.VAPID_PRIVATE_KEY},TTL:call?Math.max(1,45-Math.floor((Date.now()-Date.parse(job.created_at))/1000)):3600,urgency:call?'high':'normal',timeout:5000});delivered++;}
   catch(error){if([404,410].includes(error.statusCode))await database(`push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`,{method:'DELETE',headers:{Prefer:'return=minimal'}});else retryable++;}
  }));
  if(!delivered&&retryable)throw Error('push_delivery');
  return delivered;
 }
 const email=job=>mail.send(job);
 async function broadcast({title,body,url='/?app=1'}){
  if(!pushConfigured)throw Error('push_not_configured');
  const subscriptions=await database('push_subscriptions?select=endpoint,p256dh,auth&limit=5000');
  let delivered=0;
  await Promise.allSettled((subscriptions||[]).map(async sub=>{
   const subscription={endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}};
   if(!validSubscription(subscription))return;
   try{await sendPush(subscription,JSON.stringify({title:String(title).slice(0,80),body:String(body).slice(0,180),tag:`bro-admin:${Date.now()}`,url}),{vapidDetails:{subject:env.VAPID_SUBJECT,publicKey:env.VAPID_PUBLIC_KEY,privateKey:env.VAPID_PRIVATE_KEY},TTL:3600,urgency:'normal'});delivered++;}
   catch(error){if([404,410].includes(error.statusCode))await database(`push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`,{method:'DELETE',headers:{Prefer:'return=minimal'}});}
  }));
  return delivered;
 }
 return {
  configured:!!key,pushConfigured,emailConfigured,
  verifyEmail:()=>mail.verify(),broadcast,
  async run(){
   if(!key)throw Error('notification_storage_not_configured');
   const jobs=await rpc('notification_claim_jobs',{batch_size:40})||[];
   const counts={claimed:jobs.length,sent:0,cancelled:0,retry:0};
   async function process(job){
    let outcome='sent',errorCode=null;
    try{
     // Recheck read state, blocks, email preferences and call expiry after claim.
     const payload=await rpc('notification_job_payload',{job_id:job.id,lease:job.lease_token});
     if(!payload)outcome='cancelled';else if(payload.stage==='email')await email(payload);else await push(payload);
    }catch(error){outcome='retry';errorCode=/^[a-z0-9_]+$/.test(error.message)?error.message:'delivery_failed';}
    await rpc('notification_finish_job',{job_id:job.id,lease:job.lease_token,outcome,error_code:errorCode});counts[outcome]++;
   }
   for(let i=0;i<jobs.length;i+=8)await Promise.all(jobs.slice(i,i+8).map(process));
   return counts;
  }
 };
}
