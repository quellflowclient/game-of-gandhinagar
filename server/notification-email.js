import nodemailer from 'nodemailer';
import {BRAND} from '../src/brand.js';

const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function unreadMessageEmail(job){
 const site=BRAND.siteURL;
 const name=String(job.sender_name||'Someone').slice(0,80),safeName=escapeHTML(name);
 const delay=Math.max(1,Math.round(Number(job.email_delay_minutes||300)/60));
 return {
  to:job.email,subject:`${name} is waiting for your reply on BRO`,
  replyTo:BRAND.emails.support,
  text:`${name} sent you a private message that has been unread for about ${delay} hours.\n\nOpen BRO to reply: ${site}/?app=1&inbox=chats\n\nNeed help? ${BRAND.emails.support}\n\nTurn off these emails in Profile → Visibility → Email alerts.`,
  html:`<!doctype html><html lang="en"><body style="margin:0;background:#f5f1e3;font-family:Arial,Helvetica,sans-serif;color:#1b3226"><table role="presentation" width="100%"><tr><td align="center" style="padding:28px 16px"><table role="presentation" width="100%" style="max-width:560px;background:#fffdf8;border:1px solid #e1d8c5;border-radius:20px"><tr><td align="center" style="padding:24px;background:#071722;border-bottom:4px solid #e9c98a"><img src="${site}/art/bro-logo.png" alt="BRO — Beyond Reality Online" width="260" style="display:block;width:260px;max-width:100%;height:auto"></td></tr><tr><td style="padding:28px 24px"><h1 style="font-size:26px;line-height:34px;margin:0 0 16px">${safeName} is waiting for your reply</h1><p style="font-size:15px;line-height:24px">A private BRO message has been unread for about ${delay} hours. Open the city and catch up.</p><p style="margin:24px 0"><a href="${site}/?app=1&amp;inbox=chats" style="display:inline-block;background:#e9c98a;color:#1b3226;padding:16px 24px;border-radius:10px;text-decoration:none;font-weight:bold">Open the conversation</a></p><p style="font-size:12px;line-height:20px;color:#5e6f65">Turn off these emails in Profile → Visibility → Email alerts.</p><p style="font-size:12px;line-height:20px">Need help? <a href="mailto:${BRAND.emails.support}" style="color:#174b38">${BRAND.emails.support}</a></p><p style="font-size:12px"><a href="${site}/" style="color:#174b38">BRO · Beyond Reality Online</a></p></td></tr></table></td></tr></table></body></html>`
 };
}
export function smtpOptions(env){
 const port=Number(env.SMTP_PORT)||587;
 return {host:env.SMTP_HOST,port,secure:port===465,requireTLS:port!==465,auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD},connectionTimeout:8000,greetingTimeout:8000,socketTimeout:10000,disableFileAccess:true,disableUrlAccess:true,logger:false,debug:false};
}
export function createNotificationEmailSender(env=process.env,{fetcher=fetch,transport}={}){
 const from=env.NOTIFICATION_FROM_EMAIL||env.SMTP_FROM_EMAIL;
 const api=!!(env.RESEND_API_KEY&&from),smtp=!!(env.SMTP_HOST&&env.SMTP_USER&&env.SMTP_PASSWORD&&from);
 let mailer=transport;
 return {
  configured:api||smtp,
  async verify(){
   if(!api&&!smtp)throw Error('email_not_configured');
   const checker=transport||nodemailer.createTransport(api?{...smtpOptions({SMTP_HOST:'smtp.resend.com',SMTP_PORT:465,SMTP_USER:'resend',SMTP_PASSWORD:env.RESEND_API_KEY})}:smtpOptions(env));
   try{await checker.verify();return {authenticated:true,from,replyTo:BRAND.emails.support,automatedSenderMatches:from===BRAND.emails.automated};}
   finally{if(!transport)checker.close();}
  },
  async send(job){
   if(!api&&!smtp)throw Error('email_not_configured');
   const message=unreadMessageEmail(job);
   if(api){
    const {replyTo,...content}=message;
    const response=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','User-Agent':'BRO-notifications/1.0','Idempotency-Key':`bro-unread-${job.event_key}`},body:JSON.stringify({...content,reply_to:replyTo,from:`${BRAND.name} <${from}>`,to:[message.to]}),signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error('email_delivery_'+response.status);
   }else{
    mailer??=nodemailer.createTransport(smtpOptions(env));
    try{await mailer.sendMail({...message,from:{name:BRAND.name,address:from},messageId:`<bro-unread-${job.event_key.replace(/[^a-zA-Z0-9-]/g,'-')}@${BRAND.domain}>`,...(env.SMTP_HOST==='smtp.resend.com'?{headers:{'Resend-Idempotency-Key':`bro-unread-${job.event_key}`}}:{})});}
    catch{throw Error('email_delivery_smtp');}
   }
  }
 };
}
