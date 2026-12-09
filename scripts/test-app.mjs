import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createPushHandler,validSubscription} from '../api/push.js';
import {humanModelPath,isMobileDevice,isLowEndDevice} from '../src/world/device-tier.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
globalThis.ProgressEvent??=class{constructor(type,props){Object.assign(this,props);}};

const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}};
assert(validSubscription(sub));for(const endpoint of ['http://fcm.googleapis.com/test','https://evil.example/test','https://fcm.googleapis.com.evil.test/test','https://127.0.0.1/test','https://fcm.googleapis.com:8080/test'])assert(!validSubscription({...sub,endpoint}));
assert(isMobileDevice({navigator:{userAgent:'Macintosh',platform:'MacIntel',maxTouchPoints:5},innerWidth:1024}),'iPad desktop user agents still get the memory budget');
assert.match(humanModelPath('male',{navigator:{userAgent:'iPhone'}}),/-mobile.glb$/);
assert.match(humanModelPath('male',{navigator:{userAgent:'Android Mobile',deviceMemory:8,hardwareConcurrency:8},innerWidth:390}),/-lite.glb$/);
assert.equal(isLowEndDevice({navigator:{userAgent:'Android Mobile',deviceMemory:8,hardwareConcurrency:8},innerWidth:390}),false);
assert.equal(isLowEndDevice({navigator:{userAgent:'Android Mobile',deviceMemory:4,hardwareConcurrency:4},innerWidth:390}),true);
let totalTextureBytes=0;
for(const gender of ['male','female']){
 const parse=name=>{const data=fs.readFileSync(new URL(`../public/models/humans/${name}.glb`,import.meta.url)),length=data.readUInt32LE(12);return {json:JSON.parse(data.subarray(20,20+length)),binary:data.subarray(28+length)};};
 const mobile=parse(`${gender}-mobile`),original=parse(`${gender}-lite`);
 assert.equal(mobile.json.meshes.length,original.json.meshes.length);assert.equal(mobile.json.skins.length,original.json.skins.length);
 assert.deepEqual(mobile.json.accessors.map(a=>[a.count,a.type]),original.json.accessors.map(a=>[a.count,a.type]),'Keep the original rig, mesh and animation accessors');
 for(const image of mobile.json.images){const view=mobile.json.bufferViews[image.bufferView],data=mobile.binary.subarray(view.byteOffset,view.byteOffset+view.byteLength);assert.equal(image.mimeType,'image/png');const width=data.readUInt32BE(16),height=data.readUInt32BE(20);assert(width<=512&&height<=512);totalTextureBytes+=width*height*4;}
 for(const material of mobile.json.materials){assert(!material.normalTexture&&!material.pbrMetallicRoughness.metallicRoughnessTexture);}
 const json=structuredClone(mobile.json);delete json.images;delete json.textures;delete json.samplers;
 json.materials=json.materials.map(m=>({name:m.name}));json.buffers=[{byteLength:mobile.binary.length,uri:`data:application/octet-stream;base64,${mobile.binary.toString('base64')}`}];
 const gltf=await new GLTFLoader().parseAsync(JSON.stringify(json),'');assert(gltf.scene.children.length&&gltf.animations.length,'Mobile mesh, sparse morph targets and animations fully decode');
}
assert(totalTextureBytes<=20*1048576,`Phone outfit color textures fit 20 MiB, found ${totalTextureBytes/1048576}`);
const manifest=JSON.parse(fs.readFileSync(new URL('../public/manifest.webmanifest',import.meta.url)));assert.equal(manifest.display,'standalone');assert.equal(manifest.scope,'/');for(const icon of manifest.icons)assert(fs.existsSync(new URL('../public'+icon.src,import.meta.url)));

