// Weak phones keep the same character meshes with 512px color-only textures.
// Better-equipped phones can use the shipped 1024px normal/roughness variant
// for a more natural person close-up without changing geometry or draw count.
export function isMobileDevice(win=globalThis){
 return /Android|iPhone|iPad|iPod|Mobile/i.test(win.navigator?.userAgent||'')||(win.navigator?.maxTouchPoints>1&&/MacIntel|Macintosh/.test((win.navigator?.platform||'')+(win.navigator?.userAgent||'')))||!!win.matchMedia?.('(pointer:coarse)').matches||(win.innerWidth||1024)<700;
}
export function prefersDetailedHumans(win=globalThis){
 const memory=Number(win.navigator?.deviceMemory||0),cores=Number(win.navigator?.hardwareConcurrency||0);
 return !isMobileDevice(win)||(memory>=6&&cores>=6);
}
// Mobile is a form factor, not a performance diagnosis. Keep conservative
// settings for phones that do not expose enough GPU/CPU headroom, while giving
// modern 6GB+/6-core phones the same crisp lighting path as desktop.
export function isLowEndDevice(win=globalThis){
 if(!isMobileDevice(win))return false;
 const memory=Number(win.navigator?.deviceMemory||0),cores=Number(win.navigator?.hardwareConcurrency||0);
 return !memory||!cores||memory<6||cores<6;
}
export const humanModelPath=(gender,win=globalThis)=>`/models/humans/${gender}${isMobileDevice(win)?(prefersDetailedHumans(win)?'-lite':'-mobile'):''}.glb`;
