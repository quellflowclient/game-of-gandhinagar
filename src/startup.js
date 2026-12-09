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

function showFailure(message){
 window.gogMusic?.setMaster(false);
 const musicDialog=document.getElementById('music-choice');if(musicDialog?.open)musicDialog.close();
 const loading=document.getElementById('loading');
 if(!loading)return;
 loading.classList.remove('done');loading.setAttribute('role','alert');
 const box=document.createElement('div');box.className='ld';
 const logo=document.createElement('img');logo.className='bro-logo loading-logo';logo.src=BRAND.logo;logo.alt=BRAND.name;logo.width=BRAND.logoWidth;logo.height=BRAND.logoHeight;
 const title=document.createElement('h1');title.textContent='BRO could not open';
 const detail=document.createElement('p');detail.textContent=message;
 const retry=document.createElement('button');retry.type='button';retry.textContent='Retry loading';retry.className='startup-retry';retry.onclick=()=>location.reload();
 const info=document.createElement('nav');info.className='loading-links';info.setAttribute('aria-label','BRO information');
 for(const [href,label] of [['/about','About BRO'],['/how-to-play','How to play']]){const link=document.createElement('a');link.href=href;link.textContent=label;info.append(link);}
 box.append(logo,title,detail,retry,info);loading.replaceChildren(box);retry.focus();
}

const accountMode=new URLSearchParams(location.search).get('account');
let recoveryPending=false;try{recoveryPending=!!sessionStorage.getItem('bro-password-recovery');}catch{}
const accountEntry=isRecoveryURL(location)||recoveryPending||['reset','signin','signup','forgot'].includes(accountMode);
const problem=accountEntry?null:browserProblem(window);
if(accountEntry)import('./account-entry.js').then(m=>m.startAccount()).catch(()=>showFailure('Account access could not load. Check your connection and retry.'));
else if(problem)showFailure(problem);
else{
 // Let the worker claim this page before the heavy city requests begin. That
 // way the first complete online session can populate the offline cache too.
 await appWorker;
 // Start only after the compatibility check; do not waste model downloads on
 // a browser that cannot create this game. These requests overlap the JS bundle.
 for(const gender of ['male','female']){
  const link=document.createElement('link');link.rel='preload';link.as='fetch';link.crossOrigin='anonymous';
  link.href=humanModelPath(gender,window)+('DecompressionStream' in window?'.gz':'');document.head.append(link);
 }
 import('./main.js').catch(error=>{
  console.error('Game startup:',error);
  showFailure('Check your connection and retry. If 3D graphics are unavailable, update your browser or open the game in another browser.');
 });
}
