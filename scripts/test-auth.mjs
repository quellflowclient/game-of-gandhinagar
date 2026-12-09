import assert from 'node:assert/strict';

// Exercise the real account UI and demo persistence without email delivery or WebGL.
class Element{
 constructor(tag='div',text=''){this.tag=tag;this.children=[];this.listeners={};this.attrs={};this.value='';this.checked=false;this.disabled=false;this.text=text;this.isConnected=true;this.classes=new Set();this.classList={add:v=>this.classes.add(v),remove:v=>this.classes.delete(v),contains:v=>this.classes.has(v)};}
 setAttribute(k,v){this.attrs[k]=v;if(k==='class')this.classes=new Set(v.split(' '));if(k==='value')this.value=v;if(k==='type')this.type=v;}
 set className(v){this.classes=new Set(v.split(' '));}get className(){return [...this.classes].join(' ');}
 append(...nodes){for(const n of nodes){this.children.push(n);if(n instanceof Element)n.parent=this;}}
 replaceChildren(...nodes){this.children=[];this.text='';this.append(...nodes);}
 get textContent(){return this.text+this.children.map(n=>n.textContent??n).join('');}set textContent(v){this.text=String(v);this.children=[];}
 addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}
 emit(k,extra={}){for(const fn of this.listeners[k]||[])fn({preventDefault(){},stopPropagation(){},target:this,...extra});}
 focus(){document.activeElement=this;}select(){this.focus();}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.isConnected=false;}
 querySelectorAll(selector){return descendants(this).filter(n=>selector.startsWith('.')?n.classes.has(selector.slice(1)):n.tag===selector);}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
}
const descendants=root=>root.children.flatMap(n=>n instanceof Element?[n,...descendants(n)]:[]);
const body=new Element('body');
globalThis.Node=Element;globalThis.document={body,activeElement:null,createElement:t=>new Element(t),createTextNode:t=>new Element('#text',String(t)),getElementById:id=>descendants(body).find(n=>n.attrs.id===id)||null};
const memory=()=>{const data=new Map();return{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};};
Object.assign(globalThis,{localStorage:memory(),sessionStorage:memory(),BroadcastChannel:undefined});
const intervals=new Map();let serial=0;const saved={setInterval,clearInterval,setTimeout,clearTimeout};
globalThis.setInterval=fn=>{intervals.set(++serial,fn);return serial;};globalThis.clearInterval=id=>intervals.delete(id);globalThis.setTimeout=()=>++serial;globalThis.clearTimeout=()=>{};

const {openSignUp,openSignIn,openForgotPassword,openResetPassword}=await import('../src/ui/auth.js');
const {closePanel}=await import('../src/ui/dom.js');
const settle=async()=>{for(let i=0;i<10;i++)await new Promise(resolve=>setImmediate(resolve));};
const all=()=>descendants(body),button=text=>all().find(n=>n.tag==='button'&&n.textContent===text),field=label=>all().find(n=>n.attrs['aria-label']===label),form=()=>all().find(n=>n.tag==='form');
let ready=0,verified=0,signup=0,login=0,resets=0,updates=0,failLogin=false,finishPending;
const backend={
 async signUpWithPassword(email,password){signup++;assert.equal(email,'new@example.com');assert.equal(password,'  correct password  ');return {sent:true};},
 async resendSignup(){return {sent:true};},
 async signInWithPassword(email,password){login++;if(failLogin)throw {code:'invalid_credentials'};assert.equal(password,'my password');},
 async verifyOtp(email,code){verified++;if(code!=='012345')throw {code:'otp_expired',message:'Token has expired'};},
 async requestPasswordReset(){resets++;return {sent:true};},
 async updatePassword(){updates++;}
};
const app={backend,async onSignedIn(){ready++;}};
openSignUp(app);field('Email address').value=' New@Example.com ';field('Password').value=field('Confirm password').value='  correct password  ';
assert.equal(field('Email address').attrs.autocomplete,'username');assert.equal(field('Password').attrs.autocomplete,'new-password');
form().emit('submit');await settle();assert.equal(signup,0,'Age/terms consent is required');
all().filter(n=>n.attrs.type==='checkbox').forEach(n=>n.checked=true);
field('Confirm password').value='different password';form().emit('submit');await settle();assert.equal(signup,0,'Mismatched passwords cannot submit');
field('Confirm password').value=field('Password').value;form().emit('submit');form().emit('submit');await settle();assert.equal(signup,1,'Only one signup request');
assert(field('6-digit code'));assert.equal(intervals.size,1);
field('6-digit code').value='01234578';field('6-digit code').emit('input');await settle();assert.equal(verified,0,'Old eight-digit autofill cannot be truncated');
field('6-digit code').value='000000';form().emit('submit');await settle();assert.equal(ready,0);
field('6-digit code').value='012345';field('6-digit code').emit('input');form().emit('submit');await settle();assert.equal(ready,1);assert.equal(verified,2);assert.equal(intervals.size,0);
openSignIn(app);field('Email address').value='new@example.com';field('Password').value='my password';
assert.equal(field('Password').attrs.autocomplete,'current-password');assert(!field('6-digit code'));assert(!all().some(n=>n.attrs.type==='checkbox'));
failLogin=true;form().emit('submit');await settle();assert.equal(ready,1);assert(all().some(n=>n.textContent.includes('Email or password is incorrect')));
failLogin=false;form().emit('submit');form().emit('submit');await settle();assert.equal(login,2);assert.equal(ready,2,'Password sign-in has no OTP step');
openForgotPassword(app,'new@example.com');form().emit('submit');form().emit('submit');await settle();assert.equal(resets,1);assert(all().some(n=>n.textContent.includes('If an account exists')));
closePanel();assert.equal(intervals.size,0);
openResetPassword(app,{email:'new@example.com'});field('New password').value='new password';field('Confirm new password').value='different password';form().emit('submit');await settle();assert.equal(updates,0);
assert(!field('6-digit code'),'Password recovery has no OTP step');
field('Confirm new password').value='new password';form().emit('submit');form().emit('submit');await settle();assert.equal(updates,1);assert.equal(ready,3,'Password reset enters the signed-in flow automatically');assert.equal(form(),undefined);assert(!button('Continue to sign in'));
let requestedFresh=0;
openResetPassword(app,{error:true,onDone:()=>requestedFresh++});assert(!field('New password'));button('Request a new reset link').emit('click');assert.equal(requestedFresh,1);assert.equal(updates,1);closePanel();
openSignIn({backend:{signInWithPassword:()=>new Promise(resolve=>finishPending=resolve)},onSignedIn(){throw Error('A closed panel cannot finish auth');}});
field('Email address').value='new@example.com';field('Password').value='my password';form().emit('submit');closePanel();finishPending();await settle();assert.equal(form(),undefined);
openSignUp(app);field('Email address').value='other@example.com';button('Sign in').emit('click');assert.equal(field('Email address').value,'other@example.com');closePanel();
Object.assign(globalThis,saved);
console.log('Account UI passed: signup-only OTP, consent/password checks, wrong credentials, password-only login, autocomplete, forgot/reset, duplicate guards and closed-panel cleanup.');
