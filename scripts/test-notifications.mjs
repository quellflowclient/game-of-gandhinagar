import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createNotificationsHandler} from '../api/notifications.js';
import {createNotificationSounds} from '../src/systems/notification-sounds.js';
import {createNotificationEmailSender} from '../server/notification-email.js';

const oscillators=[],intervals=new Map();let time=100000,serial=0,enabled=true;
class Context{
 state='running';currentTime=0;destination={};
 createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}};}
 createOscillator(){const node={frequency:{},connect(){},disconnect(){node.disconnected=true;},start(at){node.startAt=at;},stop(at){node.stopAt=at;}};oscillators.push(node);return node;}
}
const tones=createNotificationSounds({Context,enabled:()=>enabled,now:()=>time,every:fn=>{intervals.set(++serial,fn);return serial;},cancel:id=>intervals.delete(id)});
tones.message();await Promise.resolve();await Promise.resolve();assert.equal(oscillators.length,2);assert(oscillators.every(o=>o.stopAt<.4));
const call={id:'call',callee:'me',status:'ringing',created_at:new Date(time).toISOString()};
tones.call(call,'me');assert(tones.ringing);assert.equal(intervals.size,1);const firstRing=oscillators.length;
tones.call(call,'me');assert.equal(oscillators.length,firstRing,'Duplicate call updates cannot stack ring loops');
for(const tick of intervals.values())tick();assert(oscillators.length>firstRing,'Incoming calls repeat a longer ring');
enabled=false;tones.muteChanged();const mutedCount=oscillators.length;for(const tick of intervals.values())tick();assert.equal(oscillators.length,mutedCount);
enabled=true;tones.call({...call,status:'accepted'},'me');assert(!tones.ringing);assert.equal(intervals.size,0);assert(oscillators.every(o=>o.disconnected));
tones.call(call,'me');time+=45001;for(const tick of intervals.values())tick();assert(!tones.ringing,'Unanswered calls stop ringing after expiry');

const env={SUPABASE_URL:'https://database.test',SUPABASE_SERVICE_ROLE_KEY:'private',VAPID_PUBLIC_KEY:'public',VAPID_PRIVATE_KEY:'secret',VAPID_SUBJECT:'https://game.test',NOTIFICATION_DISPATCH_SECRET:'x'.repeat(48),SMTP_HOST:'smtp.test',SMTP_USER:'private',SMTP_PASSWORD:'private',SMTP_FROM_EMAIL:'bro@example.test'};
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test',p256dh:'A'.repeat(87),auth:'B'.repeat(22)};
let claimed=false,requests=0;const pushes=[],emails=[],finished=[];
const jobs=[1,2,3,4].map(id=>({id,lease_token:`lease-${id}`}));
const payload=id=>id===4?null:{id,event_key:`message:${id}:5h`,recipient:'real-recipient',kind:id===1?'call':'message',stage:id===3?'email':id===2?'reminder':'immediate',message_id:id,call_id:'call-id',created_at:new Date().toISOString(),email:'recipient@example.test'};
const fetcher=async(url,options={})=>{
 requests++;const body=options.body?JSON.parse(options.body):{};
 if(url.endsWith('/rpc/notification_claim_jobs')){const result=claimed?[]:jobs;claimed=true;return Response.json(result);}
 if(url.endsWith('/rpc/notification_job_payload'))return Response.json(payload(body.job_id));
 if(url.endsWith('/rpc/notification_finish_job')){finished.push(body);return Response.json(null);}
 if(url.includes('/push_subscriptions?')){assert(url.includes('user_id=eq.real-recipient'));return Response.json([sub]);}
 throw Error('Unexpected request');
};
const handler=createNotificationsHandler(env,{fetcher,sendPush:async(sub,payload)=>pushes.push(JSON.parse(payload)),transport:{async verify(){return true;},async sendMail(message){emails.push(message);}}});
async function invoke(authorization='',body={}){let status,data;await handler({method:'POST',headers:{authorization},body},{setHeader(){},status(v){status=v;return this;},json(v){data=v;}});return {status,data};}
assert.equal((await invoke()).status,401);assert.equal(requests,0,'Unauthorized requests cannot dispatch notifications');
const verified=await invoke('Bearer '+env.NOTIFICATION_DISPATCH_SECRET,{action:'verify_email'});assert.equal(verified.data.email.authenticated,true);assert.equal(requests,0,'Credential verification cannot claim or dispatch queued jobs');assert.equal(emails.length,0,'Credential verification never sends email');
const result=await invoke('Bearer '+env.NOTIFICATION_DISPATCH_SECRET,{recipient:'attacker',email:'attacker@example.test'});
assert.equal(result.status,200);assert.deepEqual(result.data,{ok:true,claimed:4,sent:3,cancelled:1,retry:0});
assert.equal(pushes[0].kind,'call');assert.equal(pushes[1].stage,'reminder');assert.equal(emails.length,1);assert.equal(emails[0].to,'recipient@example.test');assert(!emails[0].html.includes('attacker'));assert(!emails[0].html.includes('private message text'));
assert.equal(emails[0].replyTo,'support@beyond-reality.online');assert(emails[0].html.includes('https://www.beyond-reality.online/'));assert(!emails[0].html.includes('vercel.app'));
assert.equal(finished.find(f=>f.job_id===4).outcome,'cancelled','Read/blocked/expired jobs do not deliver');
await invoke('Bearer '+env.NOTIFICATION_DISPATCH_SECRET);assert.equal(emails.length,1,'Completed jobs are not emailed again');
let idempotency,apiMessage;
const apiMail=createNotificationEmailSender({RESEND_API_KEY:'private',NOTIFICATION_FROM_EMAIL:'bro@example.test'},{fetcher:async(url,options)=>{idempotency=options.headers['Idempotency-Key'];apiMessage=JSON.parse(options.body);return Response.json({id:'ok'});}});
await apiMail.send(payload(3));assert.equal(idempotency,'bro-unread-message:3:5h');
assert.equal(apiMessage.reply_to,'support@beyond-reality.online');assert(!('replyTo' in apiMessage),'Resend uses reply_to while SMTP uses replyTo');

const handlers={},shown=[];let task;
vm.runInNewContext(fs.readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self:{location:{origin:'https://game.test'},registration:{showNotification:async(...args)=>shown.push(args)},addEventListener:(type,fn)=>handlers[type]=fn},URL,caches:{},console});
handlers.push({data:{json:()=>({kind:'call',tag:'bro-call:1'})},waitUntil:p=>task=p});await task;assert.equal(shown[0][1].requireInteraction,true);assert.equal(shown[0][1].silent,false);
handlers.push({data:{json:()=>({kind:'message',stage:'reminder',tag:'bro-message:1'})},waitUntil:p=>task=p});await task;assert.equal(shown[1][1].renotify,true);assert(shown[0][1].vibrate.reduce((a,b)=>a+b)>shown[1][1].vibrate.reduce((a,b)=>a+b));
console.log('Notifications PASS: short message chime, repeating/cancellable/muted/expiring call ring, protected dispatcher, real recipients, read cancellation, no duplicate completed emails, SMTP/Resend delivery and phone notification options.');
