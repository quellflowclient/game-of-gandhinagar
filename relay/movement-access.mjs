import {PUBLIC_SUPABASE_PROJECT} from '../src/backend/project.js';
import {movementPose} from '../src/systems/movement-protocol.js';
import {UUID} from './access.mjs';
export function createMovementAccess(env=process.env,fetcher=fetch){
 const url=env.SUPABASE_URL||env.VITE_SUPABASE_URL||PUBLIC_SUPABASE_PROJECT.url;
 const key=env.SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_PUBLISHABLE_KEY||PUBLIC_SUPABASE_PROJECT.publishableKey;
 return async message=>{
  const pose=movementPose(message?.pose),token=message?.token;
  if(!pose||typeof token!=='string'||!token||token.length>8192)throw Error('Sign in first');
  const headers={apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'};
  async function request(path,body){
   const r=await fetcher(url+path,{headers,method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(7000)});
   const value=await r.json();if(!r.ok)throw Object.assign(Error('Multiplayer unavailable'),value);return value;
  }
  const user=await request('/auth/v1/user');
  if(!UUID.test(user.id||'')||!user.email_confirmed_at)throw Error('Verify email');
  const own=await request('/rest/v1/public_profiles?select=id,resident_no,name,role,open_to,look,skin&id=eq.'+encodeURIComponent(user.id)+'&limit=1');
  if(!own[0]?.name||own[0].id!==user.id)throw Error('Visible profile required');
  let data;
  try{data=await request('/rest/v1/rpc/online_players_near',{pp:pose.place,px:pose.x,pz:pose.z});}
  catch(e){if(!/PGRST202|does not exist|Could not find/i.test((e.code||'')+' '+e.message))throw e;
   data={players:await request('/rest/v1/rpc/online_players',{})};}
  const profile=own[0];
  return {userId:user.id.toLowerCase(),profile:{userId:user.id.toLowerCase(),residentNo:profile.resident_no,name:profile.name,role:profile.role,openTo:profile.open_to,look:profile.look,skin:profile.skin},
   allowed:new Map((data?.players||[]).filter(p=>UUID.test(p.userId||'')).map(p=>[p.userId.toLowerCase(),p])),pose};
 };
}
