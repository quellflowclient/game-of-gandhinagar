import {emailAddress} from './email.js';
export function accountPassword(value){
 const password=String(value??'');
 if(password.length<8||password.length>128)throw Error('Use a password with 8–128 characters.');
 return password;
}
export function authMessage(error){
 const value=(error?.code||'')+' '+(error?.message||'');
 if(/rate|seconds|too many/i.test(value))return 'Please wait a minute before trying again.';
 if(/email_not_confirmed/i.test(value))return 'Verify your email first. Choose Sign up, then resend your verification code.';
 if(/invalid_credentials|invalid login credentials/i.test(value))return 'Email or password is incorrect. Try again or choose Forgot password.';
 if(/otp_expired|token.*expired|invalid.*token/i.test(value))return 'That code or link is invalid or expired. Request a new one.';
 if(/same_password/i.test(value))return 'Choose a password different from your current one.';
 return error?.message||'Could not connect. Please try again.';
}
export function isRecoveryURL(loc=globalThis.location){
 const hash=new URLSearchParams((loc?.hash||'').replace(/^#/,''));
 return hash.get('type')==='recovery'||hash.has('error_code');
}
// Construct before Supabase consumes the recovery hash.
export function createPasswordAuth(client,{loc=globalThis.location,storage=globalThis.sessionStorage}={}){
 const marker='bro-password-recovery',hash=new URLSearchParams((loc?.hash||'').replace(/^#/,''));
 let recovering=hash.get('type')==='recovery',recoveryError=hash.has('error_code');
 try{recovering=!!storage?.getItem(marker)||recovering;}catch{}
 const mark=value=>{recovering=value;try{value?storage?.setItem(marker,'1'):storage?.removeItem(marker);}catch{}};
 if(recovering)mark(true);
 const unwrap=result=>{if(result.error)throw result.error;return result.data;};
 client.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')mark(true);if(event==='SIGNED_OUT')mark(false);});
 return {
  async signUpWithPassword(email,password){
   const data=unwrap(await client.auth.signUp({email:emailAddress(email),password:accountPassword(password),options:{emailRedirectTo:new URL('/',loc.origin).href}}));
   if(data.session){await client.auth.signOut({scope:'local'});throw Error('Email verification must be enabled before signup is available. Please contact support.');}
   return {sent:true};
  },
  async signInWithPassword(email,password){if(!password)throw Error('Enter your password.');unwrap(await client.auth.signInWithPassword({email:emailAddress(email),password:String(password)}));mark(false);},
  async resendSignup(email){unwrap(await client.auth.resend({type:'signup',email:emailAddress(email),options:{emailRedirectTo:new URL('/',loc.origin).href}}));return {sent:true};},
  async requestPasswordReset(email){unwrap(await client.auth.resetPasswordForEmail(emailAddress(email),{redirectTo:new URL('/',loc.origin).href}));return {sent:true};},
  async recoveryState(){const data=unwrap(await client.auth.getSession());const active=!!(recovering&&!recoveryError&&data.session?.user?.email_confirmed_at);if(!active)mark(false);return {active,email:data.session?.user?.email||'',error:recoveryError};},
  async updatePassword(password){
   if(!(await this.recoveryState()).active)throw Error('Open a fresh password reset link from your email.');
   unwrap(await client.auth.updateUser({password:accountPassword(password)}));mark(false);
   // The recovery link has already authenticated this browser. Keep that
   // session so saving the password can take the player straight into BRO.
   const result=await client.auth.signOut({scope:'others'});
   return {otherSessionsSignedOut:!result.error};
  },
  async cancelRecovery(){mark(false);await client.auth.signOut({scope:'local'});}
 };
}