const sender='10000000-0000-4000-8000-000000000001',other='20000000-0000-4000-8000-000000000002';
const env={SUPABASE_URL:'https://database.test',SUPABASE_SERVICE_ROLE_KEY:'server-secret',VAPID_PUBLIC_KEY:'public',VAPID_PRIVATE_KEY:'private',VAPID_SUBJECT:'mailto:admin@example.com'};
let eventSender=sender,duplicate=false,expired=false,sent=[],writes=[];
const fetcher=async(url,options={})=>{
 if(url.endsWith('/auth/v1/user'))return Response.json({id:sender});
 if(url.includes('/messages?')){assert.equal(options.headers.Authorization,'Bearer user-token');return Response.json([{id:1,sender:eventSender,thread:'thread1',created_at:new Date().toISOString()}]);}
 if(url.includes('/waves?'))return Response.json([{id:2,sender:eventSender,target:other,created_at:new Date().toISOString()}]);
 if(url.endsWith('/rpc/notification_dispatch_configured'))return Response.json(true);
 if(url.endsWith('/rpc/wake_notification_dispatch')){writes.push('wake');return Response.json(null);}
 if(url.includes('/threads?'))return Response.json([{a:sender,b:other}]);
 if(url.endsWith('/push_deliveries'))return new Response(null,{status:duplicate?409:201});
 if(url.includes('/push_subscriptions?')&&options.method==='DELETE'){writes.push(url);return new Response(null,{status:204});}
 if(url.includes('/push_subscriptions?')&&options.method==='POST'){writes.push(JSON.parse(options.body));return new Response(null,{status:201});}
 if(url.includes('/push_subscriptions?')){assert(url.includes(`user_id=eq.${other}`),'Only the real thread recipient receives a DM push');return Response.json([{endpoint:sub.endpoint,...sub.keys}]);}
 throw Error(`Unexpected request ${url}`);
};
const handler=createPushHandler(env,{fetcher,send:async(subscription,payload)=>{if(expired)throw {statusCode:410};sent.push(JSON.parse(payload));}});
async function invoke(body,authorization='Bearer user-token',method='POST',handle=handler){let status,bodyOut;await handle({method,headers:{authorization},body},{setHeader(){},status(value){status=value;return this;},json(value){bodyOut=value;}});return {status,body:bodyOut};}
assert.equal((await invoke({action:'subscribe',subscription:sub})).status,200);assert.equal(writes[0].user_id,sender);
assert.equal((await invoke({action:'subscribe',subscription:{...sub,endpoint:'https://localhost/internal'}})).status,400);
assert.equal((await invoke({action:'event',kind:'message',id:1},'')).status,401);
eventSender=other;assert.equal((await invoke({action:'event',kind:'message',id:1})).status,403);assert.equal(sent.length,0);
eventSender=sender;assert.equal((await invoke({action:'event',kind:'message',id:1,recipient:'attacker',body:'forged text'})).body.queued,true);assert.equal(sent.length,0);assert(writes.includes('wake'),'Messages wake the durable server queue');
assert.equal((await invoke({action:'event',kind:'wave',id:2,recipient:'attacker',body:'forged text'})).status,200);assert.equal(sent.length,1);assert(!JSON.stringify(sent).includes('forged text'));assert.equal(sent[0].tag,`bro-wave:${sender}`);
duplicate=true;assert.equal((await invoke({action:'event',kind:'wave',id:2})).body.sent,0);assert.equal(sent.length,1);
duplicate=false;expired=true;await invoke({action:'event',kind:'wave',id:2});assert(writes.some(w=>typeof w==='string'&&w.includes('endpoint=eq.')),'Remove expired subscriptions');
assert.equal((await invoke({},'', 'GET',createPushHandler({}))).body.configured,false);

// Exercise actual worker handlers without a browser permission prompt.
const handlers={},shown=[],opened=[];
const worker={location:{origin:'https://game.test'},registration:{showNotification:async(...args)=>shown.push(args)},addEventListener:(name,handler)=>handlers[name]=handler,clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)}};
vm.runInNewContext(fs.readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self:worker,URL,caches:{},fetch(){},console});
let task;handlers.push({data:{json:()=>({title:'Message',url:'https://evil.test/'})},waitUntil:value=>task=value});await task;assert.equal(shown[0][1].data.url,'https://game.test/');
handlers.notificationclick({notification:{close(){},data:{url:'https://evil.test/'}},waitUntil:value=>task=value});await task;assert.deepEqual(opened,['https://game.test/']);
worker.clients.matchAll=async()=>[{visibilityState:'visible'}];handlers.push({data:{json:()=>({})},waitUntil:value=>task=value});await task;assert.equal(shown.length,2,'Every userVisibleOnly push displays a notification, including on iOS');
let intercepted=false;handlers.fetch({request:{url:'https://game.test/api/private',method:'GET'},respondWith(){intercepted=true;}});assert(!intercepted,'Private APIs never enter the worker cache');
console.log(`App passed: manifest/icons, ${(totalTextureBytes/1048576).toFixed(1)} MiB phone textures with intact rigs, authenticated push recipients, replay suppression, expired cleanup, safe notification links and private-cache exclusions.`);
