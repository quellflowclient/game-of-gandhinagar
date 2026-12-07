import {h,openPanel,setPanelBody,closePanel,toast} from './dom.js';
import {emailAddress,emailOtpCode,EMAIL_OTP_LENGTH} from '../backend/email.js';
import {accountPassword,authMessage} from '../backend/password-auth.js';
export const openSignIn=(app,reason)=>openAuth(app,{reason});
export const openSignUp=(app,reason)=>openAuth(app,{mode:'signup',reason});
export const openForgotPassword=(app,email='')=>openAuth(app,{mode:'forgot',email});

function passwordField(label,id,autocomplete){
 const input=h('input',{id,name:id,type:'password',required:true,autocomplete,minlength:autocomplete==='new-password'?8:undefined,maxlength:128,class:'auth-input','aria-label':label});
 const show=h('button',{type:'button',class:'auth-show','aria-label':`Show ${label.toLowerCase()}`,'aria-pressed':'false',onclick:()=>{const visible=input.type==='password';input.type=visible?'text':'password';show.textContent=visible?'Hide':'Show';show.setAttribute('aria-pressed',String(visible));show.setAttribute('aria-label',`${visible?'Hide':'Show'} ${label.toLowerCase()}`);}},'Show');
 return {input,node:h('label',{class:'auth-label',for:id},label,h('span',{class:'auth-password'},input,show))};
}
function openAuth(app,{mode='signin',reason,email=''}={}){
 const signup=mode==='signup',forgot=mode==='forgot';
 let active=true,busy=false,cooldown=0,focusTimer=0;
 const stop=()=>{clearInterval(cooldown);clearTimeout(focusTimer);};
 const focus=field=>{clearTimeout(focusTimer);focusTimer=setTimeout(()=>{if(active)field.focus();},60);};
 const contact=h('input',{id:'account-email',name:'email',type:'email',required:true,value:email,placeholder:'you@example.com',autocomplete:'username',inputmode:'email',autocapitalize:'none',spellcheck:'false',class:'auth-input','aria-label':'Email address'});
 const password=passwordField('Password','account-password',signup?'new-password':'current-password');
 const confirm=signup?passwordField('Confirm password','account-password-confirm','new-password'):null;
 const adult=h('input',{type:'checkbox'}),terms=h('input',{type:'checkbox'}),error=h('p',{class:'auth-error',role:'alert'});
 const label=forgot?'Send reset link':signup?'Create account':'Sign in';
 const submit=h('button',{type:'submit',class:'btn primary wide'},label);
 const switchMode=next=>openAuth(app,{mode:next,reason,email:contact.value.trim()});
 const form=h('form',{id:`account-${mode}`,class:'auth',method:'post',onsubmit:send},
  !forgot?h('div',{class:'auth-modes',role:'group','aria-label':'Account access'},h('button',{type:'button','aria-pressed':String(signup),onclick:()=>switchMode('signup')},'Sign up'),h('button',{type:'button','aria-pressed':String(!signup),onclick:()=>switchMode('signin')},'Sign in')):null,
  h('div',{class:'auth-hero'},h('span',{class:'auth-kicker'},forgot?'GET BACK TO YOUR CITY':signup?'YOUR PLACE IN THE CITY':'GOOD TO SEE YOU AGAIN'),h('h3',{},forgot?'Reset your password':signup?'Join BRO':'Welcome back'),h('p',{class:'muted'},forgot?'We will email you a link to choose a new password.':signup?'Create a password, then verify your email with a 6-digit code.':reason?`Sign in to ${reason}.`:'Use your email and password to continue with your saved character.')),
  h('label',{class:'auth-label',for:'account-email'},'Email address',contact),
  ...(!forgot?[password.node,...(confirm?[confirm.node,h('p',{class:'muted small'},'Use 8–128 characters. A password manager can generate and save your password.')]:[])]:[]),
  ...(signup?[h('label',{class:'check'},adult,'I am 18 or older'),h('label',{class:'check auth-consent'},terms,h('span',{},'I agree to the ',h('a',{href:'/terms.html',target:'_blank',rel:'noopener noreferrer'},'Terms of Service'),' and ',h('a',{href:'/privacy.html',target:'_blank',rel:'noopener noreferrer'},'Privacy Policy'),'.'))]:[]),
  submit,error,
  !signup&&!forgot?h('button',{type:'button',class:'link',onclick:()=>switchMode('forgot')},'Forgot password?'):null,
  h('p',{class:'muted small auth-foot'},forgot?'Used email codes before? Use this link to set your first password.':signup?'Your email stays private. Verification is required before you can sign in.':'Your browser can offer to save your login in its password manager.'),
  h('p',{class:'auth-switch'},forgot?h('button',{type:'button',class:'link',onclick:()=>switchMode('signin')},'Back to sign in'):[signup?'Already have an account? ':'New to the game? ',h('button',{type:'button',class:'link',onclick:()=>switchMode(signup?'signin':'signup')},signup?'Sign in':'Sign up')]));
 async function finish(){closePanel();try{await app.onSignedIn();}catch(e){toast(e?.message||'Signed in. Open Profile to continue.','bad');}}
 async function send(event){
  event?.preventDefault();if(busy||!active)return;error.textContent='';
  try{email=emailAddress(contact.value);if(signup){accountPassword(password.input.value);if(password.input.value!==confirm.input.value)throw Error('Passwords do not match.');if(!adult.checked||!terms.checked)throw Error('Confirm your age and agree to the terms to create an account.');}else if(!forgot&&!password.input.value)throw Error('Enter your password.');}
  catch(e){error.textContent=e.message;return;}
  busy=true;submit.disabled=true;submit.textContent=forgot?'Sending…':signup?'Creating account…':'Signing in…';
  try{
   if(forgot){const result=await app.backend.requestPasswordReset(email);if(active)resetSent(result);}
   else if(signup){const result=await app.backend.signUpWithPassword(email,password.input.value);password.input.value='';confirm.input.value='';if(active)codeStep(result);}
   else{await app.backend.signInWithPassword(email,password.input.value);password.input.value='';if(active)await finish();}
  }catch(e){if(active){error.textContent=authMessage(e);submit.disabled=false;submit.textContent=label;}}
  finally{busy=false;}
 }
 function resetSent(result){
  const resend=h('button',{type:'button',class:'link',disabled:true,onclick:()=>openAuth(app,{mode:'forgot',email})},'Send another link in 30s');startCooldown(resend,'Send another link');
  setPanelBody(h('div',{class:'auth'},h('div',{class:'auth-hero'},h('h3',{},'Check your email'),h('p',{role:'status'},'If an account exists for ',h('b',{},email),', a password reset link is on its way.')),h('p',{class:'muted'},'Open the latest link to choose a new password. Check Spam or Promotions too.'),app.backend.mode==='demo'&&result?.demoResetToken?h('a',{class:'btn',href:'/?account=reset&demo_reset='+encodeURIComponent(result.demoResetToken)},'Open demo reset link (no email sent)'):null,resend,h('button',{type:'button',class:'btn',onclick:()=>openAuth(app,{email})},'Back to sign in')));
 }
 function startCooldown(button,ready){
  clearInterval(cooldown);const until=Date.now()+30000;
  const tick=()=>{const left=Math.max(0,Math.ceil((until-Date.now())/1000));button.disabled=left>0;button.textContent=left?`${ready} in ${left}s`:ready;if(!left)clearInterval(cooldown);};tick();cooldown=setInterval(tick,1000);
 }
 function codeStep(result){
  const code=h('input',{id:'signup-code',name:'code',type:'text',inputmode:'numeric',autocomplete:'one-time-code',maxlength:EMAIL_OTP_LENGTH,minlength:EMAIL_OTP_LENGTH,pattern:'[0-9]{6}',required:true,placeholder:'000000',class:'otp-input','aria-label':'6-digit code'});
  const note=h('p',{class:'auth-error',role:'alert'}),verifyButton=h('button',{type:'submit',class:'btn primary wide'},'Verify and continue');
  const demo=app.backend.mode==='demo'&&result?.demoCode?h('p',{class:'demo-note'},`Demo mode (no email sent): ${result.demoCode}`):null;
  const resend=h('button',{type:'button',class:'link',disabled:true,onclick:async()=>{
   if(busy||resend.disabled||!active)return;busy=true;resend.disabled=true;verifyButton.disabled=true;note.textContent='';
   try{const next=await app.backend.resendSignup(email);if(active){if(demo)demo.textContent=`Demo mode (no email sent): ${next.demoCode}`;startCooldown(resend,'Resend code');}}
   catch(e){if(active){note.textContent=authMessage(e);resend.disabled=false;}}finally{busy=false;if(active)verifyButton.disabled=false;}
  }},'Resend code');
  async function verify(event){
   event?.preventDefault();if(busy||!active)return;let value;try{value=emailOtpCode(code.value);}catch(e){note.textContent=e.message;return;}
   busy=true;verifyButton.disabled=true;verifyButton.textContent='Checking…';note.textContent='';
   try{await app.backend.verifyOtp(email,value);if(active)await finish();}
   catch(e){if(active){note.textContent=authMessage(e);verifyButton.disabled=false;verifyButton.textContent='Verify and continue';code.select();}}finally{busy=false;}
  }
  const oldCode=()=>{code.value='';note.textContent='Request a new 6-digit code. Use the latest email.';};
  code.addEventListener('paste',e=>{if((e.clipboardData?.getData('text')||'').replace(/\D/g,'').length>6){e.preventDefault();oldCode();}});
  code.addEventListener('input',()=>{const digits=code.value.replace(/\D/g,'');if(digits.length>6)return oldCode();code.value=digits;note.textContent='';if(digits.length===6)void verify();});
  setPanelBody(h('form',{class:'auth',onsubmit:verify},h('div',{class:'auth-hero'},h('span',{class:'auth-kicker'},'VERIFY YOUR EMAIL'),h('h3',{},'Check your email'),h('p',{class:'muted'},'Enter the 6-digit code sent to ',h('b',{},email),'.')),demo,h('label',{class:'auth-label'},'Verification code',code),verifyButton,note,h('div',{class:'auth-row'},resend,h('button',{type:'button',class:'link',onclick:()=>openAuth(app,{mode:'signup',email})},'Change email'))));
  startCooldown(resend,'Resend code');focus(code);
 }
 if(signup)form.append(h('button',{type:'button',class:'link',onclick:async()=>{
  if(busy)return;try{email=emailAddress(contact.value);}catch(e){error.textContent=e.message;return;}
  busy=true;try{const result=await app.backend.resendSignup(email);if(active)codeStep(result);}catch(e){if(active)error.textContent=authMessage(e);}finally{busy=false;}
 }},'Already signed up? Resend verification code'));
 openPanel(forgot?'Forgot password':signup?'Create account':'Sign in',form,{onClose:()=>{active=false;stop();password.input.value='';if(confirm)confirm.input.value='';}});focus(contact);
}

