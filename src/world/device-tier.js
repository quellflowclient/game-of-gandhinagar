// Phones/tablets get 1024px human textures: the 2048px set decodes to ~770 MB of
// GPU/RAM, which makes iOS Safari kill the tab ("page keeps reloading / won't open").
export function isMobileDevice(win=globalThis){
 return /Android|iPhone|iPad|iPod|Mobile/i.test(win.navigator?.userAgent||'')||!!win.matchMedia?.('(pointer:coarse)').matches||(win.innerWidth||1024)<700;
}
export const humanModelPath=(gender,win=globalThis)=>`/models/humans/${gender}${isMobileDevice(win)?'-lite':''}.glb`;
