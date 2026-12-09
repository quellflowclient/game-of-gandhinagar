import {accountPassword} from './password-auth.js';
export async function passwordDigest(password,record){
 const salt=record?.salt||Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256);
 return {salt,hash:Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,'0')).join('')};
}
export function demoPasswordAuth(local,{load,tx,emailAddress,session}){
 return {
  async signUpWithPassword(email,password){
   email=emailAddress(email);accountPassword(password);
   if(Object.values(load().users).some(u=>u.contact===email))throw Error('This demo account already exists. Sign in or reset its password.');
   const digest=await passwordDigest(password),result=await local.signInWithOtp(email,{createUser:true});
   tx(db=>{db.otps[email].passwordDigest=digest;});return result;
  },
  async resendSignup(email){
   email=emailAddress(email);const previous=load().otps[email];
   if(!previous?.passwordDigest)throw Error('Start signup with a password first.');
   const result=await local.signInWithOtp(email,{createUser:true});tx(db=>{db.otps[email].passwordDigest=previous.passwordDigest;});return result;
  },
  async signInWithPassword(email,password){
   const user=Object.values(load().users).find(u=>u.contact===emailAddress(email));
   if(!user?.passwordDigest||(await passwordDigest(password,user.passwordDigest)).hash!==user.passwordDigest.hash)throw Error('Email or password is incorrect. Try again or choose Forgot password.');
   sessionStorage.setItem('gnr-session',JSON.stringify({userId:user.id,contact:user.contact}));local._emitAuth();return session();
  },
  async requestPasswordReset(email){
   email=emailAddress(email);const user=Object.values(load().users).find(u=>u.contact===email);
   if(!user)return {sent:true};const token=crypto.randomUUID();tx(db=>{db.demoRecovery={token,userId:user.id,at:Date.now()};});return {sent:true,demoResetToken:token};
  },
  async recoveryState(){
   const reset=load().demoRecovery,token=new URLSearchParams(globalThis.location?.search||'').get('demo_reset');
   const active=!!reset&&reset.token===token&&Date.now()-reset.at<600000;
   return {active,email:active?load().users[reset.userId]?.contact||'':''};
  },
  async updatePassword(password){
   if(!(await this.recoveryState()).active)throw Error('Open a fresh password reset link.');
   const reset=load().demoRecovery,user=load().users[reset.userId];
   const digest=await passwordDigest(accountPassword(password));
   tx(db=>{if(db.demoRecovery?.token!==reset.token)throw Error('Open a fresh password reset link.');db.users[user.id].passwordDigest=digest;delete db.demoRecovery;});
   sessionStorage.setItem('gnr-session',JSON.stringify({userId:user.id,contact:user.contact}));local._emitAuth();
  },
  async cancelRecovery(){await local.signOut();}
 };
}
