// Each call/table owns a hold, so one ending cannot resume another's music.
export function createVoiceFocus(app){
 const owner=Symbol('voice');let output=null;
 const apply=()=>output?.(app.sound?.state?.on===false);
 app.sound?.onChange?.(apply);
 return {
  hold(active){globalThis.window?.gogMusic?.hold?.(owner,!!active);},
  output(fn){output=fn;apply();},
  release(){globalThis.window?.gogMusic?.hold?.(owner,false);output=null;}
 };
}
