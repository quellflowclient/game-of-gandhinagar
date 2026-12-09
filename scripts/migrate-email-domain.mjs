// Inspect or migrate BRO's configured email domain. Secrets stay in memory/temp.
// Run without flags to inspect; --apply updates the existing hosted projects.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import dns from 'node:dns/promises';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import nodemailer from 'nodemailer';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'bro-email-domain-'));
const npmEntry=path.join(path.dirname(process.execPath),'node_modules/npm/bin/npx-cli.js');
const domain='beyond-reality.online',site=`https://www.${domain}`,sender=`no-reply@${domain}`;
const project='game-of-gandhinagar',scope='client8',ref='wcnbaqxqmtbnmbmjyzfx';
function parseEnv(source){const values={};for(const line of source.split(/\r?\n/)){const m=/^([A-Z_0-9]+)=(.*)$/.exec(line);if(!m)continue;let value=m[2].trim();if(value.startsWith('"')){try{value=JSON.parse(value);}catch{value=value.slice(1,-1);}}else if(value.startsWith("'"))value=value.slice(1,-1);values[m[1]]=value;}return values;}
function cli(args,{input='',env={}}={}){return new Promise((resolve,reject)=>{
 const child=spawn(process.execPath,[npmEntry,'--yes',...args],{cwd:temporary,windowsHide:true,env:{...process.env,...env},stdio:['pipe','pipe','pipe']});let output='';
 child.stdout.on('data',chunk=>output+=chunk);child.stderr.resume();
 const timer=setTimeout(()=>{child.kill();reject(Error('CLI timed out. Credential output withheld.'));},120000);
 child.on('error',()=>{clearTimeout(timer);reject(Error('Could not start CLI.'));});
 child.on('close',code=>{clearTimeout(timer);code===0?resolve(output):reject(Error(`${args.slice(0,3).join(' ')} failed. Credential output withheld.`));});child.stdin.end(input);
});}
try{
 const file=path.join(temporary,'production.env');
 await cli(['vercel','env','pull',file,'--environment','production','--project',project,'--scope',scope,'--yes']);
 const remote=parseEnv(fs.readFileSync(file,'utf8'));
 fs.unlinkSync(file);
 const check=(value,expected)=>value==='[SENSITIVE]'?'protected':!value?'missing':value===expected?'matches':'differs';
 console.log(JSON.stringify({production:{apiKeyPresent:!!remote.RESEND_API_KEY,smtpPasswordPresent:!!remote.SMTP_PASSWORD,smtpHost:check(remote.SMTP_HOST,'smtp.resend.com'),smtpPort:check(remote.SMTP_PORT,'465'),smtpUser:check(remote.SMTP_USER,'resend'),smtpFrom:check(remote.SMTP_FROM_EMAIL,sender),notificationFrom:check(remote.NOTIFICATION_FROM_EMAIL,sender)}}));
 const candidates=[...new Set([remote.RESEND_API_KEY,remote.SMTP_HOST==='smtp.resend.com'?remote.SMTP_PASSWORD:null].filter(key=>key?.startsWith('re_')))];
 let sendingKey;
 for(const key of candidates){const transport=nodemailer.createTransport({host:'smtp.resend.com',port:465,secure:true,auth:{user:'resend',pass:key},connectionTimeout:8000,greetingTimeout:8000,socketTimeout:10000,logger:false,debug:false});try{await transport.verify();sendingKey=key;break;}catch{}finally{transport.close();}}
 const protectedKey=remote.RESEND_API_KEY==='[SENSITIVE]'||remote.SMTP_PASSWORD==='[SENSITIVE]';
 if(!sendingKey&&!protectedKey)throw Error('No working Resend sending key was found in Production. No email was sent.');
 console.log(sendingKey?'Resend SMTP authentication verified. No email sent.':'Vercel protects the saved key from export. The deployed server will verify it without revealing it.');
 let receiving=[];try{receiving=await dns.resolveMx(domain);}catch{}
 console.log(JSON.stringify({receivingMX:receiving,receivingConfigured:receiving.some(record=>record.exchange&&record.exchange!=='.')}));
 if(sendingKey){
 const response=await fetch('https://api.resend.com/domains',{headers:{Authorization:`Bearer ${sendingKey}`,'User-Agent':'BRO-email-domain-setup/1.0'},signal:AbortSignal.timeout(10000)});
 if(response.ok){
  const data=await response.json(),match=data.data?.find(item=>item.name===domain);
  if(!match)throw Error('The configured key belongs to an account without the new domain.');
  const detail=await fetch(`https://api.resend.com/domains/${match.id}`,{headers:{Authorization:`Bearer ${sendingKey}`,'User-Agent':'BRO-email-domain-setup/1.0'},signal:AbortSignal.timeout(10000)});
  if(detail.ok){const info=await detail.json();console.log(JSON.stringify({resendDomain:{name:info.name,status:info.status,capabilities:info.capabilities,records:info.records?.map(record=>({type:record.type,name:record.name,status:record.status,record:record.record}))}}));if(info.status!=='verified')throw Error('Resend domain is not verified for sending yet.');}
 }else{const error=await response.json().catch(()=>({}));console.log(JSON.stringify({domainLookupStatus:response.status,reason:error.name||'no_domain_read_permission'}));if(![401,403].includes(response.status))throw Error('Could not verify the Resend account configuration.');}
 }
 if(!process.argv.includes('--apply'))process.exitCode=0;
 else{
  const changes={NOTIFICATION_FROM_EMAIL:sender,SMTP_HOST:'smtp.resend.com',SMTP_PORT:'465',SMTP_USER:'resend',SMTP_FROM_EMAIL:sender,VAPID_SUBJECT:site,...(sendingKey?{RESEND_API_KEY:sendingKey,SMTP_PASSWORD:sendingKey}:{})};
  const entries=Object.entries(changes).filter(([name,value])=>remote[name]!==value);
  for(let i=0;i<entries.length;i+=3)await Promise.all(entries.slice(i,i+3).map(async([name,value])=>{await cli(['vercel','env','add',name,'--environment','production','--project',project,'--scope',scope,'--sensitive','--force','--yes'],{input:value});console.log(`Updated ${name} securely.`);}));
  fs.mkdirSync(path.join(temporary,'supabase'),{recursive:true});
  fs.copyFileSync(path.join(root,'supabase/email-production.toml'),path.join(temporary,'supabase/config.toml'));
  fs.cpSync(path.join(root,'supabase/templates'),path.join(temporary,'supabase/templates'),{recursive:true});
  const secretEnv=sendingKey?{BRO_AUTH_SMTP_PASSWORD:sendingKey}:{};
  await cli(['supabase','config','validate','--workdir',temporary],{env:secretEnv});
  const diff=await cli(['supabase','config','diff',`--remote=${ref}`,'--workdir',temporary,'--output-format','json'],{env:secretEnv});
  const compared=JSON.parse(diff);
  const changesToPush=compared.changes?.filter(change=>change.declared)||[];
  console.log(JSON.stringify({reviewedAuthPaths:changesToPush.map(change=>change.path.join('.'))}));
  if(changesToPush.some(change=>!['auth.site_url','auth.additional_redirect_urls','auth.email.smtp.admin_email','auth.email.smtp.sender_name'].includes(change.path.join('.'))&&!change.path.join('.').startsWith('auth.email.template.')))throw Error('Unexpected hosted config change; refusing migration.');
  const pushed=await cli(['supabase','config','push',`--remote=${ref}`,'--workdir',temporary,'--yes'],{env:secretEnv});
  const last=pushed.trim().split(/\r?\n/).findLast(line=>line.startsWith('{'));
  if(last){const result=JSON.parse(last);console.log(JSON.stringify({supabase:result.message,unencodable:result.unencodable,unsupported:result.unsupported}));if(result.unencodable?.length||result.unsupported?.length)throw Error('Some hosted properties could not be updated.');}
  const sql=path.join(temporary,'dispatch-domain.sql');
  fs.writeFileSync(sql,`do $migration$ declare saved_id uuid; begin select id into saved_id from vault.secrets where name='bro_notification_dispatch_url' limit 1; if saved_id is null then perform vault.create_secret('${site}/api/notifications','bro_notification_dispatch_url'); else perform vault.update_secret(saved_id,'${site}/api/notifications'); end if; end $migration$; select true as dispatcher_domain_updated;`,{mode:0o600});
  await cli(['supabase','db','query',`--remote=${ref}`,'--file',sql,'--yes']);
  console.log('Supabase sender, auth URLs, templates and dispatcher domain updated. Deploy the application for contact and notification-email changes.');
 }
}finally{
 const resolved=fs.realpathSync(temporary),prefix=fs.realpathSync(os.tmpdir())+path.sep;
 if(!resolved.startsWith(prefix)||!path.basename(resolved).startsWith('bro-email-domain-'))throw Error('Refusing cleanup outside the verified temporary directory.');
 try{fs.rmSync(resolved,{recursive:true,force:true,maxRetries:10,retryDelay:300});}catch{console.warn('Temporary folder remains locked; the private environment export was already removed.');}
}
