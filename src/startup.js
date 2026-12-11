import {browserProblem} from './browser-support.js';
import {BRAND} from './brand.js';
import {humanModelPath} from './world/device-tier.js';
import {isRecoveryURL} from './backend/password-auth.js';
import {appWorker} from './ui/app-install.js';

// The game is a full-screen app: a pinch or trackpad-zoom must never zoom the
// whole page (iOS Safari ignores user-scalable=no). The map and the 3D view
// handle their own pinch zoom on their canvases.
for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,e=>e.preventDefault(),{passive:false});
document.addEventListener('touchmove',e=>{if(e.touches.length>1)e.preventDefault();},{passive:false});
addEventListener('wheel',e=>{if(e.ctrlKey)e.preventDefault();},{passive:false});

let failureShown=false;
function showFailure(message,kind='error'){
 if(failureShown)return;
 failureShown=true;
 window.gogMusic?.setMaster(false);
 const musicDialog=document.getElementById('music-choice');if(musicDialog?.open)musicDialog.close();
 const loading=document.getElementById('loading');
 if(!loading)return;
 const offline=kind==='offline'||!navigator.onLine;
 loading.classList.remove('done');loading.classList.add('startup-failure',offline?'startup-offline':'startup-error');loading.setAttribute('role','alert');loading.setAttribute('aria-live','assertive');
 const box=document.createElement('div');box.className='ld';
 const logo=document.createElement('img');logo.className='bro-logo loading-logo';logo.src=BRAND.logo;logo.alt=BRAND.name;logo.width=BRAND.logoWidth;logo.height=BRAND.logoHeight;
 const badge=document.createElement('span');badge.className='failure-badge';badge.textContent=offline?'You are offline':'Something went wrong';
 const title=document.createElement('h1');title.textContent=offline?'Connection lost':'BRO could not open';
 const detail=document.createElement('p');detail.textContent=message;
 const hint=document.createElement('p');hint.className='failure-hint';hint.textContent=offline?'Turn on Wi‑Fi or mobile data, then try again. If this city was opened earlier, the cached city may still load.':'Try again once. If the problem continues, update your browser or open BRO again after a moment.';
 const actions=document.createElement('div');actions.className='failure-actions';
 const retry=document.createElement('button');retry.type='button';retry.textContent='Try again';retry.className='startup-retry';retry.onclick=()=>location.reload();
 const offlineLink=document.createElement('a');offlineLink.href='/offline.html';offlineLink.className='startup-secondary';offlineLink.textContent='See offline help';
 actions.append(retry,offlineLink);
 const info=document.createElement('nav');info.className='loading-links';info.setAttribute('aria-label','BRO information');
 for(const [href,label] of [['/about','About BRO'],['/how-to-play','How to play']]){const link=document.createElement('a');link.href=href;link.textContent=label;info.append(link);}
 box.append(logo,badge,title,detail,hint,actions,info);loading.replaceChildren(box);retry.focus();
}

function failureMessage(){
 return navigator.onLine===false
  ? 'BRO needs an internet connection to connect you with your city.'
  : 'BRO hit an unexpected problem while opening the city.';
}

// Keep uncaught startup/runtime failures inside the app shell instead of
// leaving the player with a blank screen or a browser error page.
addEventListener('error',event=>{
 if(event.error)showFailure(failureMessage(),navigator.onLine===false?'offline':'error');
});
addEventListener('unhandledrejection',event=>{
 if(event.reason)showFailure(failureMessage(),navigator.onLine===false?'offline':'error');
});
addEventListener('offline',()=>{
 if(!document.getElementById('loading')?.classList.contains('done'))showFailure(failureMessage(),'offline');
});

const accountMode=new URLSearchParams(location.search).get('account');
let recoveryPending=false;try{recoveryPending=!!sessionStorage.getItem('bro-password-recovery');}catch{}
const accountEntry=isRecoveryURL(location)||recoveryPending||['reset','signin','signup','forgot'].includes(accountMode);
const problem=accountEntry?null:browserProblem(window);
if(accountEntry)import('./account-entry.js').then(m=>m.startAccount()).catch(()=>showFailure('Account access could not load. Check your connection and retry.',navigator.onLine===false?'offline':'error'));
else if(problem)showFailure(problem,'error');
else{
 // Notifications and offline caching initialize in the background. They must
 // never hold the first online city load behind a service-worker handshake.
 void appWorker.catch(()=>{});
 // Start only after the compatibility check; do not waste model downloads on
 // a browser that cannot create this game. These requests overlap the JS bundle.
 for(const gender of ['male','female']){
  const link=document.createElement('link');link.rel='preload';link.as='fetch';link.crossOrigin='anonymous';
  link.href=humanModelPath(gender,window)+('DecompressionStream' in window?'.gz':'');document.head.append(link);
 }
 import('./main.js').catch(error=>{
  console.error('Game startup:',error);
  showFailure(navigator.onLine===false?'BRO needs an internet connection to load the city.':'Check your connection and retry. If 3D graphics are unavailable, update your browser or open the game in another browser.',navigator.onLine===false?'offline':'error');
 });
}
