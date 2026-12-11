import {h,openPanel,toast} from './dom.js';
import './app-install.css';

let installPrompt=null,backend=null,registration=null,settings=null,busy=false;
const installStateListeners=new Set();
let optedIn=false;try{optedIn=localStorage.getItem('bro.notifications')==='on';}catch{}
const setOptedIn=value=>{optedIn=value;try{localStorage.setItem('bro.notifications',value?'on':'off');}catch{}};
export const isAppInstalled=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const notifyInstallState=()=>installStateListeners.forEach(listener=>listener(isAppInstalled()));
export function watchAppInstallState(listener){
 installStateListeners.add(listener);listener(isAppInstalled());
 const media=matchMedia('(display-mode: standalone)');
 const onChange=()=>{listener(isAppInstalled());notifyInstallState();};
 media.addEventListener?.('change',onChange);
 return()=>{installStateListeners.delete(listener);media.removeEventListener?.('change',onChange);};
}
const ios=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Mac/.test(navigator.platform));
const waitForWorkerReady=value=>Promise.race([
 navigator.serviceWorker.ready,
 new Promise(resolve=>setTimeout(()=>resolve(value),3500)),
]);
const registerWorker=()=>Promise.race([
 navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}),
 new Promise(resolve=>setTimeout(()=>resolve(null),3500)),
]);
export const appWorker= ('serviceWorker' in navigator&&isSecureContext)
 ? registerWorker().then(async value=>{if(!value)return null;registration=value;await waitForWorkerReady(value);return value;}).catch(error=>{console.warn('App worker unavailable:',error.message);return null;})
 : Promise.resolve(null);
addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;settings?.();});
addEventListener('appinstalled',()=>{installPrompt=null;settings?.();notifyInstallState();toast('BRO added to your home screen','good');});

