import webpush from 'web-push';
import {createAuth} from '../server/ai-auth.js';
import {PUBLIC_SUPABASE_PROJECT} from '../src/backend/project.js';

export function validSubscription(subscription){
 try{
  const url=new URL(subscription.endpoint),host=url.hostname;
  const allowed=host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com');
  return allowed&&url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&!url.hash&&subscription.endpoint.length<2048&&/^[\w-]{87}$/.test(subscription.keys?.p256dh||'')&&/^[\w-]{22}$/.test(subscription.keys?.auth||'');
 }catch{return false;}
}
export function createPushHandler(env=process.env,{fetcher=fetch,send=(subscription,payload,options)=>webpush.sendNotification(subscription,payload,options)}={}){
 const auth=createAuth(env,fetcher),url=env.SUPABASE_URL||PUBLIC_SUPABASE_PROJECT.url;
 const serviceKey=env.SUPABASE_SERVICE_ROLE_KEY,publicKey=env.VAPID_PUBLIC_KEY,privateKey=env.VAPID_PRIVATE_KEY;
 const subject=env.VAPID_SUBJECT,configured=!!(serviceKey&&publicKey&&privateKey&&/^(?:mailto:|https:\/\/)/.test(subject||''));
 async function database(path,options={},token=serviceKey){
  const response=await fetcher(`${url}/rest/v1/${path}`,{...options,headers:{apikey:token===serviceKey?serviceKey:(env.SUPABASE_PUBLISHABLE_KEY||PUBLIC_SUPABASE_PROJECT.publishableKey),Authorization:`Bearer ${token}`,'Content-Type':'application/json',...options.headers},signal:AbortSignal.timeout(7000)});
  if(!response.ok)throw Object.assign(Error('Notification storage is unavailable. Check the push database migration.'),{status:503});
  const text=await response.text();return text?JSON.parse(text):null;
 }
 async function directDeliver(recipient,payload,eventKey,{ttl=3600,urgency='normal'}={}){
  const claim=await fetcher(`${url}/rest/v1/push_deliveries`,{method:'POST',headers:{apikey:serviceKey,Authorization:`Bearer ${serviceKey}`,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({event_key:eventKey}),signal:AbortSignal.timeout(7000)});
  if(claim.status===409)return 0;
  if(!claim.ok)throw Object.assign(Error('Notification storage is unavailable.'),{status:503});
  const subscriptions=await database(`push_subscriptions?user_id=eq.${encodeURIComponent(recipient)}&select=endpoint,p256dh,auth&limit=500`);
  let sent=0;
  await Promise.allSettled((subscriptions||[]).map(async sub=>{
   const subscription={endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}};
   if(!validSubscription(subscription))return;
   try{await send(subscription,JSON.stringify(payload),{vapidDetails:{subject,publicKey,privateKey},TTL:ttl,timeout:5000,urgency});sent++;}
   catch(error){if([404,410].includes(error.statusCode))await database(`push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`,{method:'DELETE',headers:{Prefer:'return=minimal'}});}
  }));
  return sent;
 }
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.method==='GET')return res.status(200).json({configured,publicKey:configured?publicKey:null});
  if(req.method!=='POST'){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'});}
  try{
   const user=await auth.user(req);if(!user)return res.status(401).json({error:'Sign in to enable account notifications.'});
   if(!configured)return res.status(503).json({error:'Background notifications are not configured on this server yet.'});
   const body=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
   if(body.action==='subscribe'){
    if(!validSubscription(body.subscription))return res.status(400).json({error:'Invalid push subscription.'});
    const sub=body.subscription;
    await database('push_subscriptions?on_conflict=endpoint',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({endpoint:sub.endpoint,user_id:user.id,p256dh:sub.keys.p256dh,auth:sub.keys.auth,updated_at:new Date().toISOString()})});
    return res.status(200).json({ok:true});
   }
   if(body.action==='unsubscribe'){
    if(typeof body.endpoint!=='string'||body.endpoint.length>2048)return res.status(400).json({error:'Invalid subscription.'});
    await database(`push_subscriptions?user_id=eq.${user.id}&endpoint=eq.${encodeURIComponent(body.endpoint)}`,{method:'DELETE',headers:{Prefer:'return=minimal'}});
    return res.status(200).json({ok:true});
   }
   const kinds={message:'messages',wave:'waves',world:'world_messages',call:'voice_calls'},kind=body.kind;
   if(body.action!=='event'||!kinds[kind]||!/^\d{1,20}$|^[a-f\d-]{36}$/i.test(String(body.id||'')))return res.status(400).json({error:'Invalid notification event.'});
   // Read with the sender's JWT first. Never trust a recipient, title or text
   // from the browser; only a recent event actually created by this user sends.
   const rows=await database(`${kinds[kind]}?id=eq.${encodeURIComponent(body.id)}&select=*&limit=1`,{},user.token),event=rows?.[0];
   const sender=kind==='call'?event?.caller:event?.sender;
   if(!event||sender!==user.id||!Number.isFinite(Date.parse(event.created_at))||Date.now()-Date.parse(event.created_at)>120000||Date.parse(event.created_at)>Date.now()+5000)return res.status(403).json({error:'This event cannot send a notification.'});
   let recipient,title='BRO',message,tab='chats';
   if(kind==='message'){
    const [thread]=await database(`threads?id=eq.${event.thread}&select=a,b&limit=1`,{},user.token);
    if(!thread||![thread.a,thread.b].includes(user.id))return res.status(403).json({error:'Thread access required.'});
    recipient=thread.a===user.id?thread.b:thread.a;message='You have a new message. Open BRO to read it.';
   }else if(kind==='wave'){recipient=event.target;message='Someone waved at you. Open BRO to say hello.';}
   else if(kind==='call'){if(event.status!=='ringing')return res.status(200).json({ok:true,sent:0});recipient=event.callee;message='You have an incoming call in BRO.';}
   else{message='There is a new message in city chat.';tab='world';}
   const key=`${kind}:${event.id}`;
   // Message/call delivery is durable and server-triggered. Browser retries only
   // wake the same queue; they cannot bypass its leases or create duplicate mail.
   if(kind==='message'||kind==='call'){
    try {
     const configured=await database('rpc/notification_dispatch_configured',{method:'POST',body:'{}'});
     await database('rpc/wake_notification_dispatch',{method:'POST',body:'{}'});
     if(configured===true)return res.status(200).json({ok:true,queued:true,sent:0});
     throw Error('notification_dispatch_not_configured');
    } catch (wakeError) {
     // Older deployments may not have pg_net/Vault wired yet. Deliver the
     // immediate phone alert directly so a message/call is not silently lost.
     console.warn('Notification queue wake failed; using direct delivery:',wakeError.message);
     const senderName=kind==='call'?'Someone':'Someone';
     const payload={title:kind==='call'?'📞 BRO · Incoming call':'💬 BRO · New message',body:kind==='call'?'Someone is calling you. Tap to answer.':`${senderName} sent you a message. Tap to open the chat.`,kind,stage:'immediate',tag:`bro-${key}`,url:kind==='call'?'/?app=1&incoming-call=1':'/?app=1&inbox=chats'};
     const sent=await directDeliver(recipient,payload,key,{ttl:kind==='call'?45:3600,urgency:kind==='call'?'high':'normal'});
     return res.status(200).json({ok:true,queued:false,sent});
   }
   }
   // Database uniqueness makes retries/replays across serverless instances safe.
   const claim=await fetcher(`${url}/rest/v1/push_deliveries`,{method:'POST',headers:{apikey:serviceKey,Authorization:`Bearer ${serviceKey}`,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({event_key:key}),signal:AbortSignal.timeout(7000)});
   if(claim.status===409)return res.status(200).json({ok:true,sent:0});
   if(!claim.ok)throw Object.assign(Error('Notification storage is unavailable.'),{status:503});
   const subscriptions=await database(`push_subscriptions?${recipient?`user_id=eq.${recipient}`:`user_id=neq.${user.id}`}&select=endpoint,p256dh,auth&limit=500`);
   const outcomes=await Promise.allSettled(subscriptions.map(async sub=>{
    const subscription={endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}};
    if(!validSubscription(subscription))return false;
    try{await send(subscription,JSON.stringify({title,body:message,tag:kind==='wave'?`bro-wave:${user.id}`:`bro-${key}`,url:`/?app=1&inbox=${tab}`}),{vapidDetails:{subject,publicKey,privateKey},TTL:kind==='call'?45:3600,timeout:5000,urgency:kind==='call'?'high':'normal'});return true;}
    catch(error){if([404,410].includes(error.statusCode))await database(`push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`,{method:'DELETE',headers:{Prefer:'return=minimal'}});return false;}
   }));
   return res.status(200).json({ok:true,sent:outcomes.filter(r=>r.status==='fulfilled'&&r.value).length});
  }catch(error){console.warn('Push delivery:',error.message);return res.status(error.status||500).json({error:error.status?error.message:'Could not process notification settings. Try again.'});}
 };
}
export default createPushHandler();
