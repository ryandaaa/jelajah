'use strict';
// Independent implementation of the documented Mozilla Autopush JSON
// protocol and RFC 8291 / RFC 8188 (aes128gcm, one record). No third-party
// push client or cryptographic implementation is bundled.
const crypto=require('node:crypto');
const ENDPOINT='wss://push.services.mozilla.com/';
const b64=b=>Buffer.from(b).toString('base64url');
function decode(v,limit=16384){if(typeof v!=='string'||v.length>limit||!/^[-_A-Za-z0-9]*$/.test(v))throw Error('Invalid base64url');const b=Buffer.from(v,'base64url');if(b64(b)!==v)throw Error('Noncanonical base64url');return b}
function validKey(v){try{const b=decode(v,90);return b.length===65&&b[0]===4&&crypto.ECDH.convertKey(b,'prime256v1',undefined,undefined,'uncompressed').equals(b)}catch{return false}}
function makeKeys(){const ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();return {privateKey:b64(Buffer.concat([Buffer.alloc(32-ecdh.getPrivateKey().length),ecdh.getPrivateKey()])),p256dh:b64(ecdh.getPublicKey()),auth:b64(crypto.randomBytes(16))}}
// Legacy single-record aesgcm, draft-ietf-webpush-encryption-04.
// Only authenticated ciphertext is accepted. No guesswork or plaintext fallback.
function parameter(header,name){
 if(typeof header!=='string'||header.length>2048||header.includes(','))throw Error('Invalid encryption header');
 const parts=header.split(';').map(v=>v.trim()),matches=parts.filter(v=>v.slice(0,v.indexOf('=')).toLowerCase()===name);
 if(matches.length!==1)throw Error('Missing or ambiguous encryption parameter');
 const value=matches[0].slice(matches[0].indexOf('=')+1);
 return value.startsWith('"')&&value.endsWith('"')?value.slice(1,-1):value
}
function decryptLegacy(data,headers,keys){
 const payload=decode(data,10000);if(payload.length<18||payload.length>8192)throw Error('Invalid legacy payload');
 const enc=headers.encryption;
 const ck=headers.crypto_key??headers['crypto-key'];
 if(headers.crypto_key&&headers['crypto-key']&&headers.crypto_key!==headers['crypto-key'])throw Error('Ambiguous crypto key');
 const salt=decode(parameter(enc,'salt'),24),senderEncoded=parameter(ck,'dh'),sender=decode(senderEncoded,90);
 const pub=decode(keys.p256dh,90),auth=decode(keys.auth,24);
 if(salt.length!==16||!validKey(senderEncoded)||!validKey(keys.p256dh)||auth.length!==16)throw Error('Invalid encryption key');
 const rsParts=enc.split(';').map(v=>v.trim()).filter(v=>/^rs=/i.test(v));
 const rs=rsParts.length?Number(parameter(enc,'rs')):4096;
 if(!Number.isSafeInteger(rs)||rs<3||rs>65536||payload.length-16>=rs)throw Error('Unsupported legacy record size');
 const receiver=crypto.createECDH('prime256v1');receiver.setPrivateKey(decode(keys.privateKey,48));if(!receiver.getPublicKey().equals(pub))throw Error('Mismatched subscription key');
 const len=Buffer.from([0,65]),ctx=Buffer.concat([Buffer.from('P-256\0'),len,pub,len,sender]);
 const hkdf=(ikm,s,info,n)=>Buffer.from(crypto.hkdfSync('sha256',ikm,s,info,n));
 const ikm=hkdf(receiver.computeSecret(sender),auth,Buffer.from('Content-Encoding: auth\0'),32);
 const key=hkdf(ikm,salt,Buffer.concat([Buffer.from('Content-Encoding: aesgcm\0'),ctx]),16);
 const nonce=hkdf(ikm,salt,Buffer.concat([Buffer.from('Content-Encoding: nonce\0'),ctx]),12);
 const dec=crypto.createDecipheriv('aes-128-gcm',key,nonce);dec.setAuthTag(payload.subarray(-16));
 const plain=Buffer.concat([dec.update(payload.subarray(0,-16)),dec.final()]);
 if(plain.length<2)throw Error('Invalid legacy plaintext');const padding=plain.readUInt16BE(0);
 if(padding>plain.length-2||plain.subarray(2,2+padding).some(v=>v!==0))throw Error('Invalid legacy padding');
 return new TextDecoder('utf-8',{fatal:true}).decode(plain.subarray(2+padding))
}
function decrypt(data,headers,keys){
 if(data==null||data==='')return '';
 if(headers?.encoding==='aesgcm')return decryptLegacy(data,headers,keys);
 if(headers?.encoding!=='aes128gcm')throw Error('Unsupported content encoding');
 const payload=decode(data,10000);if(payload.length<103||payload.length>8192)throw Error('Invalid push length');
 const salt=payload.subarray(0,16),rs=payload.readUInt32BE(16),idlen=payload[20];
 if(idlen!==65||rs<18||payload.length-86>rs)throw Error('Invalid record');
 const sender=payload.subarray(21,86),cipher=payload.subarray(86),pub=decode(keys.p256dh,90),auth=decode(keys.auth,24);
 if(!validKey(keys.p256dh)||sender[0]!==4||auth.length!==16)throw Error('Invalid subscription key');
 const receiver=crypto.createECDH('prime256v1');receiver.setPrivateKey(decode(keys.privateKey,48));if(!receiver.getPublicKey().equals(pub))throw Error('Mismatched subscription key');
 const hkdf=(ikm,s,info,n)=>Buffer.from(crypto.hkdfSync('sha256',ikm,s,info,n));
 const ikm=hkdf(receiver.computeSecret(sender),auth,Buffer.concat([Buffer.from('WebPush: info\0'),pub,sender]),32);
 const key=hkdf(ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16),nonce=hkdf(ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12);
 const dec=crypto.createDecipheriv('aes-128-gcm',key,nonce);dec.setAuthTag(cipher.subarray(-16));
 const plain=Buffer.concat([dec.update(cipher.subarray(0,-16)),dec.final()]);let end=plain.length-1;
 while(end>=0&&plain[end]===0)end--;if(plain[end]!==2)throw Error('Invalid record delimiter');
 // CDP delivery accepts a UTF-8 string, not arbitrary opaque binary bytes.
 return new TextDecoder('utf-8',{fatal:true}).decode(plain.subarray(0,end))
}
function validEndpoint(value){try{const u=new URL(value);return u.origin==='https://updates.push.services.mozilla.com'&&!u.username&&!u.password&&!u.hash&&/^\/wpush\/v[12]\/[A-Za-z0-9_-]+$/.test(u.pathname)&&!u.search&&u.href.length<3000}catch{return false}}
const validUAID=x=>typeof x==='string'&&/^[0-9a-f]{32}$/i.test(x);
class Transport{
 constructor({uaid='',onHello,onMessage,makeSocket=()=>new WebSocket(ENDPOINT)}){this.uaid=uaid;this.onHello=onHello;this.onMessage=onMessage;this.makeSocket=makeSocket;this.socket=null;this.waiting=new Map();this.retry=null;this.delay=1000;this.closed=false;this.ready=false;this.starting=null;this.heartbeat=null}
 send(obj){if(this.socket?.readyState!==1)throw Error('Push service disconnected');this.socket.send(JSON.stringify(obj))}
 start(){
  if(this.closed)return Promise.reject(Error('Push disabled'));
  if(this.ready)return Promise.resolve();
  if(this.starting)return this.starting;
  clearTimeout(this.retry);this.retry=null;
  this.starting=new Promise((resolve,reject)=>{
   let ws;try{ws=this.makeSocket()}catch(e){reject(e);return}
   this.socket=ws;
   let timer=setTimeout(()=>{if(this.socket===ws){ws.close();reject(Error('Push connection timed out'))}},12000);
   let settled=false;const fail=()=>{clearTimeout(timer);if(this.socket!==ws)return;this.ready=false;this.socket=null;clearInterval(this.heartbeat);for(const p of this.waiting.values()){clearTimeout(p.timer);p.reject(Error('Push connection lost'))}this.waiting.clear();if(!settled){settled=true;reject(Error('Push service disconnected'))}if(!this.closed)this.schedule()};
   ws.addEventListener('open',()=>{try{this.send({messageType:'hello',use_webpush:true,...(this.uaid?{uaid:this.uaid}:{})})}catch{ws.close()}});
   ws.addEventListener('close',fail);
   ws.addEventListener('error',()=>{try{ws.close()}catch{}fail()});
   ws.addEventListener('message',event=>{
    if(this.socket!==ws||typeof event.data!=='string'||event.data.length>20000)return;
    let m;try{m=JSON.parse(event.data)}catch{return}
    if(m.messageType==='hello'){
     if(this.ready||m.status!==200||!validUAID(m.uaid)){ws.close();return}
     try{this.onHello(m.uaid,this.uaid);this.uaid=m.uaid}catch{ws.close();return}
     clearTimeout(timer);settled=true;this.ready=true;this.delay=1000;resolve();this.heartbeat=setInterval(()=>{try{this.send({})}catch{ws.close()}},300000);this.heartbeat.unref?.();return
    }
    if(!this.ready)return;
    const k=m.messageType+':'+m.channelID,p=this.waiting.get(k);
    if(p){this.waiting.delete(k);clearTimeout(p.timer);if(m.status===200)p.resolve(m);else p.reject(Error('Push service rejected request'));return}
    if(m.messageType==='notification'&&typeof m.channelID==='string'&&typeof m.version==='string'&&m.version.length<2000){
     Promise.resolve().then(()=>this.onMessage(m)).then(code=>{if(this.socket===ws&&this.ready)this.send({messageType:'ack',updates:[{channelID:m.channelID,version:m.version,code:code||100}]})}).catch(()=>{});
    }
   })
  }).finally(()=>{this.starting=null});
  return this.starting
 }
 schedule(){if(this.closed||this.retry)return;const delay=this.delay+Math.random()*1000;this.delay=Math.min(60000,this.delay*2);this.retry=setTimeout(()=>{this.retry=null;this.start().catch(()=>this.schedule())},delay);this.retry.unref?.()}
 async request(type,channelID,extra={}){await this.start();const k=type+':'+channelID;if(this.waiting.has(k))throw Error('Pending push operation');return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.waiting.delete(k);reject(Error('Push request timed out'))},10000);this.waiting.set(k,{resolve,reject,timer});try{this.send({messageType:type,channelID,...extra})}catch(e){clearTimeout(timer);this.waiting.delete(k);reject(e)}})}
 async register(channelID,key){if(!validKey(key))throw Error('Invalid VAPID key');const m=await this.request('register',channelID,{key});if(!validEndpoint(m.pushEndpoint))throw Error('Unrecognized push endpoint');return m.pushEndpoint}
 async unregister(channelID){await this.request('unregister',channelID,{code:200});return true}
 close(){this.closed=true;clearTimeout(this.retry);clearInterval(this.heartbeat);this.ready=false;for(const p of this.waiting.values()){clearTimeout(p.timer);p.reject(Error('Push disabled'))}this.waiting.clear();try{this.socket?.close()}catch{}}
}
module.exports={Transport,makeKeys,decrypt,validKey,validEndpoint,validUAID,b64,decode};
