import {loadBackend} from './backend/index.js';
import {openSignIn,openSignUp,openForgotPassword,openResetPassword} from './ui/auth.js';
import {onPanelClose,panelOpen} from './ui/dom.js';
import './ui/auth.css';

// Account links never wait for WebGL, city assets, music consent or avatar models.
export async function startAccount(){
 document.body.classList.add('account-page');
 document.getElementById('loading')?.classList.add('done');
 const backend=await loadBackend(),mode=new URLSearchParams(location.search).get('account');
 const app={backend,async onSignedIn(){location.replace('/');}};
 const navigate=next=>location.replace('/?account='+next);
 const recovering=mode==='reset'||mode==null;
 if(recovering){
  let state;try{state=await backend.recoveryState();}catch{state={active:false};}
  openResetPassword(app,{email:state.email,error:!state.active,onDone:()=>navigate(state.active?'signin':'forgot'),onCancel:()=>{void backend.cancelRecovery?.().finally(()=>location.replace('/'));}});
 }else{
  if(mode==='forgot')openForgotPassword(app);
  else if(mode==='signup')openSignUp(app);
  else openSignIn(app);
 }
 onPanelClose(()=>setTimeout(()=>{if(!panelOpen())location.replace('/');},0));
}
