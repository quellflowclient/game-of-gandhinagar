import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import {riderContacts} from './vehicle-designs.js';
import {carModel} from './car-assets.js';

// Detailed, metre-scaled vehicles with independent paint, glazing, rubber,
// chrome, lamps and plates. Fixed parts never inherit a car's paint colour.
export function createVehicleModel(type,{occupied=true,design='commuter',detail='ride'}={}) {
  const paint=new THREE.MeshStandardMaterial({color:0xffffff,metalness:0.58,roughness:0.3});
  const glass=new THREE.MeshStandardMaterial({color:0x2c4450,metalness:0.4,roughness:0.12,side:THREE.DoubleSide,transparent:true,opacity:0.42,depthWrite:false});
  const rubber=new THREE.MeshStandardMaterial({color:0x171b1c,roughness:0.92});
  const chrome=new THREE.MeshStandardMaterial({color:0xa7b2b7,metalness:0.9,roughness:0.24});
  const head=new THREE.MeshStandardMaterial({color:0xe4ece8,emissive:0xcde1e3,emissiveIntensity:0.12,roughness:0.2});
  const tail=new THREE.MeshStandardMaterial({color:0x9f1c1c,emissive:0xff2b17,emissiveIntensity:0.15,roughness:0.35});
  const plate=new THREE.MeshStandardMaterial({map:T.textTexture(type==='bus'?['GANDHINAGAR']:['GJ 18 BR 2026'],{bg:'#e5e3d6',fg:'#242927',w:256,h:64,font:'700 36px sans-serif'}),roughness:0.85});
  const yellow=new THREE.MeshStandardMaterial({color:0xc7ac3f,metalness:0.2,roughness:0.6});
  const imported=carModel(type,{detail});
  const buckets=new Map();let motion=null,steeringPivot=null;
  const emit=(geo,m,x=0,y=0,z=0,ry=0)=>{
    geo.rotateY(ry);geo.translate(x,y,z);
    if(!geo.attributes.uv)geo.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count*2),2));
    const p=geo.index?geo.toNonIndexed():geo;if(p!==geo)geo.dispose();
    const key=`${m.uuid}:${motion?.id||'body'}`;
    if(!buckets.has(key))buckets.set(key,{material:m,motion,geometries:[]});buckets.get(key).geometries.push(p);
  };
  const box=(w,h,d,m,x,y,z,r=0)=>emit(new THREE.BoxGeometry(w,h,d),m,x,y,z,r);
  const rounded=(w,h,d,m,x,y,z,r=0.07)=>emit(new RoundedBoxGeometry(w,h,d,3,Math.min(r,w/2,h/2,d/2)),m,x,y,z);
  const beam=(a,b,r,m)=>{const x=new THREE.Vector3(...a),y=new THREE.Vector3(...b),d=y.clone().sub(x);const geo=new THREE.CylinderGeometry(r,r,d.length(),10);geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()));const mid=x.add(y).multiplyScalar(0.5);emit(geo,m,mid.x,mid.y,mid.z);};
  const axle=(radius,depth,m,x,y,z)=>{const geo=new THREE.CylinderGeometry(radius,radius,depth,32);geo.rotateZ(Math.PI/2);emit(geo,m,x,y,z);};
  const ring=(radius,tube,m,x,y,z)=>{const geo=new THREE.TorusGeometry(radius,tube,6,40);geo.rotateY(Math.PI/2);emit(geo,m,x,y,z);};
  const wheel=(x,z,r=0.31,depth=.21,steering=null)=>{
    motion={id:`wheel-${x}-${z}`,center:[x,r,z],radius:r,front:z>0,...(steering?{steeringCenter:steering.center,steeringAxis:steering.axis}:{})};
    const rim=r*.66;
    const profile=[[-.5,rim],[-.5,r*.84],[-.4,r*.96],[-.26,r],[.26,r],[.4,r*.96],[.5,r*.84],[.5,rim]].map(([a,b])=>new THREE.Vector2(b,a*depth));
    const tyre=new THREE.LatheGeometry(profile,40);tyre.rotateZ(Math.PI/2);emit(tyre,rubber,x,r,z);
    axle(rim,depth*.7,rubber,x,r,z);
    for(const side of [-1,1]){
      const face=x+side*depth*.51;
      ring(rim,.012,chrome,face,r,z);ring(r*.87,.003,rubber,face,r,z);
      axle(r*.48,.009,chrome,x+side*depth*.34,r,z);
      axle(r*.14,.025,chrome,face,r,z);
      for(let k=0;k<5;k++){const a=k*Math.PI*2/5;beam([face,r+Math.cos(a)*r*.13,z+Math.sin(a)*r*.13],[face,r+Math.cos(a+.12)*rim,z+Math.sin(a+.12)*rim],.021,chrome);}
    }
    motion=null;
  };
  // Wheel openings belong to the body silhouette, so the tyres and suspension
  // do not disappear inside a solid rounded box.
  const carShell=(w,l,m)=>{
    const shape=new THREE.Shape(),radius=.385;
    shape.moveTo(-l/2,.33);
    for(const z of [-l*.3,l*.3]){shape.lineTo(z-radius,.33);shape.absarc(z,.33,radius,Math.PI,0,true);}
    shape.lineTo(l/2,.33);shape.lineTo(l/2,.71);shape.quadraticCurveTo(l/2,.9,l/2-.2,.94);
    shape.lineTo(-l/2+.18,.94);shape.quadraticCurveTo(-l/2,.91,-l/2,.72);shape.closePath();
    const geo=new THREE.ExtrudeGeometry(shape,{depth:w-.08,bevelEnabled:true,bevelSize:.035,bevelThickness:.035,bevelSegments:3,steps:1,curveSegments:18});
    geo.rotateY(-Math.PI/2);geo.translate((w-.08)/2,0,0);emit(geo,m);
  };
  // Seated occupants (driver, passengers, riders) so no vehicle drives itself.
  const skin=new THREE.MeshStandardMaterial({color:0x8d5a3b,roughness:0.62});
  const hair=new THREE.MeshStandardMaterial({color:0x17120f,roughness:0.78});
  const shirts=[0xd9d4c7,0x3f5f86,0x8a3b35,0x56684a,0xe7e2d6].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:0.86}));
  const pants=new THREE.MeshStandardMaterial({color:0x2b2f38,roughness:0.9});
  const helmetMat=new THREE.MeshStandardMaterial({color:0x1d2124,metalness:0.3,roughness:0.35});
  let who=0;
  const sphere=(r,m,x,y,z,sy=1)=>{const g=new THREE.SphereGeometry(r,14,10);g.scale(1,sy,1);emit(g,m,x,y,z);};
  const person=(x,hip,z,{hands=null,astride=false,feet=null,helmet=false,arms=true}={})=>{
    if(!occupied)return;
    const shirt=shirts[who++%shirts.length];
    for(const side of [-1,1]){
      const knee=astride?[x+side*0.21,hip-0.08,z+0.36]:[x+side*0.11,hip+0.04,z+0.42];
      const foot=feet?[x+side*feet[0],feet[1],z+feet[2]]:[x+side*0.12,hip-0.44,z+0.5];
      beam([x+side*0.1,hip,z],knee,0.072,pants);beam(knee,foot,0.055,pants);box(0.1,0.07,0.22,hair,foot[0],foot[1]-0.02,foot[2]+0.06);
      if(arms){const sh=[x+side*0.2,hip+0.52,z-0.01],h=hands?[hands[0]*side+(hands[3]?x:0),hands[1],hands[2]]:[x+side*0.24,hip+0.12,z+0.18];
        const el=[(sh[0]+h[0])/2+side*0.05,(sh[1]+h[1])/2-0.08,(sh[2]+h[2])/2-0.05];
        beam(sh,el,0.05,shirt);beam(el,h,0.042,skin);sphere(0.045,skin,...h);}
    }
    rounded(0.38,0.56,0.23,shirt,x,hip+0.31,z-0.02,0.08);
    beam([x,hip+0.58,z],[x,hip+0.66,z+0.01],0.05,skin);
    sphere(0.105,skin,x,hip+0.76,z+0.02,1.12);
    if(helmet)sphere(0.142,helmetMat,x,hip+0.79,z+0.01,1.05);
    else{const cap=new THREE.SphereGeometry(0.112,14,8,0,Math.PI*2,0,Math.PI*0.5);cap.scale(1,1.05,1.05);emit(cap,hair,x,hip+0.79,z);}
  };
  if(imported){
    const contact=imported.rider;
    person(contact.pelvis[0],contact.pelvis[1],contact.pelvis[2],{hands:[contact.gripX,contact.barY,contact.barZ,true],feet:[contact.foot[0],contact.foot[1],contact.foot[2]-contact.pelvis[2]]});
  } else if(['premium','sedan','suv','hatch'].includes(type)) {
    const premium=type==='premium',suv=type==='suv',hatch=type==='hatch';
    const w=hatch?1.54:1.62,l=hatch?3.84:4.34,roof=suv?1.67:premium?1.4:1.47,base=.94;
    if(premium){paint.roughness=.22;paint.metalness=.72;}
    carShell(w,l,paint);
    rounded(w-.08,.09,l-.12,rubber,0,.28,0,.025);
    rounded(w-.15,.06,premium?1.27:1.14,paint,0,.96,1.36,.025);
    const wb=w*.47,wt=w*.39,zback=hatch?-1.64:suv?-1.6:-1.3,ztback=hatch?-1.12:suv?-1.08:-.73,ztfront=suv?.55:.43;
    const points=[[-wb,base,zback],[wb,base,zback],[-wb,base,1.01],[wb,base,1.01],[-wt,roof,ztback],[wt,roof,ztback],[-wt,roof,ztfront],[wt,roof,ztfront]],position=[];
    for(const i of [0,1,4,1,5,4,2,6,3,3,6,7,0,4,2,2,4,6,1,3,5,3,7,5])position.push(...points[i]);
    const cabin=new THREE.BufferGeometry();cabin.setAttribute('position',new THREE.Float32BufferAttribute(position,3));cabin.computeVertexNormals();emit(cabin,glass);
    rounded(wt*2+.04,.065,ztfront-ztback+.09,premium?rubber:paint,0,roof+.01,(ztfront+ztback)/2,.03);
    rounded(w-.22,.14,.3,rubber,0,.95,.74,.035);
    for(const side of [-1,1]) {
      beam([side*wb,base,zback],[side*wt,roof,ztback],.037,paint);
      beam([side*wb,base,1.01],[side*wt,roof,ztfront],.032,paint);
      beam([side*wb,base,-.22],[side*wt,roof,-.26],.028,rubber);
      beam([side*wb,.95,zback],[side*wb,.95,1.01],.009,chrome);
      for(const z of [-.68,.49]) {
        box(.009,.36,.008,rubber,side*(w/2+.004),.73,z-.27);
        rounded(.018,.026,.14,chrome,side*(w/2+.01),.89,z,.009);
      }
      rounded(.16,.09,.19,paint,side*(w/2+.02),1.08,.65,.025);
      box(.015,.06,.13,glass,side*(w/2+.1),1.08,.63);
      for(const z of [-l*.3,l*.3])wheel(side*(w/2-.07),z,.33,.19);
      rounded(.42,premium?.045:.1,.035,head,side*w*.32,.83,l/2+.036,.015);
      rounded(.42,premium?.045:.12,.035,tail,side*w*.32,.83,-l/2-.036,.015);
      rounded(.15,.055,.028,yellow,side*w*.38,.73,l/2+.04,.009);
      rounded(.18,.06,.12,chrome,side*.59,.34,-l/2,.018);
      if(suv){beam([side*.62,roof+.07,-.92],[side*.62,roof+.07,.49],.02,chrome);box(.022,.06,2.05,rubber,side*(w/2),.41,0);}
      rounded(.32,.42,.18,rubber,side*.36,.94,-.4,.05);
      rounded(.26,.18,.14,rubber,side*.36,1.23,-.43,.04);
    }
    rounded(w*.59,.24,.03,rubber,0,.61,l/2+.04,.035);
    for(const y of [.53,.6,.67])box(w*.55,.013,.012,chrome,0,y,l/2+.06);
    rounded(.38,.1,.02,plate,0,.43,l/2+.05,.008);
    // Box UVs face the rear naturally: rotating them would mirror the plate.
    rounded(.38,.1,.02,plate,0,.63,-l/2-.05,.008);
    if(premium)box(1.27,.018,.025,tail,0,.83,-l/2-.06);
    // Windscreen wipers, fuel flap and a real circular steering wheel.
    for(const x of [-.29,.32])beam([x,.958,.99],[x+.2,.995,.94],.009,rubber);
    box(.009,.13,.14,paint,w/2+.006,.79,-1.63);
    const steering=new THREE.TorusGeometry(.145,.018,6,24);steering.rotateX(-.35);emit(steering,rubber,-.36,1.07,.44);
    const hip=premium?.48:suv?.66:.53;
    person(-.36,hip,-.24,{hands:[.13,1.07,.41,true],feet:[.12,.42,.5]});
    if(!hatch)person(.36,hip,-.24,{feet:[.12,.42,.5]});
  } else if(type==='bus') {
    rounded(2.43,2.6,10.8,paint,0,1.64,0,0.14);
    rounded(2.26,0.14,10.5,chrome,0,2.98,0,0.06);
    for(const side of [-1,1]) {
      for(let z=-4.1;z<=3.8;z+=1.15)box(0.025,0.88,0.98,glass,side*1.225,2.23,z);
      box(0.03,0.1,10.2,rubber,side*1.229,1.62,0);
      for(const z of [-3.3,3.3])wheel(side*1.09,z,0.47);
      box(0.38,0.17,0.04,head,side*0.8,0.85,5.43);
      box(0.23,0.32,0.04,tail,side*0.92,0.85,-5.43);
    }
    box(2.1,1.13,0.045,glass,0,2.14,5.42);
    box(1.78,0.72,0.04,glass,0,2.17,-5.42);
    box(1.7,0.21,0.05,plate,0,2.85,5.43);
    box(0.04,1.9,0.94,rubber,-1.23,1.38,3.98);
    box(0.046,1.44,0.82,glass,-1.237,1.65,3.98);
    box(0.055,1.5,0.035,chrome,-1.24,1.6,3.98);
    box(1.4,0.3,0.035,rubber,0,0.6,5.43);
    person(-0.72,1.25,4.45,{hands:[0.16,1.75,4.85,true]});
    for(const [x,z] of [[0.7,3],[-0.7,1.6],[0.7,0.2],[0.7,-1.2],[-0.7,-2.6],[0.7,-3.6]])person(x,1.3,z,{arms:false});
  } else if(type==='bike'||type==='scooter') {
    const bike=type==='bike',classic=design==='classic'||design==='roadster',r=bike?.31:.25,frontZ=bike?.65:.62,rearZ=bike?-.64:-.6;
    steeringPivot={center:[0,.97,.39],axis:new THREE.Vector3(0,.97-r,.39-frontZ).normalize().toArray()};
    const steering={id:'front-steering',kind:'steer',center:steeringPivot.center,steeringAxis:steeringPivot.axis,radius:r,front:true};
    wheel(0,frontZ,r,bike?.115:.12,steeringPivot);wheel(0,rearZ,r,bike?.14:.13);
    // Steel chassis, paired fork tubes, swingarm and separate brake discs.
    for(const side of [-1,1]){
      motion=steering;
      beam([side*.08,r,frontZ],[side*.09,.97,.39],.022,chrome);
      motion=null;
      beam([side*.09,.55,-.08],[side*.09,r,rearZ],.025,rubber);
      beam([side*.11,.73,-.43],[side*.11,r,rearZ],.024,chrome);
      for(let k=0;k<7;k++)ring(.031,.007,chrome,side*.12,.39+k*.037,-.59+k*.012);
      motion=steering;
      beam([side*.27,1.02,.39],[side*.31,1.22,.36],.009,chrome);
      rounded(.1,.065,.035,rubber,side*.31,1.23,.37,.025);
      rounded(.075,.043,.012,glass,side*.31,1.235,.35,.014);
      beam([side*.2,1.015,.4],[side*.32,1.03,.42],.022,rubber);
      beam([side*.25,1.01,.44],[side*.31,1.015,.48],.007,chrome);
      rounded(.06,.04,.055,yellow,side*.22,.89,.52,.015);
      motion=null;
      rounded(.06,.04,.03,yellow,side*.18,.74,-.87,.012);
    }
    // Curved mudguards cover only the upper tyre arc.
    for(const [z,depth] of [[frontZ,.14],[rearZ,.17]]){
      motion=z===frontZ?steering:null;
      const fender=new THREE.TorusGeometry(r+.035,.026,5,28,Math.PI*.88);fender.rotateZ(Math.PI*.06);fender.rotateY(Math.PI/2);fender.scale(depth/.052,1,1);emit(fender,paint,0,r,z);
    }
    motion=null;
    if(bike){
      for(const side of [-1,1]){
        beam([side*.08,.81,-.41],[side*.08,.86,.27],.025,rubber);
        beam([side*.08,.86,.27],[side*.1,.44,-.05],.027,rubber);
        beam([side*.1,.44,-.05],[side*.08,.81,-.41],.025,rubber);
        rounded(.025,.22,.26,chrome,side*.14,.53,.02,.012);
        for(let k=0;k<6;k++)box(.03,.014,.25,rubber,side*.154,.45+k*.031,.02);
        beam([side*.16,.36,-.14],[side*.25,.36,-.14],.018,rubber);
        beam([side*.11,.42,.16],[side*.12,.28,-.23],.02,chrome);
      }
      const tank=new THREE.SphereGeometry(1,28,16);tank.scale(.175,.165,.285);emit(tank,paint,0,.83,.12);
      const cap=new THREE.CylinderGeometry(.036,.036,.012,20);emit(cap,chrome,0,.994,.12);
      rounded(.3,.095,.68,rubber,0,.835,-.31,.043);
      rounded(.26,.13,.22,paint,0,.74,-.69,.04);
      rounded(.12,.105,.49,chrome,-.21,.37,-.46,.04);
      axle(.038,.009,rubber,-.21,.37,-.71);
      for(const side of [-1,1])beam([side*.12,.84,-.51],[side*.14,.86,-.7],.015,chrome);
    }else{
      // Broad rear body, flat footboard and a sculpted leg shield.
      const rear=new THREE.SphereGeometry(1,28,16);rear.scale(.235,.24,.45);emit(rear,paint,0,.51,-.38);
      rounded(.34,.085,.69,rubber,0,.785,-.28,.04);
      rounded(.36,.065,.47,rubber,0,.32,.11,.025);
      const apron=new THREE.SphereGeometry(1,28,16);apron.scale(classic?.215:.195,.33,.085);emit(apron,paint,0,.66,.43);
      motion=steering;rounded(.26,.15,.14,paint,0,.98,.43,.05);motion=null;
      for(const side of [-1,1]){
        beam([side*.17,.29,-.08],[side*.17,.34,.28],.013,chrome);
        for(let k=0;k<4;k++)box(.012,.008,.24,rubber,side*(.055+k*.025),.356,.09);
        beam([side*.15,.77,-.56],[side*.18,.79,-.72],.015,chrome);
      }
      rounded(.1,.11,.32,rubber,-.17,.3,-.55,.035);
    }
    motion=steering;
    if(classic){
      const housing=new THREE.CylinderGeometry(.1,.1,.12,32);housing.rotateX(Math.PI/2);emit(housing,chrome,0,1.0,.48);
      const lens=new THREE.CircleGeometry(.086,32);emit(lens,head,0,1.0,.546);
    }else rounded(.18,.105,.065,head,0,.99,.52,.028);
    motion=null;
    rounded(.14,.055,.025,tail,0,.73,-.87,.012);
    box(.18,.08,.018,plate,0,.6,-.91);
    // Gauge cluster sits behind the lamp and faces the rider.
    motion=steering;
    rounded(.14,.045,.09,rubber,0,1.02,.355,.015);
    rounded(.1,.008,.055,glass,0,1.046,.355,.009);
    motion=null;
    person(0,bike?.87:.83,-.23,{astride:bike,hands:[.3,1.03,.42],feet:bike?[.22,.36,.09]:[.12,.36,.41],helmet:true});
  } else {
    // Reference: a green passenger auto with a yellow fabric canopy, curved
    // front cowl, raked windscreen and genuinely open step-through sides.
    paint.color.setHex(0x00894e);paint.metalness=.28;paint.roughness=.36;
    yellow.color.setHex(0xf7bd25);yellow.metalness=.04;yellow.roughness=.72;
    const seat=new THREE.MeshStandardMaterial({color:0x857967,roughness:.92});
    const amber=new THREE.MeshStandardMaterial({color:0xd89b27,roughness:.24});
    const surface=(rows,material)=>{
      const vertices=[],uv=[];
      for(let j=1;j<rows.length;j++)for(let i=1;i<rows[j].length;i++)for(const [r,c] of [[j-1,i-1],[j,i-1],[j-1,i],[j-1,i],[j,i-1],[j,i]]){vertices.push(...rows[r][c]);uv.push(c/(rows[j].length-1),r/(rows.length-1));}
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.computeVertexNormals();
      // Thin sheet metal and canvas have visible inner surfaces at the doors.
      material.side=THREE.DoubleSide;emit(geometry,material);
    };
    rounded(1.22,.13,2.17,rubber,0,.34,-.15,.035);
    rounded(1.17,.055,1.65,rubber,0,.43,-.18,.02);
    // Bulged nose; a continuous mesh rather than a full solid block.
    surface([[.45,.51,1.04],[.64,.61,1.07],[.66,.87,1.07],[.62,1.05,1.01]].map(([w,y,z])=>Array.from({length:25},(_,i)=>{const t=i/24*Math.PI;return[-w*Math.cos(t),y,z+.11*Math.sin(t)];})),paint);
    rounded(1.15,.13,.075,yellow,0,1.09,1.04,.035);
    // Sloped curved glazing and black rubber surround.
    const glazing=[];
    for(let j=0;j<=8;j++){const t=j/8,w=.59-.07*t;glazing.push(Array.from({length:17},(_,i)=>{const q=i/8-1;return[q*w,1.16+.58*t,1.055-.32*t+.035*(1-q*q)];}));}
    surface(glazing,glass);
    for(const side of [-1,1]){
      beam([side*.6,1.15,1.056],[side*.53,1.76,.73],.027,rubber);
      beam([side*.63,.87,.87],[side*.61,1.83,.63],.027,yellow);
      beam([side*.6,1.47,.83],[side*.68,1.61,.76],.011,rubber);
      rounded(.072,.19,.065,rubber,side*.679,1.68,.76,.03);
      rounded(.014,.15,.045,chrome,side*.715,1.68,.76,.009);
      // Headlights sit in separate black moulded bezels below the indicator.
      rounded(.38,.22,.075,rubber,side*.39,.875,1.127,.055);
      rounded(.31,.16,.012,chrome,side*.39,.875,1.17,.025);
      for(const dx of [-.075,.065])rounded(.115,.115,.014,head,side*.39+dx,.88,1.18,.024);
      rounded(.11,.05,.02,amber,side*.44,1.035,1.1,.012);
      // Rear quarter panels stop before the passenger door opening.
      rounded(.065,.52,.85,paint,side*.635,.69,-.83,.055);
      rounded(.065,.2,.57,paint,side*.635,.49,-.12,.04);
      beam([side*.61,.47,.48],[side*.61,.47,-1.12],.023,chrome);
      beam([side*.64,.92,-1.18],[side*.64,1.83,-1.17],.024,yellow);
      beam([side*.64,1.58,-.64],[side*.64,1.83,-.98],.018,rubber);
      beam([side*.64,1.82,-1.17],[side*.63,1.84,.64],.019,rubber);
      rounded(.14,.21,.03,tail,side*.5,.73,-1.286,.025);
      wheel(side*.57,-.78,.27,.17);
      // Black splash guards hang behind the rear tyres.
      box(.21,.22,.035,rubber,side*.57,.26,-1.11);
    }
    beam([-.59,1.15,1.057],[.59,1.15,1.057],.024,rubber);
    beam([-.53,1.76,.73],[.53,1.76,.73],.023,rubber);
    beam([-.23,1.18,1.1],[.28,1.57,.91],.012,rubber);
    beam([-.31,1.33,1.02],[.4,1.67,.85],.009,rubber);
    // Arched canvas roof, curved yellow rear cover and its small rear window.
    surface([.73,.54,-.3,-1.18,-1.26].map(z=>Array.from({length:25},(_,i)=>{const t=i/24*Math.PI;return[-.68*Math.cos(t),1.82+.15*Math.sin(t),z];})),yellow);
    rounded(1.3,.28,.055,yellow,0,1.66,-1.25,.04);
    rounded(1.25,.15,.055,yellow,0,1.12,-1.25,.03);
    for(const side of [-1,1])rounded(.19,.47,.055,yellow,side*.56,1.37,-1.25,.03);
    rounded(.91,.3,.018,glass,0,1.39,-1.257,.025);
    rounded(1.29,.44,.07,paint,0,.72,-1.245,.045);
    rounded(.29,.1,.018,plate,0,.55,-1.291,.01);
    rounded(.29,.1,.018,plate,0,.79,1.204,.01);
    rounded(.43,.1,.035,rubber,0,.95,1.19,.015);
    rounded(1.12,.16,.43,seat,0,.66,-.81,.055);
    rounded(1.13,.45,.13,seat,0,.96,-1.06,.05);
    rounded(.4,.13,.4,seat,0,.68,.23,.045);
    rounded(.4,.32,.11,seat,0,.92,.01,.04);
    rounded(.95,.13,.22,rubber,0,1.1,.78,.025);
    steeringPivot={center:[0,1.12,.66],axis:new THREE.Vector3(0,1.12-.275,.66-.96).normalize().toArray()};
    motion={id:'front-steering',kind:'steer',center:steeringPivot.center,steeringAxis:steeringPivot.axis,radius:.275,front:true};
    beam([0,.44,.89],[0,1.12,.66],.035,rubber);
    beam([-.26,1.13,.66],[.26,1.13,.66],.024,rubber);
    motion=null;wheel(0,.96,.275,.14,steeringPivot);
    motion={id:'front-steering',kind:'steer',center:steeringPivot.center,steeringAxis:steeringPivot.axis,radius:.275,front:true};
    const fender=new THREE.TorusGeometry(.31,.035,7,32,Math.PI);fender.rotateY(Math.PI/2);fender.scale(2.8,1,1);emit(fender,paint,0,.275,.96);
    motion=null;
    person(0,.76,.23,{hands:[.25,1.13,.66],feet:[.12,.43,.45]});
    person(-.29,.75,-.81,{arms:false,feet:[.12,.43,.47]});person(.29,.75,-.81,{arms:false,feet:[.12,.43,.47]});
  }

  const parts=[...(imported?.parts||[])];
  for(const {material,motion,geometries} of buckets.values()){parts.push({material,motion,geometry:mergeGeometries(geometries,false),paint:material===paint&&type!=='auto'});geometries.forEach(g=>g.dispose());}
  const rider=imported?.rider||riderContacts(type,design);
  if(rider)rider.steeringPivot=steeringPivot;
  return {parts,rider,physics:imported?.physics,setNight(on){imported?.setNight(on);head.emissiveIntensity=on?2.3:0.12;tail.emissiveIntensity=on?1.8:0.15;}};
}
