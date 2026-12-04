// Designs share the conservative driving footprints in driving.js.
export const VEHICLE_DESIGNS = {
  bike: [
    {id:'sport',name:'Sport bike',detail:'Sculpted fairing · split seat',color:0x314b65},
    {id:'commuter',name:'Commuter bike',detail:'Upright tank · long saddle',color:0x683c35},
    {id:'roadster',name:'Classic roadster',detail:'Round headlamp · chrome exhaust',color:0x344b41},
  ],
  scooter: [
    {id:'activa',name:'Activa-style scooter',detail:'Step-through body · everyday ride',color:0xd4d7d4},
    {id:'classic',name:'Classic scooter',detail:'Rounded apron · circular headlamp',color:0x738e8b},
  ],
  car: [
    {id:'premium',name:'Electric GT coupe',detail:'Long bonnet · two doors · low roof',color:0x506775},
    {id:'sedan',name:'Family sedan',detail:'Separate boot · chrome grille',color:0xb6b9b7},
    {id:'hatch',name:'City hatchback',detail:'Compact body · short rear overhang',color:0x70423d},
    {id:'suv',name:'Urban SUV',detail:'High roof · roof rails',color:0x555e4b},
  ],
};
export function vehicleDesign(type,id){return VEHICLE_DESIGNS[type]?.find(d=>d.id===id)||VEHICLE_DESIGNS[type]?.[0]||null;}

export function riderContacts(type,design){
 if(type==='auto')return{pelvis:[0,.76,.23],lean:.08,gripX:.25,barY:1.13,barZ:.66,foot:[.12,.43,.68]};
 if(type==='bike')return design==='sport'?{pelvis:[0,.93,-.12],lean:.52,gripX:.27,barY:1.01,barZ:.39,foot:[.19,.35,-.15]}:{pelvis:[0,.93,-.12],lean:.43,gripX:.3,barY:1.03,barZ:.42,foot:[.22,.36,-.14]};
 if(type==='scooter')return design==='activa'?{pelvis:[0,.88,-.08],lean:.32,gripX:.29,barY:1.04,barZ:.43,foot:[.12,.34,.17]}:{pelvis:[0,.89,-.08],lean:.32,gripX:.3,barY:1.03,barZ:.42,foot:[.12,.36,.18]};
 return null;
}
