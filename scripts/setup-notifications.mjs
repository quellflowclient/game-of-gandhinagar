// Configure the existing BRO projects without printing or committing secrets.
// Requires saved Supabase/Vercel CLI logins and the project's private SMTP setup.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import webpush from 'web-push';
import nodemailer from 'nodemailer';
import {smtpOptions} from '../server/notification-email.js';
import {BRAND} from '../src/brand.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'bro-notifications-'));
const npx=path.join(path.dirname(process.execPath),'node_modules/npm/bin/npx-cli.js');
const ref='wcnbaqxqmtbnmbmjyzfx',project='game-of-gandhinagar',scope='client8';
function parseEnv(text){
 const values={};for(const line of text.split(/\r?\n/)){const m=/^([A-Z_0-9]+)=(.*)$/.exec(line);if(!m)continue;let value=m[2].trim();if(value.startsWith('"')){try{value=JSON.parse(value);}catch{value=value.slice(1,-1);}}else if(value.startsWith("'"))value=value.slice(1,-1);values[m[1]]=value;}return values;
}
function cli(args,input){
 return new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[npx,'--yes',...args],{cwd:temp,windowsHide:true,stdio:['pipe','pipe','pipe']});
  let out='';child.stdout.on('data',chunk=>out+=chunk);child.stderr.resume();
  const timer=setTimeout(()=>{child.kill();reject(Error(`${args[0]} ${args[1]} timed out; no credential values were printed.`));},90000);
  child.on('error',()=>{clearTimeout(timer);reject(Error('Could not start CLI.'));});
  child.on('close',code=>{clearTimeout(timer);code===0?resolve(out):reject(Error(`${args[0]} ${args[1]} failed; CLI output was withheld to protect credentials.`));});
  child.stdin.end(input||'');
 });
}
async function sql(source,name){const file=path.join(temp,name+'.sql');fs.writeFileSync(file,source,{mode:0o600});return cli(['supabase','db','query',`--remote=${ref}`,'--file',file,'--yes']);}
const literal=value=>"'"+String(value).replaceAll("'","''")+"'";
try{
 const envFile=path.join(temp,'production.env');
 await cli(['vercel','env','pull',envFile,'--environment','production','--project',project,'--scope',scope,'--yes']);
 const remote=parseEnv(fs.readFileSync(envFile,'utf8'));
 fs.unlinkSync(envFile);
 const localFile=path.join(root,'.env'),local=fs.existsSync(localFile)?parseEnv(fs.readFileSync(localFile,'utf8')):{};
 const values={};
 if(!remote.SUPABASE_SERVICE_ROLE_KEY){
  const keys=JSON.parse(await cli(['supabase','projects','api-keys',`--remote=${ref}`,'--reveal','--output-format','json']));
  const strings=[];const collect=value=>{if(typeof value==='string')strings.push(value);else if(value&&typeof value==='object')Object.values(value).forEach(collect);};collect(keys);
  values.SUPABASE_SERVICE_ROLE_KEY=strings.find(value=>{try{return JSON.parse(Buffer.from(value.split('.')[1],'base64url')).role==='service_role';}catch{return false;}})||strings.find(value=>value.startsWith('sb_secret_')&&!value.includes('...'));
  if(!values.SUPABASE_SERVICE_ROLE_KEY)throw Error('Existing server key was unavailable.');
 }
 if(!remote.VAPID_PUBLIC_KEY||!remote.VAPID_PRIVATE_KEY){
  if(remote.VAPID_PUBLIC_KEY||remote.VAPID_PRIVATE_KEY)throw Error('Incomplete existing VAPID pair; refusing to rotate subscribed devices.');
  const pair=webpush.generateVAPIDKeys();values.VAPID_PUBLIC_KEY=pair.publicKey;values.VAPID_PRIVATE_KEY=pair.privateKey;
 }
 if(!remote.VAPID_SUBJECT)values.VAPID_SUBJECT=BRAND.siteURL;
 // Sensitive exports are placeholders. Preserve the existing Vault credential
 // rather than copying a placeholder over the working shared secret.
 const protectedDispatch=remote.NOTIFICATION_DISPATCH_SECRET==='[SENSITIVE]';
 const dispatchSecret=protectedDispatch?null:remote.NOTIFICATION_DISPATCH_SECRET||randomBytes(32).toString('hex');
 if(protectedDispatch)await sql("do $check$ begin if not exists(select 1 from vault.secrets where name='bro_notification_dispatch_secret') then raise exception 'Protected Vercel credential has no matching Vault entry; refusing to rotate it.'; end if; end $check$;",'notification-preflight');
 if(!remote.NOTIFICATION_DISPATCH_SECRET)values.NOTIFICATION_DISPATCH_SECRET=dispatchSecret;
 if(!remote.RESEND_API_KEY){
  const smtp={};for(const key of ['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM_EMAIL']){smtp[key]=remote[key]||local[key];if(!remote[key]&&smtp[key])values[key]=smtp[key];}
  if(!smtp.SMTP_HOST||!smtp.SMTP_USER||!smtp.SMTP_PASSWORD||!smtp.SMTP_FROM_EMAIL)throw Error('A working SMTP account is required before enabling the 5-hour email reminder.');
  if(Object.values(smtp).includes('[SENSITIVE]'))console.log('Existing protected SMTP values preserved; use the authenticated verify_email server action to verify without sending email.');
  else{
   const mailer=nodemailer.createTransport(smtpOptions(smtp));
   try{await mailer.verify();}catch{throw Error('SMTP login verification failed. No email was sent.');}finally{mailer.close();}
   console.log('SMTP login verified; no email sent.');
  }
 }
 await sql(fs.readFileSync(path.join(root,'supabase/push.sql'),'utf8')+'\n'+fs.readFileSync(path.join(root,'supabase/notifications.sql'),'utf8'),'notification-schema');
 console.log('Supabase notification schema and minute schedule applied.');
 const entries=Object.entries(values);
 for(let i=0;i<entries.length;i+=3)await Promise.all(entries.slice(i,i+3).map(async([name,value])=>{
  await cli(['vercel','env','add',name,'--environment','production','--project',project,'--scope',scope,'--sensitive','--yes'],value);
  console.log(`Configured ${name} securely.`);
 }));
 await sql(`do $vault$ declare saved_id uuid; begin
  select id into saved_id from vault.secrets where name='bro_notification_dispatch_secret' limit 1;
  ${protectedDispatch?"if saved_id is null then raise exception 'Protected Vercel credential has no matching Vault entry.'; end if;":`if saved_id is null then perform vault.create_secret(${literal(dispatchSecret)},'bro_notification_dispatch_secret'); else perform vault.update_secret(saved_id,${literal(dispatchSecret)}); end if;`}
  select id into saved_id from vault.secrets where name='bro_notification_dispatch_url' limit 1;
  if saved_id is null then perform vault.create_secret('${BRAND.siteURL}/api/notifications','bro_notification_dispatch_url'); else perform vault.update_secret(saved_id,'${BRAND.siteURL}/api/notifications'); end if;
 end $vault$; select true as notification_dispatch_configured;`,'notification-vault');
 console.log('Supabase Vault connected to the production dispatcher. Deploy the application to activate the new server route.');
}finally{
 const resolved=fs.realpathSync(temp),prefix=fs.realpathSync(os.tmpdir())+path.sep;
 if(!resolved.startsWith(prefix)||!path.basename(resolved).startsWith('bro-notifications-'))throw Error('Refusing cleanup outside the verified temporary task directory.');
 try{fs.rmSync(resolved,{recursive:true,force:true,maxRetries:10,retryDelay:300});}catch{console.warn('Temporary folder remains locked; the private environment export was already removed.');}
}
