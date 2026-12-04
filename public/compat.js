// Small data/API fallbacks run before the title music and game modules.
(() => {
 if(!Array.prototype.at)Object.defineProperty(Array.prototype,'at',{value:function(index){index=Math.trunc(index)||0;return this[index<0?this.length+index:index];},configurable:true,writable:true});
 if(!Object.hasOwn)Object.hasOwn=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
 if(!globalThis.structuredClone)globalThis.structuredClone=function clone(value,seen=new Map()){
  if(value===null||typeof value!=='object')return value;
  if(seen.has(value))return seen.get(value);
  if(value instanceof Date)return new Date(value);
  if(value instanceof ArrayBuffer)return value.slice(0);
  if(ArrayBuffer.isView(value))return new value.constructor(value);
  const out=Array.isArray(value)?[]:value instanceof Map?new Map():value instanceof Set?new Set():{};seen.set(value,out);
  if(value instanceof Map)for(const [k,v]of value)out.set(clone(k,seen),clone(v,seen));
  else if(value instanceof Set)for(const v of value)out.add(clone(v,seen));
  else for(const key of Object.keys(value))Object.defineProperty(out,key,{value:clone(value[key],seen),writable:true,enumerable:true,configurable:true});
  return out;
 };
 const proto=(globalThis.HTMLDialogElement||globalThis.HTMLElement)?.prototype;
 if(proto&&!proto.showModal){
  proto.showModal=function(){if(this.tagName!=='DIALOG')return;this._returnFocus=document.activeElement;this.setAttribute('open','');this.classList.add('compat-modal');this.querySelector('button')?.focus();};
  proto.close=function(){this.removeAttribute('open');this.classList.remove('compat-modal');this.dispatchEvent(new Event('close'));this._returnFocus?.focus();};
  document.addEventListener('keydown',event=>{const dialog=document.querySelector('dialog.compat-modal[open]');if(!dialog)return;if(event.key==='Escape'){event.preventDefault();const cancel=new Event('cancel',{cancelable:true});if(dialog.dispatchEvent(cancel))dialog.close();}if(event.key==='Tab'){const nodes=[...dialog.querySelectorAll('button:not(:disabled),input,a[href]')];const index=nodes.indexOf(document.activeElement),next=(index+(event.shiftKey?-1:1)+nodes.length)%nodes.length;if(nodes[next]){event.preventDefault();nodes[next].focus();}}});
 }
})();