export function openResetPassword(app,{email='',error:invalid=false,onDone=()=>{},onCancel=()=>{}}={}){
 let busy=false,active=true,finished=false;
 const password=passwordField('New password','reset-password','new-password'),confirm=passwordField('Confirm new password','reset-password-confirm','new-password');
 const error=h('p',{class:'auth-error',role:'alert'}),submit=h('button',{type:'submit',class:'btn primary wide'},'Save new password');
 const body=h('form',{class:'auth',id:'account-reset',method:'post',onsubmit:async event=>{
  event.preventDefault();if(busy||!active)return;error.textContent='';
  try{accountPassword(password.input.value);if(password.input.value!==confirm.input.value)throw Error('Passwords do not match.');}catch(e){error.textContent=e.message;return;}
  busy=true;submit.disabled=true;submit.textContent='Saving…';
  try{const result=await app.backend.updatePassword(password.input.value);password.input.value=confirm.input.value='';if(active){finished=true;setPanelBody(h('div',{class:'auth'},h('h3',{},'Password updated'),h('p',{role:'status'},result?.signedOut===false?'Your password was saved. Other sessions could not be signed out. Check your connection and sign out from Profile.':'Sign in with your new password. Your saved character is still there.'),h('button',{type:'button',class:'btn primary',onclick:onDone},'Continue to sign in')));}}
  catch(e){if(active){error.textContent=authMessage(e);submit.disabled=false;submit.textContent='Save new password';}}finally{busy=false;}
 }},h('div',{class:'auth-hero'},h('h3',{},invalid?'This reset link has expired':'Choose a new password'),h('p',{class:'muted'},invalid?'Request a new link and open the latest email.':'Use 8–128 characters. Your browser can offer to update your saved password.')),
 ...(!invalid?[h('label',{class:'auth-label'},'Email address',h('input',{name:'email',type:'email',autocomplete:'username',value:email,readonly:true,'aria-label':'Email address'})),password.node,confirm.node,submit,error]:[h('button',{type:'button',class:'btn primary',onclick:onDone},'Request a new reset link')]));
 openPanel('Reset password',body,{onClose:()=>{active=false;password.input.value=confirm.input.value='';if(!finished)onCancel();}});
}
