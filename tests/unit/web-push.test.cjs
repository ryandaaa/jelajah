'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {makeKeys,decrypt,b64,validKey,validEndpoint,Transport}=require('../../app/main/push/web-push-transport.cjs');
const {PushStore,scopeOrigin}=require('../../app/main/push/web-push-store.cjs');
const {PushService}=require('../../app/main/push/web-push-service.cjs');
function encrypted(text,receiver){
 const ua=Buffer.from(receiver.p256dh,'base64url'),auth=Buffer.from(receiver.auth,'base64url'),sender=crypto.createECDH('prime256v1');sender.generateKeys();const salt=crypto.randomBytes(16);
 const derive=(secret,s,info,n)=>Buffer.from(crypto.hkdfSync('sha256',secret,s,info,n));
 const ikm=derive(sender.computeSecret(ua),auth,Buffer.concat([Buffer.from('WebPush: info\0'),ua,sender.getPublicKey()]),32);
 const key=derive(ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16),nonce=derive(ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12);
 const cipher=crypto.createCipheriv('aes-128-gcm',key,nonce),record=Buffer.concat([cipher.update(Buffer.concat([Buffer.from(text),Buffer.from([2,0,0])])),cipher.final(),cipher.getAuthTag()]);
 const header=Buffer.alloc(21);salt.copy(header);header.writeUInt32BE(4096,16);header[20]=65;
 return b64(Buffer.concat([header,sender.getPublicKey(),record]))
}
test('RFC 8291 payload decrypt verifies authentication and rejects malformed or wrong keys',()=>{
 const keys=makeKeys(),payload=encrypted('Web Push: 日本語',keys), headers={encoding:'aes128gcm'};
 assert.equal(decrypt(payload,headers,keys),'Web Push: 日本語');
 assert.throws(()=>decrypt(payload,headers,makeKeys()));
 const changed=Buffer.from(payload,'base64url');changed[changed.length-1]^=1;assert.throws(()=>decrypt(b64(changed),headers,keys));
 assert.throws(()=>decrypt(payload,{encoding:'aesgcm'},keys));
 assert.throws(()=>decrypt('a',headers,keys));assert.equal(decrypt('',{},keys),'');
 assert.ok(validKey(keys.p256dh));assert.ok(!validKey('abc'));assert.ok(!validKey(b64(Buffer.alloc(65))));
 assert.ok(validEndpoint('https://updates.push.services.mozilla.com/wpush/v2/synthetic'));assert.ok(!validEndpoint('https://example.org/wpush/v2/synthetic'));
 assert.equal(scopeOrigin('https://example.org/a/'),'https://example.org');assert.equal(scopeOrigin('http://example.org/'),null);assert.equal(scopeOrigin('https://evil@example.org/'),null);
});
function adapter(){const key=crypto.randomBytes(32);let on=true;return {available:()=>on,lock:()=>on=false,wrap:s=>{let iv=crypto.randomBytes(12),e=crypto.createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,e.update(s),e.final(),e.getAuthTag()])},unwrap:b=>{let d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString()}}}
test('encrypted subscription store is atomic, scope-specific and fail-closed with locked keyring',{skip:process.platform!=='linux'?'Linux-only keyring feature':false},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jelajah-push-test-')),file=path.join(dir,'push.enc'),a=adapter();try{
 const store=new PushStore(file,a),keys=makeKeys(),key=makeKeys().p256dh,channels=[crypto.randomUUID(),crypto.randomUUID()],rows=['https://example.org/a/','https://elsewhere.org/'].map((scope,i)=>({scope,channel:channels[i],key,endpoint:'https://updates.push.services.mozilla.com/wpush/v2/synthetic'+i,keys:makeKeys()}));
 const data={version:1,uaid:'a'.repeat(32),rows,pending:[]};store.write(data);assert.deepEqual(new PushStore(file,a).read(),data);assert.equal(fs.statSync(file).mode&0o777,0o600);assert.ok(!fs.readFileSync(file).includes(Buffer.from('example.org')));
 assert.throws(()=>store.write({...data,rows:[rows[0],rows[0]]}));a.lock();assert.throws(()=>store.read());assert.throws(()=>store.write(data));
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
class Socket extends EventTarget{
 constructor(){super();this.readyState=0;this.sent=[];queueMicrotask(()=>{this.readyState=1;this.dispatchEvent(new Event('open'))})}
 send(raw){const m=JSON.parse(raw);this.sent.push(m);let result;if(m.messageType==='hello')result={messageType:'hello',status:200,uaid:'a'.repeat(32)};if(m.messageType==='register')result={messageType:'register',channelID:m.channelID,status:200,pushEndpoint:'https://updates.push.services.mozilla.com/wpush/v2/'+m.channelID};if(m.messageType==='unregister')result={messageType:'unregister',channelID:m.channelID,status:200};if(result)queueMicrotask(()=>this.message(result))}
 message(m){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(m)}))}
 close(){this.readyState=3;this.dispatchEvent(new Event('close'))}
}
test('same application key creates distinct scope subscriptions; permission revocation and disabled state prevent delivery',{skip:process.platform!=='linux'?'Linux-only push feature':false},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jelajah-push-test-')),file=path.join(dir,'push.enc'),store=new PushStore(file,adapter()),allowed=new Set(['https://one.example','https://two.example']),key=makeKeys().p256dh;
 let socket,deliveries=[];
 const s=new PushService({store,session:null,WebContentsView:null,allowed:o=>allowed.has(o),active:()=>true,makeSocket:()=>socket=new Socket()});
 s.registration={get:async()=> 'reg',deliver:async(scope,data)=>{deliveries.push({scope,data});return true},start:async()=>{},close(){}};
 await s.enable();
 const req=(scope,op,extra={})=>s.operation({scope,op,key,authorize:()=>true,...extra});
 const a='https://one.example/a/',b='https://two.example/b/';
 try{
 const subA=await req(a,'subscribe'),subB=await req(b,'subscribe');assert.notEqual(subA.endpoint,subB.endpoint);assert.equal(s.status().subscriptions,2);assert.equal((await req(a,'get')).endpoint,subA.endpoint);assert.deepEqual(await req(a,'subscribe'),subA);
 await assert.rejects(req('https://blocked.example/','subscribe'));await assert.rejects(req(a,'subscribe',{key:makeKeys().p256dh}));await assert.rejects(req(a,'get',{authorize:()=>false}));
 const row=s.data.rows.find(r=>r.scope===b);
 const m={channelID:row.channel,version:'123',data:encrypted('b only',row.keys),headers:{encoding:'aes128gcm'}};
 assert.equal(await s.receive(m),100);assert.deepEqual(deliveries,[{scope:b,data:'b only'}]);assert.equal(await s.receive(m),100);assert.equal(deliveries.length,1);
 allowed.delete('https://two.example');await s.revokeOrigin('https://two.example');assert.equal(await s.receive({...m,version:'124'}),102);assert.equal(s.status().subscriptions,1);
 assert.equal(await req(a,'unsubscribe',{endpoint:subB.endpoint}),false);
 await s.disable();assert.equal(s.status().enabled,false);assert.equal(store.read().rows.length,0);await assert.rejects(req(a,'get'));assert.equal(await s.receive(m),102);
 }finally{s.close();fs.rmSync(dir,{recursive:true,force:true})}
});

