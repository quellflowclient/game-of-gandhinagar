// Keys travel over the existing authenticated signalling channel, never the relay.
import {encodeVoice,decodeVoice} from './voice-relay-codec.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuidBytes(id){
  if(!uuid.test(id))throw Error('Invalid player identity');
  return Uint8Array.from(id.replaceAll('-','').match(/../g),s=>parseInt(s,16));
}
export function bytesUuid(bytes){
  if(bytes.length!==16)throw Error('Invalid player identity');
  const s=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
  return s.slice(0,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16)+'-'+s.slice(16,20)+'-'+s.slice(20);
}
export async function createVoiceCipher(userId,scope,cryptoAPI=globalThis.crypto){
  uuidBytes(userId);userId=userId.toLowerCase();
  const subtle=cryptoAPI?.subtle;if(!subtle)throw Error('Voice needs HTTPS and browser encryption support.');
  const pair=await subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveKey']);
  const publicKey=await subtle.exportKey('jwk',pair.publicKey),peers=new Map(),text=new TextEncoder();
  const aad=(from,to)=>text.encode('bro-render-voice-v1|'+scope+'|'+from+'|'+to);
  return {publicKey,peers,
    async addPeer(id,jwk){
      uuidBytes(id);id=id.toLowerCase();
      if(id===userId||jwk?.kty!=='EC'||jwk.crv!=='P-256'||typeof jwk.x!=='string'||
        typeof jwk.y!=='string'||jwk.x.length>48||jwk.y.length>48)throw Error('Invalid voice key');
      const tag=jwk.x+':'+jwk.y;if(peers.get(id)?.tag===tag)return;
      const pub=await subtle.importKey('jwk',{kty:'EC',crv:'P-256',x:jwk.x,y:jwk.y},{name:'ECDH',namedCurve:'P-256'},false,[]);
      const key=await subtle.deriveKey({name:'ECDH',public:pub},pair.privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
      peers.set(id,{key,tag,sent:0,received:-1,busy:false});
    },
    removePeer(id){peers.delete(id);},
    async encrypt(id,samples){
      const p=peers.get(id);if(!p||p.busy||p.sent>=0xffffffff)return null;p.busy=true;
      try{
        const block=encodeVoice(samples),plain=new Uint8Array(4+block.length);new DataView(plain.buffer).setUint32(0,p.sent++);plain.set(block,4);
        const iv=cryptoAPI.getRandomValues(new Uint8Array(12));
        const encrypted=new Uint8Array(await subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(userId,id)},p.key,plain));
        const out=new Uint8Array(28+encrypted.length);out.set(uuidBytes(id));out.set(iv,16);out.set(encrypted,28);return out;
      }finally{p.busy=false;}
    },
    async decrypt(packet){
      const bytes=packet instanceof Uint8Array?packet:new Uint8Array(packet);
      if(bytes.length!==372)throw Error('Invalid encrypted voice frame');
      const id=bytesUuid(bytes.subarray(0,16)),p=peers.get(id);if(!p)return null;
      const plain=new Uint8Array(await subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(16,28),additionalData:aad(id,userId)},p.key,bytes.subarray(28)));
      const seq=new DataView(plain.buffer).getUint32(0);if(seq<=p.received)return null;
      const samples=decodeVoice(plain.subarray(4));p.received=seq;return {id,samples};
    }
  };
}