export function configureAppNotifications(value){backend=value;}
const permission=()=>globalThis.Notification?.permission||'unavailable';
async function request(action,extra={}){
 const token=await backend?.accessToken?.();
 if(!token)throw Error('Sign in to receive notifications for your account.');
 const response=await fetch('/api/push',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action,...extra})});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Could not save notification settings.');return data;
}
function applicationKey(value){const normalized=value.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(normalized+'='.repeat((4-normalized.length%4)%4)),c=>c.charCodeAt(0));}
async function subscribe(){
 const worker=await appWorker;if(!worker)throw Error('Notifications need a secure connection and a supported browser.');
 await navigator.serviceWorker.ready;
 let subscription=await worker.pushManager.getSubscription();
 const response=await fetch('/api/push'),config=await response.json();
 if(!response.ok||!config.configured)throw Error('Background notifications are not available on this server yet. In-game alerts still work.');
 if(!subscription)subscription=await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:applicationKey(config.publicKey)});
 try{await request('subscribe',{subscription:subscription.toJSON()});}
 catch(error){await subscription.unsubscribe();throw error;}
 return subscription;
}
export async function syncAppNotifications(){
 if(!optedIn||permission()!=='granted'||!backend?.accessToken)return;
 try{const worker=await appWorker,subscription=await worker?.pushManager?.getSubscription();if(subscription&&await backend.accessToken())await request('subscribe',{subscription:subscription.toJSON()});}catch(error){console.warn('Notification subscription:',error.message);}
}
export async function clearAppNotifications(){
 setOptedIn(false);
 const worker=await appWorker,subscription=await worker?.pushManager?.getSubscription();if(subscription){try{await request('unsubscribe',{endpoint:subscription.endpoint});}finally{await subscription.unsubscribe();}}
}
// Used for realtime events received by an open but backgrounded game. Server
// pushes use the same event tag, so the OS replaces duplicates rather than stacks.
export async function showAppNotification(title,body,{tag='bro-update',tab='chats'}={}){
 if(!optedIn||!document.hidden||permission()!=='granted')return;
 try{const worker=await appWorker,call=tag.startsWith('bro-call:');await worker?.showNotification(title,{body,tag,icon:'/art/bro-icon-192.png',badge:'/art/bro-icon-192.png',silent:false,requireInteraction:call,vibrate:call?[500,250,500,250,1000]:[150,70,150],data:{url:call?'/?app=1&incoming-call=1':`/?app=1&inbox=${encodeURIComponent(tab)}`}});}catch{}
}
export function openAppInstall(){
 const status=h('p',{class:'app-status',role:'status','aria-live':'polite'});
 const install=h('button',{type:'button',class:'btn primary install-cta',onclick:async()=>{
  if(!installPrompt){status.textContent=ios()?'Open the Share menu, choose “Add to Home Screen”, then open BRO from the new icon.':'Open your browser menu and choose “Install app” or “Add to Home screen”.';return;}
  const prompt=installPrompt;installPrompt=null;await prompt.prompt();const choice=await prompt.userChoice;status.textContent=choice.outcome==='accepted'?'Installation requested. Follow your browser’s instructions.':'You can install BRO later from this menu.';draw();
 }},'Install BRO');
 const enable=h('button',{type:'button',class:'btn primary',onclick:()=>{
  if(busy)return;
  if(!backend?.accessToken){status.textContent='Enter the city and sign in first, then enable notifications from Menu → Install app.';return;}
  if(ios()&&!isAppInstalled()){status.textContent='First add BRO to your Home Screen and open that icon. On iOS 16.4 or later, enable notifications here.';return;}
  if(!globalThis.Notification||!registration?.pushManager){status.textContent='This browser cannot send app notifications. Try an updated browser or the installed BRO app.';return;}
  if(permission()==='denied'){status.textContent='Notifications are blocked. Allow them in your browser or phone notification settings, then return here.';return;}
  // Call directly during the tap. iOS rejects permission requests after network awaits.
  let answer;try{answer=Notification.requestPermission();}catch(error){status.textContent=error.message;return;}busy=true;draw();
  Promise.resolve(answer).then(async value=>{if(value!=='granted')return 'Notifications were not enabled. You can choose again later.';await subscribe();setOptedIn(true);return 'Notifications are on for messages, waves, calls and city chat.';}).then(value=>{status.textContent=value;}).catch(error=>{status.textContent=error.message;}).finally(()=>{busy=false;draw();});
 }},'Enable notifications');
 const disable=h('button',{type:'button',class:'btn',onclick:async()=>{busy=true;draw();try{await clearAppNotifications();status.textContent='App notifications are off on this device.';}catch{status.textContent='Device notifications are off. The server will remove the expired subscription on its next delivery.';}finally{busy=false;draw();}}},'Turn off notifications');
 const test=h('button',{type:'button',class:'btn',onclick:async()=>{try{const worker=await appWorker;if(permission()!=='granted'||!worker)throw Error('Enable notifications first.');await worker.showNotification('BRO notifications are ready',{body:'Messages and city updates will appear here.',tag:'bro-test',icon:'/art/bro-icon-192.png',data:{url:'/?app=1'}});status.textContent='Test notification sent.';}catch(error){status.textContent=error.message;}}},'Send test notification');
 const hint=h('p',{class:'muted'}),notificationHint=h('p',{class:'muted'});
 function draw(){install.disabled=isAppInstalled();install.textContent=isAppInstalled()?'BRO is installed':'Install BRO';hint.textContent=isAppInstalled()?'Open BRO from your home screen any time.':ios()?'iPhone / iPad: Share → Add to Home Screen → Add.':'Install for a home-screen icon and a separate app window.';enable.disabled=busy;disable.disabled=busy||permission()!=='granted';test.disabled=busy||permission()!=='granted';notificationHint.textContent=permission()==='granted'?'Permission allowed. Enable to connect this account, or turn off below.':ios()?'App notifications need iOS 16.4 or later and BRO added to the Home Screen.':'Choose Enable to allow messages, waves, calls and city chat notifications.';}
 settings=draw;draw();openPanel('App & notifications',h('div',{class:'app-install'},h('div',{class:'app-install-brand'},h('img',{src:'/art/bro-logo.webp',alt:'BRO — Beyond Reality Online',class:'app-install-logo'}),h('span',{},'Beyond Reality Online')),h('h3',{},'BRO on your phone'),hint,install,h('p',{class:'muted'},'Pehle game ko ek baar poora online load hone do. Service worker city files ko phone me save karega, phir installed BRO shell cached city ke saath offline khul sakta hai. Multiplayer, calls, sign-in aur live weather offline nahi chalenge.'),h('h3',{},'Notifications'),notificationHint,h('p',{class:'muted'},'Incoming calls use a repeating ringtone while BRO is open; messages play a short tone. Sound Off mutes these tones. Your phone controls notification sounds when BRO is closed.'),h('p',{class:'muted'},'Unread private messages ke liye admin do phone reminders ka time set karta hai. Chat kholte hi pending reminders cancel ho jaate hain.'),h('div',{class:'app-notification-actions'},enable,disable,test),status),{onClose:()=>{settings=null;}});
 watchAppInstallState(()=>{settings?.();draw();});
 appWorker.then(draw);
}