// Synthetic independent ciphertext from @pushforge/builder, generated locally.
test('legacy aesgcm accepts actual PushForge ciphertext, rejects altered records and duplicate parameters',()=>{
 const f={"keys":{"privateKey":"sRoEuKLx-lD06jdkth2_baOC-M2MLuqfmifOL0H903A","p256dh":"BMMFnQq2__ImRDO2ct8LE0bo22WkBSPa2nMi5SG2iz7d6rmQm6ixAZFwnVWxEsXwJzn2j9_nyM0wrpwhkqnuM98","auth":"OpthgL94SzD9hWBXwWJJOQ"},"data":"a9F4gnHTdQTvqCCXUf9Stl64frZIQD37Ug30L2JZaVrtcNHcfZPGANFGQnqnBpH_kk3NeLk-p3jaIra8fB2xoDyCgQoGY_bMQOpR5TUMKTAKUibmV8XOv0Y_rb4","headers":{"encoding":"aesgcm","encryption":"salt=UN_7Rffj2BfYTY4MNDaqyg","crypto_key":"dh=BA-t2rs3b6J5ibbo33Ipmj3vaxAOt6mn6jyfhK67zAFTzhUuIgB4TVMuwB2QAnZpRVs6jBumG_XN6J-ZFec4Kx0"},"payload":{"title":"Fixture","body":"Unicode é你好🚀"}};
 assert.deepEqual(JSON.parse(decrypt(f.data,f.headers,f.keys)),f.payload);
 assert.throws(()=>decrypt(f.data,f.headers,makeKeys()));
 assert.throws(()=>decrypt(f.data,{...f.headers,encryption:f.headers.encryption+';salt=bad'},f.keys));
 const mutated=Buffer.from(f.data,'base64url');mutated[mutated.length-1]^=1;assert.throws(()=>decrypt(b64(mutated),f.headers,f.keys));
});
