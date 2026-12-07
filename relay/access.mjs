import {PUBLIC_SUPABASE_PROJECT} from '../src/backend/project.js';
import {MARKET_SHOPS,marketSeatPlan} from '../src/world/sites/ldrp-market-layout.js';
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const circles=new Map();
for(const shop of MARKET_SHOPS)for(const seat of marketSeatPlan(shop))
  circles.set(shop.id+'-seat-'+seat.n,'table-'+(seat.circle||seat.group));
const denied=()=>Object.assign(new Error('Voice access denied.'),{status:403});
export function createAccess(env=process.env,fetcher=fetch){
  const url=env.SUPABASE_URL||env.VITE_SUPABASE_URL||PUBLIC_SUPABASE_PROJECT.url;
  const key=env.SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_PUBLISHABLE_KEY||PUBLIC_SUPABASE_PROJECT.publishableKey;
  return async function authorize(message){
    const {token,kind,id}=message||{};
    if(typeof token!=='string'||token.length>8192||!token||!['call','table'].includes(kind)||
      typeof id!=='string'||id.length>100||(kind==='call'&&!UUID.test(id)))throw denied();
    const headers={apikey:key,Authorization:'Bearer '+token};
    async function get(path){
      const r=await fetcher(url+path,{headers,signal:AbortSignal.timeout(7000)});
      if(!r.ok)throw denied();return r.json();
    }
    const user=await get('/auth/v1/user');
    if(!UUID.test(user.id||'')||!user.email_confirmed_at)throw denied();
    let allowed;
    if(kind==='call'){
      const rows=await get('/rest/v1/voice_calls?select=id,caller,callee,status,updated_at&id=eq.'+encodeURIComponent(id)+'&limit=1');
      const c=rows?.[0];
      if(!c||c.status!=='accepted'||![c.caller,c.callee].includes(user.id)||
        !(Date.parse(c.updated_at)>Date.now()-65000)||!UUID.test(c.caller)||!UUID.test(c.callee))throw denied();
      allowed=[c.caller.toLowerCase(),c.callee.toLowerCase()];
    }else{
      const rows=await get('/rest/v1/city_seats?select=id,owner,mode,expires,moved&owner=eq.'+
        encodeURIComponent(user.id)+'&mode=eq.sit&limit=1');
      const seat=rows?.[0];
      if(!seat||seat.owner!==user.id||seat.mode!=='sit'||!(Date.parse(seat.expires)>Date.now())||
        seat.moved||circles.get(seat.id)!==id)throw denied();
    }
    return {userId:user.id.toLowerCase(),scope:kind+':'+id.toLowerCase(),allowed};
  };
}
