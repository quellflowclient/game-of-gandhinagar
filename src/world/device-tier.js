// Phones keep the same character meshes with 512px color-only textures. Avoid
// decoding every outfit's normal/roughness atlas into scarce mobile GPU memory.
export function isMobileDevice(win=globalThis){
 return /Android|iPhone|iPad|iPod|Mobile/i.test(win.navigator?.userAgent||'')||(win.navigator?.maxTouchPoints>1&&/MacIntel|Macintosh/.test((win.navigator?.platform||'')+(win.navigator?.userAgent||'')))||!!win.matchMedia?.('(pointer:coarse)').matches||(win.innerWidth||1024)<700;
}
export const humanModelPath=(gender,win=globalThis)=>`/models/humans/${gender}${isMobileDevice(win)?'-mobile':''}.glb`;
