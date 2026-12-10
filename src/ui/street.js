import {CONTENT,message} from '../systems/game-content.js';
import {stallAvailability,istWeekday} from '../data/stall-hours.js';
import {h,toast,openPanel,closePanel} from './dom.js';
import {createSeatState,createStreetService,atStallCounter} from '../systems/street-service.js';
import {CHARACTERS} from '../data/content.js';

export function createStreetLife(app,market) {
  const player=app.player,guestId=`guest-${crypto.randomUUID?.()||[...crypto.getRandomValues(new Uint32Array(4))].join('-')}`,seats=createSeatState(market.seats);
  let me=guestId,remoteBusy=false,seatPending=false,remoteLast=0,voiceSeatId=null;
  const onlineMode=()=>!!(app.session&&app.backend.tableAction);
  async function syncRemote(){
    if(!onlineMode()||remoteBusy)return;remoteBusy=true;const user=app.session.userId;
    try{const rows=await app.backend.listSeats();if(app.session?.userId!==user)return;
      for(const r of rows){const s=seats.get(r.id);if(!s)continue;const active=r.owner&&Date.parse(r.expires)>Date.now();Object.assign(s,{x:r.x,z:r.z,yaw:r.yaw,group:r.group_name,permission:r.permission,occupant:active&&r.mode==='sit'?r.owner:r.native_occupant,carriedBy:active&&r.mode==='carry'?r.owner:null});}
      if(player.sitting&&seats.get(player.sitting)&&seats.get(player.sitting).occupant!==me){
        // A table-call member stays seated while a realtime seat refresh catches
        // up. The voice room renews the same seat every few seconds.
        if(app.voiceRoom?.room&&voiceSeatId===player.sitting)seats.get(player.sitting).occupant=me;
        else player.stand();
      }
      if(carried&&seats.get(carried)?.carriedBy!==me){carried=null;player.setCarrying(false);}
      market.furnitureChanged();
    }catch(e){console.warn('Shared tables:',e.message);}finally{remoteBusy=false;}
  }
  const strip=h('div',{class:'street-actions',hidden:true,'aria-label':'Nearby street actions'});document.body.append(strip);
  let elapsed=0,closest=null,carried=null,lastKey='',lastHeartbeat=0,lastRunKey='';
  const storageKey='kh5-sitting-tables-v4';
  function readShared(){try{return JSON.parse(localStorage.getItem(storageKey)||'{}');}catch{return {};}}
  function syncShared(shared=readShared()) {
    for(const [id,v] of Object.entries(shared)) {
      const seat=seats.get(id);if(!seat)continue;
      if(v.expires&&v.expires<Date.now()){v.occupant=null;v.carriedBy=null;v.owner=null;}
      Object.assign(seat,v);
    }
    if(player.sitting&&seats.get(player.sitting)&&seats.get(player.sitting).occupant!==me){
      if(app.voiceRoom?.room&&voiceSeatId===player.sitting)seats.get(player.sitting).occupant=me;
      else{player.stand();toast('Yeh table ab occupied hai. Doosri khaali table choose karo.');}
    }
  }
  async function changeSeat(id,action,verb) {
    const current=seats.get(id);
    if(['sit','carry'].includes(verb)&&Math.hypot(player.position.x-current.x,player.position.z-current.z)>2.5)return toast('Table ke paas aao.');
    if(onlineMode()){
      if(seatPending)return{error:'Table update ho rahi hai.'};seatPending=true;
      const s=seats.get(id),before={...s},result=action();
      try{if(result?.error){toast(result.error);return result;}
        await app.backend.tableAction(id,verb,{x:s.x,z:s.z,yaw:s.yaw});market.furnitureChanged();return result;
      }catch(e){Object.assign(s,before);toast(e.message);return{error:e.message};}finally{seatPending=false;syncRemote();}
    }
    const run=()=>{
      const shared=readShared();syncShared(shared);
      const result=action();if(result?.error){toast(result.error,'info');return result;}
      const s=seats.get(id);shared[id]={x:s.x,z:s.z,yaw:s.yaw,group:s.group,occupant:s.occupant,carriedBy:s.carriedBy,owner:s.occupant===me||s.carriedBy===me?me:null,expires:s.occupant===me||s.carriedBy===me?Date.now()+30000:0};market.furnitureChanged();
      try{localStorage.setItem(storageKey,JSON.stringify(shared));}catch{}
      return result;
    };
    return navigator.locks?navigator.locks.request('kh5-furniture',run):run();
  }
  window.addEventListener('storage',e=>{if(e.key===storageKey&&!onlineMode())syncShared();});
  window.addEventListener('pagehide',()=>{const shared=readShared();for(const v of Object.values(shared))if(v.owner===me){v.occupant=null;v.carriedBy=null;v.owner=null;}try{localStorage.setItem(storageKey,JSON.stringify(shared));}catch{}});
  const business=s=>stallAvailability(s,app.clock.hour(),istWeekday());
  const service=createStreetService({isOpen:s=>business(s).open,now:()=>elapsed,position:()=>player.position,spend:n=>app.progress.spend(n),onEat:item=>player.eat(item),onChange:meal=>{
    if(!meal)return;
    const dialogueKey={approaching:'approaching','taking-order':'takingOrder',cooking:'cooking',delivering:'delivering',eating:'eating','bill-due':'billDue',paid:'paid'}[meal.phase];
    const line=message(CONTENT.dialogues.stall[dialogueKey],{caller:meal.shop.caller,price:meal.price});
    if(line)toast(line,'info',4500);
    if(meal.phase==='taking-order')openMenu(meal.shop);
    if(meal.phase==='paid'){player.pay();app.progress.track('buy',{item:meal.item,place:'ldrp'});market.react(meal.shop.id,true);}
  }});
  market.bind(service,seats);
  function openMenu(shop) {
    const status=business(shop);
    if(!status.open&&(!service.meal||service.meal.shop.id!==shop.id||['paid','approaching','taking-order'].includes(service.meal.phase)))return openPanel(shop.name,h('div',{},h('p',{class:'stall-closed-note'},status.text),h('p',{class:'muted small'},`Hours: ${status.hours} · IST`)));
    if(['car','auto'].includes(player.vehicle))return toast('Pehle gaadi se utro, phir order do.');
    const atShopTable=player.sitting&&seats.get(player.sitting)?.shopId===shop.id;
    if((!service.meal||service.meal.phase==='paid')&&!atStallCounter(shop,player.position)&&!atShopTable)return toast('Order ke liye stall ke counter ya table ke paas aao.');
    const meal=service.meal;
    const content=h('div',{class:'street-menu'},h('p',{class:'muted small'},`${shop.staff}. Game characters and sample prices. Wallet ₹${app.progress.state.coins} play money; pay after eating.`));
    content.prepend(h("p",{class:"stall-hours"},`${status.text} · ${status.hours} · IST`));
    if(!meal||meal.phase==='paid') {
      content.append(h('p',{},'Paas baitho ya khade raho, naam se bulao. Woh aake tumhara order lenge.'),h('button',{class:'btn primary',onclick:()=>{const r=service.call(shop);if(r.error)return toast(r.error);player.wave();const gender=CHARACTERS.female.some(c=>c.id===app.me?.look)?'female':'male';app.sound.say(shop.callText||shop.caller,'hi-IN',CONTENT.voices[gender]);closePanel();}},`Call ${shop.callText||shop.caller}`));
    } else if(meal.shop.id!==shop.id)content.append(h('p',{},`Pehle ${meal.shop.name} ka current order aur bill finish karo.`));
    else if(meal.phase==='taking-order') {
      for(const [item,price] of shop.items)content.append(h('button',{class:'street-menu-item',onclick:()=>{const r=service.order(item,app.progress.state.coins);if(r.error)return toast(r.error);closePanel();}},h('span',{},item),h('b',{},`₹${price}`)));
      if(shop.whisper)content.append(h('button',{class:'btn',onclick:()=>{const r=service.order('Soda bottle',app.progress.state.coins);if(r.error)return toast(r.error);toast(CONTENT.dialogues.stall.natu);closePanel();}},'Dheere se bolo: Natu, soda bottle chahiye'));
    } else {
      content.append(h('p',{},`${meal.item||'Tumhara order'} · ${({'approaching':'Staff aa rahe hain','cooking':'Kitchen mein ban raha hai','delivering':'Khana lekar aa rahe hain','eating':'Aaraam se khao','bill-due':'Khana ho gaya, bill dena hai'})[meal.phase]||meal.phase}`));
      if(meal.phase==='bill-due')content.append(h('button',{class:'btn primary',onclick:()=>{const r=service.pay();if(r.error)return toast(r.error);closePanel();}},`₹${meal.price} bill pay karo`));
      if(['approaching','taking-order'].includes(meal.phase))content.append(h('button',{class:'btn',onclick:()=>{service.cancelCall();closePanel();}},'Abhi nahi, shukriya'));
    }
    openPanel(`${shop.emoji} ${shop.name}`,content);
  }
  function seatMenu(seat) {
    if(['car','auto'].includes(player.vehicle))return toast('Pehle gaadi se utro.');
    const body=h('div',{},h('p',{},seat.occupant?'Is chhoti table par koi baitha hai.':seat.group?'Yeh table paas wale group ke saath hai. Le jaane se pehle poochna.':'Khaali chhoti table. Ek person baith sakta hai.'));
    if(!seat.occupant&&!seat.carriedBy) {
      if(!seat.group||seat.permission===me)body.append(h('button',{class:'btn primary',onclick:async()=>{const p=player.position,d=Math.hypot(p.x-seat.x,p.z-seat.z);if(d>0.85){const target={x:seat.x+(p.x-seat.x)/d*0.85,y:p.y,z:seat.z+(p.z-seat.z)/d*0.85};if(!app.world.navigation.canTravel(p,target))return toast('Table ke paas khule raste se aao.');}const r=await changeSeat(seat.id,()=>seats.sit(seat.id,me),'sit');if(r?.ok){player.sit(r.seat);closePanel();}}},'Baitho'));
      if(seat.group&&seat.permission!==me)body.append(h('button',{class:'btn',onclick:async()=>{try{if(onlineMode())await app.backend.tableAction(seat.id,'ask');const answer=seats.ask(seat.id,me);market.react(seat.shopId,!!answer.ok);toast(`Tum: ${CONTENT.dialogues.seating.ask}  Group: ${answer.answer||answer.error}`,'info',6000);if(answer.ok)seatMenu(seat);}catch(e){toast(e.message);}}},'Group se poochho: Table khaali hai?'));
      else body.append(h('button',{class:'btn',onclick:async()=>{const r=await changeSeat(seat.id,()=>seats.carry(seat.id,me),'carry');if(r?.ok){carried=seat.id;player.setCarrying(true);closePanel();}}},'Table uthao'));
    }
    openPanel('Chhoti table',body);
  }
  function groupCallPeople(seat,onlySeated=false) {
    const p=player.position,near=app.backend.presenceList().filter(m=>m.userId&&m.userId!==me&&m.name&&m.x!=null&&Math.hypot(m.x-seat.x,m.z-seat.z)<18);
    const seatedIds=new Set(seats.all().filter(s=>s.circle===seat.circle&&s.occupant&&s.occupant!==me).map(s=>s.occupant));
    const rows=new Map(near.map(m=>[m.userId,m]));
    for(const id of seatedIds){if(!rows.has(id)){const m=app.backend.presenceList().find(x=>x.userId===id);if(m)rows.set(id,m);}}
    return [...rows.values()].filter(m=>!onlySeated||seatedIds.has(m.userId)).sort((a,b)=>Math.hypot(a.x-seat.x,a.z-seat.z)-Math.hypot(b.x-seat.x,b.z-seat.z));
  }
  function openGroupCallPanel(seat) {
    const owner=app.voiceRoom?.isOwner,people=groupCallPeople(seat,!owner);
    const title=owner?'Invite nearby people':'Request to join the table call';
    const body=h('div',{class:'group-call-panel'},
      h('p',{class:'muted'},owner?'You started this table call. Invite only people sitting or standing nearby.':'The table host decides who joins. Send a request and wait for approval.'),
      people.length?people.map(person=>h('div',{class:'person-row static'},h('div',{class:'grow'},h('b',{},person.name),h('div',{class:'muted small'},`${Math.round(Math.hypot(person.x-seat.x,person.z-seat.z))} m away`)),h('button',{type:'button',class:'btn sm',onclick:async()=>{try{if(owner){await app.voiceRoom.invite(person.userId,`${market.shops.find(s=>s.id===seat.shopId)?.name||'Tapri'} table`);toast(`Invite sent to ${person.name}.`);}else{await app.voiceRoom.requestJoin(person.userId,`${market.shops.find(s=>s.id===seat.shopId)?.name||'Tapri'} table`);toast(`Join request sent to ${person.name}.`);}}catch(e){toast(e.message,'bad');}}},owner?'Invite':'Request'))):h('p',{class:'muted'},'No nearby signed-in players found. Ask them to come near this table first.'));
    openPanel(title,body,{wide:true});
  }
  function drop() {
    const x=player.position.x+Math.sin(player.heading)*1.2,z=player.position.z+Math.cos(player.heading)*1.2;
    if(!market.canDrop(x,z)||seats.all().some(s=>s.id!==carried&&!s.carriedBy&&Math.hypot(s.x-x,s.z-z)<.9))return toast('Path, road, doorway ya doosri table ke upar nahi. Baithne ki jagah par rakho.');
    changeSeat(carried,()=>seats.drop(carried,me,x,z,player.heading),'drop').then(r=>{if(r?.ok){player.setCarrying(false);carried=null;}});
  }
  function stand(){const id=player.sitting;if(!id)return;if(app.voiceRoom?.room&&voiceSeatId===id)return toast('Pehle table voice se leave karo, phir utho.','info');changeSeat(id,()=>({ok:seats.stand(id,me)}),'stand').then(r=>{if(r?.ok){voiceSeatId=null;player.stand();}});}
  async function releaseCarried(){if(!carried)return true;const id=carried,r=await changeSeat(id,()=>{const s=seats.get(id);s.carriedBy=null;return{ok:true};},'release');if(r?.ok){carried=null;player.setCarrying(false);return true;}return false;}
  function update(dt) {
    elapsed+=dt;service.tick(market.staffDistance());
    const identity=onlineMode()?app.session.userId:guestId;
    if(identity!==me){player.stand();player.setCarrying(false);carried=null;me=identity;for(const original of market.seats)Object.assign(seats.get(original.id),original,{permission:null,carriedBy:null});lastKey='';}
    if(onlineMode()){
      if(elapsed-remoteLast>1.5&&!seatPending){remoteLast=elapsed;syncRemote();}
      if(elapsed-lastHeartbeat>4){lastHeartbeat=elapsed;const id=player.sitting||carried;if(id&&seats.get(id))app.backend.tableAction(id,'renew').catch(e=>console.warn(e.message));}
    }else if(elapsed-lastHeartbeat>4){lastHeartbeat=elapsed;const shared=readShared();for(const v of Object.values(shared))if(v.owner===me){v.expires=Date.now()+30000;}try{localStorage.setItem(storageKey,JSON.stringify(shared));}catch{}syncShared(shared);}
    market.renderSeats(seats,player,me,app.backend.presenceList());
    const p=player.position;closest=market.shops.map(s=>({s,d:Math.hypot(s.x-p.x,s.z-p.z)})).sort((a,b)=>a.d-b.d)[0];
    const seat=seats.all().filter(s=>!s.carriedBy&&Math.hypot(s.x-p.x,s.z-p.z)<1.9).sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0];
    const streetSitting=player.sitting&&!!seats.get(player.sitting);
    const sitSeat=streetSitting?seats.get(player.sitting):null,room=app.voiceRoom?.room;
    const seatedShop=sitSeat?market.shops.find(s=>s.id===sitSeat.shopId):null;
    const meal=service.meal,active=meal&&meal.phase!=='paid'&&Math.hypot(meal.shop.x-p.x,meal.shop.z-p.z)<15;
    const nearby=['car','auto'].includes(player.vehicle)?null:active?meal.shop:streetSitting?seatedShop:closest&&atStallCounter(closest.s,p)?closest.s:null;
    if(room&&(!sitSeat||room!==`table-${sitSeat.circle}`)){voiceSeatId=null;app.voiceRoom.leave();}
    if(!room&&!app.voiceRoom?.room&&voiceSeatId&&voiceSeatId!==player.sitting)voiceSeatId=null;
    const key=[nearby?.id,seat?.id,seat?.occupant,seat?.permission,carried,player.sitting,meal?.phase,nearby&&business(nearby).open,app.voiceRoom?.room,app.voiceRoom?.ownerId].join('|');
    strip.hidden=!nearby&&!seat&&!streetSitting&&!carried;
    if(key!==lastKey){lastKey=key;strip.replaceChildren();const btn=(text,fn)=>strip.append(h('button',{type:'button',onclick:fn},text));
      if(streetSitting){
        btn(app.voiceRoom?.room?'🔒 Leave call to get up':'Utho',stand);
        if(app.voiceRoom&&sitSeat?.circle&&!app.voiceRoom.room){
          btn('🎙 Start group call',async()=>{const id=sitSeat.id,ok=await app.voiceRoom.join(`table-${sitSeat.circle}`,`${market.shops.find(s=>s.id===sitSeat.shopId)?.name||'Tapri'} table`,{ownerId:me});if(ok&&player.sitting===id)voiceSeatId=id;});
          if(groupCallPeople(sitSeat).length)btn('🙋 Request to join',()=>openGroupCallPanel(sitSeat));
        } else if(app.voiceRoom?.room){
          btn(app.voiceRoom.isOwner?'👥 Invite nearby':'🙋 Ask host to add me',()=>openGroupCallPanel(sitSeat));
        }
      }
      else if(carried)btn('Table yahan rakho',drop);
      else if(seat)btn(seat.occupant?'Table occupied':'Baitho / Table lo',()=>seatMenu(seat));
      if(nearby)btn(active?meal.phase==='bill-due'?`Bill ₹${meal.price} do`:'Apna order dekho':business(nearby).open?`${nearby.caller} ko bulao / Order`:business(nearby).text,()=>openMenu(nearby));
    }
    document.querySelector('canvas[data-human-assets]')?.setAttribute('data-street-state',JSON.stringify({nearShop:nearby?.id,seated:player.sitting,carrying:carried,meal:meal?{phase:meal.phase,item:meal.item,price:meal.price}:null,occupied:seats.all().filter(s=>s.occupant).length}));
  }
  return {update,openShop:openMenu,seats,service,stand,drop,releaseCarried};
}
