import {timingSafeEqual} from 'node:crypto';
import {createNotificationDispatcher} from '../server/notification-dispatch.js';
import {createAuth} from '../server/ai-auth.js';

export function createNotificationsHandler(env=process.env,options={}){
 const dispatcher=createNotificationDispatcher(env,options);
 const auth=createAuth(env,options.fetcher||fetch);
 const matches=value=>{const actual=Buffer.from(value||''),expected=Buffer.from(env.NOTIFICATION_DISPATCH_SECRET||'');return expected.length>=32&&actual.length===expected.length&&timingSafeEqual(actual,expected);};
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.method==='GET')return res.status(200).json({configured:dispatcher.configured&&!!env.NOTIFICATION_DISPATCH_SECRET,push:dispatcher.pushConfigured,email:dispatcher.emailConfigured});
  if(req.method!=='POST'){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'});}
  try{
   const body=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
   if(body.action==='broadcast'){
    await auth.admin(req);
    const title=String(body.title||'BRO update').trim(),message=String(body.body||'').trim(),url=String(body.url||'/?app=1').trim();
    if(!title||!message||title.length>80||message.length>180||!url.startsWith('/'))return res.status(400).json({error:'Enter a valid title, message and internal URL.'});
    const sent=await dispatcher.broadcast({title,body:message,url});
    return res.status(200).json({ok:true,sent});
   }
   if(!matches(/^Bearer (\S+)$/.exec(req.headers?.authorization||'')?.[1]))return res.status(401).json({error:'Unauthorized.'});
   if(body.action==='verify_email')return res.status(200).json({ok:true,email:await dispatcher.verifyEmail()});
   return res.status(200).json({ok:true,...await dispatcher.run()});
  }
  catch{console.warn('Notification dispatcher unavailable');return res.status(503).json({error:'Notification delivery is temporarily unavailable.'});}
 };
}
export default createNotificationsHandler();
