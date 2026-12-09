import assert from 'node:assert/strict';
import {createPasswordAuth,accountPassword,isRecoveryURL,authMessage} from '../src/backend/password-auth.js';
import {onlineSummary} from '../src/backend/online-summary.js';
const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
const calls=[];let listener,session=null,autoConfirm=false;
const auth={
 onAuthStateChange(fn){listener=fn;},
 async signUp(p){calls.push(['signup',p]);return {data:{session:autoConfirm?{}:null}};},
 async signInWithPassword(p){calls.push(['login',p]);return {data:{}};},
 async resend(p){calls.push(['resend',p]);return {data:{}};},
 async resetPasswordForEmail(...p){calls.push(['reset',p]);return {data:{}};},
 async getSession(){return {data:{session}};},
 async updateUser(p){calls.push(['update',p]);return {data:{}};},
 async signOut(p){calls.push(['logout',p]);if(p?.scope!=='others'){listener('SIGNED_OUT');session=null;}return {data:{}};}
};
const live=createPasswordAuth({auth},{loc:{origin:'https://game.example',hash:''},storage});
for(const bad of ['', '1234567','a'.repeat(129)])assert.throws(()=>accountPassword(bad));
await live.signUpWithPassword(' NEW@Example.com ','  example password  ');
assert.deepEqual(calls[0][1],{email:'new@example.com',password:'  example password  ',options:{emailRedirectTo:'https://game.example/'}});
await live.signInWithPassword('new@example.com','existing');assert.equal(calls.at(-1)[0],'login','Login uses the password grant only');
await live.resendSignup('new@example.com');assert.equal(calls.at(-1)[1].type,'signup');
await live.requestPasswordReset('new@example.com');assert.equal(calls.at(-1)[1][1].redirectTo,'https://game.example/');
await assert.rejects(live.updatePassword('a new password'),/fresh password reset/);
listener('PASSWORD_RECOVERY');session={user:{email:'new@example.com',email_confirmed_at:'2026-01-01'}};
assert((await live.recoveryState()).active);
assert.equal((await live.updatePassword('a new password')).otherSessionsSignedOut,true);assert.equal(calls.at(-1)[1].scope,'others');assert.equal(values.size,0);
assert.equal(session.user.email,'new@example.com','Password reset keeps the current authenticated session');
assert(!(await live.recoveryState()).active,'Saving the password consumes recovery access');
const updateCount=calls.filter(([kind])=>kind==='update').length;
await assert.rejects(live.updatePassword('another password'),/fresh password reset/);
assert.equal(calls.filter(([kind])=>kind==='update').length,updateCount,'Consumed recovery cannot update again');
autoConfirm=true;await assert.rejects(live.signUpWithPassword('new@example.com','a new password'),/verification must be enabled/);
assert.equal(calls.at(-1)[0],'logout');
assert(isRecoveryURL({hash:'#access_token=example&type=recovery'}));
assert.match(authMessage({code:'invalid_credentials'}),/Email or password/);
assert.match(authMessage({code:'otp_expired'}),/expired/);
const expired=createPasswordAuth({auth},{loc:{origin:'https://game.example',hash:'#error_code=otp_expired'},storage});
session={user:{email:'signed-in@example.com',email_confirmed_at:'2026-01-01'}};
assert(!(await expired.recoveryState()).active,'Expired recovery cannot reuse a previous login');
assert.equal(onlineSummary().total,null);
assert.equal(onlineSummary({members:[{userId:'me',name:'Me'}],updatedAt:1000,now:1100}).total,1,'The real local player counts');
assert.equal(onlineSummary({members:[{userId:'a',name:'A'},{userId:'a',name:'A'},{name:'NPC'}],updatedAt:1000,now:1100}).total,1,'No duplicates or AI placeholders');
assert.equal(onlineSummary({counts:{ldrp:14,dandi:8},updatedAt:1000,now:1100}).total,22,'Global count is independent of nearby avatar cap');
assert.equal(onlineSummary({updatedAt:1000,now:1100}).total,0,'A confirmed empty result is a real zero');
assert.equal(onlineSummary({updatedAt:1000,now:47000}).total,null,'Stale data is unavailable instead of fake zero');
console.log('Password adapter and online totals passed: real auth methods, verification guard, reset authorization/cleanup, safe errors, self inclusion, deduplication and stale-data handling.');
// Exercise persisted demo passwords too, without writing a plaintext password.
globalThis.localStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
globalThis.sessionStorage=storage;globalThis.BroadcastChannel=undefined;
const {local}=await import('../src/backend/local.js');
const result=await local.signUpWithPassword('demo@example.com','my demo password');await local.verifyOtp('demo@example.com',result.demoCode);
await local.saveProfile({name:'Demo Tester',look:'fcasual'});const id=(await local.getSession()).userId;
assert(!localStorage.getItem('gnr-db-v1').includes('my demo password'));
await local.signOut();await assert.rejects(local.signInWithPassword('demo@example.com','wrong password'));
await local.signInWithPassword('demo@example.com','my demo password');assert.equal((await local.getSession()).userId,id);assert.equal((await local.getMyProfile()).look,'fcasual');
const reset=await local.requestPasswordReset('demo@example.com');globalThis.location={search:'?account=reset&demo_reset='+reset.demoResetToken};
await local.signOut();await local.updatePassword('changed demo password');
assert.equal((await local.getSession()).userId,id,'Demo reset signs in automatically');
assert.equal((await local.getMyProfile()).look,'fcasual','Reset keeps the saved character');
assert(!(await local.recoveryState()).active);
await assert.rejects(local.updatePassword('replayed demo password'),/fresh password reset/);
await assert.rejects(local.signInWithPassword('demo@example.com','my demo password'));await local.signInWithPassword('demo@example.com','changed demo password');
console.log('Demo compatibility passed: hashed password persistence, existing character retained, single-use recovery, automatic sign-in and rejection of the old password.');
