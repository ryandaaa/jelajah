'use strict';
const crypto=require('node:crypto');
const {Transport,makeKeys,decrypt,validKey}=require('./web-push-transport.cjs');
const {scopeOrigin}=require('./web-push-store.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const publicRow=r=>r?{endpoint:r.endpoint,key:r.key,expirationTime:null,keys:{p256dh:r.keys.p256dh,auth:r.keys.auth}}:null;
// The internal debugger is attached only to a dedicated, non-navigable,
// sandboxed about:blank view; no remote debugging listener is started.
class Registrations{
 constructor({session,WebContentsView,onDelete}){this.session=session;this.View=WebContentsView;this.onDelete=onDelete;this.view=null;this.rows=new Map();this.ready=null}
 async start(){
  if(this.ready)return this.ready;
  this.ready=(async()=>{
   const view=new this.View({webPreferences:{session:this.session,contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,webviewTag:false}});this.view=view;
   const wc=view.webContents;wc.setWindowOpenHandler(()=>({action:'deny'}));wc.on('will-navigate',e=>e.preventDefault());
   await wc.loadURL('about:blank');wc.debugger.attach('1.3');
   wc.debugger.on('message',(_e,method,params)=>{if(method!=='ServiceWorker.workerRegistrationUpdated')return;for(const r of params.registrations||[]){if(!scopeOrigin(r.scopeURL)||typeof r.registrationId!=='string')continue;if(r.isDeleted){if(this.rows.get(r.scopeURL)===r.registrationId){this.rows.delete(r.scopeURL);this.onDelete(r.scopeURL)}}else this.rows.set(r.scopeURL,r.registrationId)}});
   wc.debugger.on('detach',()=>{this.rows.clear();this.ready=null;try{if(!wc.isDestroyed())wc.close()}catch{}if(this.view===view)this.view=null});
   await wc.debugger.sendCommand('ServiceWorker.enable')
  })().catch(e=>{this.close();throw e});
  return this.ready
 }
 async get(scope){await this.start();for(let i=0;i<12;i++){const id=this.rows.get(scope);if(id)return id;await wait(100)}return null}
 async deliver(scope,data,authorize=()=>true){const id=await this.get(scope),wc=this.view?.webContents;if(!id||!wc||wc.isDestroyed()||this.rows.get(scope)!==id||!authorize())return false;await wc.debugger.sendCommand('ServiceWorker.deliverPushMessage',{origin:scopeOrigin(scope),registrationId:id,data});return true}
 close(){const wc=this.view?.webContents;this.view=null;this.ready=null;this.rows.clear();try{if(wc&&!wc.isDestroyed()){if(wc.debugger.isAttached())wc.debugger.detach();if(!wc.isDestroyed())wc.close()}}catch{}}
}
class PushService{
 constructor({store,session,WebContentsView,allowed,notify,active,makeSocket,enabled=false}){
  this.store=store;this.session=session;this.allowed=allowed;this.notify=notify;this.active=active;this.makeSocket=makeSocket;this.enabled=false;this.data=null;this.transport=null;this.pendingScopes=new Set();this.generation=0;this.rates=new Map();this.recent=new Map();this.visibility=new Map();this.lastResult=null;this.registration=new Registrations({session,WebContentsView,onDelete:scope=>{this.revokeScope(scope).catch(()=>{})}});
  if(enabled)this.enable().catch(()=>{})
 }
 status(){return {enabled:this.enabled,available:this.store.available(),subscriptions:this.data?.rows.length||0,connected:this.transport?.ready===true,lastResult:this.lastResult}}
 permits(scope){const origin=scopeOrigin(scope);return this.enabled&&!!origin&&this.allowed(origin)}
 save(){this.store.write(this.data)}
 async enable(){
  if(this.enabled)return this.status();
  this.data=this.store.read();this.enabled=true;this.generation++;
  try{
  // An origin that lost permission while disabled cannot retain access.
  for(const r of [...this.data.rows])if(!this.permits(r.scope)){this.data.rows=this.data.rows.filter(x=>x!==r);this.data.pending.push(r.channel)}
  this.save();
  }catch(e){this.enabled=false;this.data=null;throw e}
  if(this.data.rows.length||this.data.pending.length){this.registration.start().catch(()=>{});this.connect().catch(()=>{})}
  return this.status()
 }
 async connect(){
  if(!this.enabled)throw Error('Push disabled');
  if(!this.transport)this.transport=new Transport({uaid:this.data.uaid,makeSocket:this.makeSocket,onHello:(id,previous)=>{
   if(previous&&id!==previous){this.data.rows=[];this.data.pending=[]}
   this.data.uaid=id;this.save();setTimeout(()=>this.flushPending().catch(()=>{}),0)
  },onMessage:m=>this.receive(m)});
  await this.transport.start();return this.transport
 }
 async flushPending(){const t=this.transport;if(!this.enabled||!t?.ready)return;for(const id of [...this.data.pending]){try{await t.unregister(id)}catch{continue}if(this.enabled&&this.transport===t){this.data.pending=this.data.pending.filter(x=>x!==id);this.save()}}}
 async operation({scope,op,key,endpoint,authorize}){
  const ensure=()=>this.permits(scope)&&authorize();
  if(!ensure())throw Error('Push permission denied');
  if(!await this.registration.get(scope)||!ensure())throw Error('Service worker unavailable');
  const existing=this.data.rows.find(x=>x.scope===scope);
  if(op==='get')return publicRow(existing);
  if(op==='unsubscribe'){if(!existing||existing.endpoint!==endpoint)return false;await this.revokeScope(scope);return true}
  if(op!=='subscribe'||!validKey(key))throw Error('Invalid push request');
  if(existing){if(existing.key!==key)throw Error('Different application server key');return publicRow(existing)}
  if(!this.active()||this.pendingScopes.has(scope)||this.data.rows.length+this.pendingScopes.size>=100||this.data.rows.filter(r=>scopeOrigin(r.scope)===scopeOrigin(scope)).length>=10||this.data.pending.length>=190)throw Error('Push registration unavailable');
  this.pendingScopes.add(scope);const generation=this.generation,channel=crypto.randomUUID();
  let t;
  try{
   t=await this.connect();if(!ensure()||generation!==this.generation)throw Error('Push permission changed');
   const keys=makeKeys(),url=await t.register(channel,key);
   const registered=await this.registration.get(scope);
   if(!registered||!ensure()||generation!==this.generation||this.transport!==t){t.unregister(channel).catch(()=>{});throw Error('Push permission changed')}
   const row={scope,key,channel,endpoint:url,keys};this.data.rows.push(row);
   try{this.save()}catch(e){this.data.rows=this.data.rows.filter(x=>x!==row);t.unregister(channel).catch(()=>{});throw e}
   return publicRow(row)
  }catch(e){if(t?.ready)t.unregister(channel).catch(()=>{});throw e}finally{this.pendingScopes.delete(scope)}
 }
 async revokeScope(scope){
  if(!this.data)return;const row=this.data.rows.find(x=>x.scope===scope);if(!row)return;
  this.data.rows=this.data.rows.filter(x=>x!==row);this.visible(scope);this.data.pending.push(row.channel);this.save();
  if(this.enabled)this.connect().then(()=>this.flushPending()).catch(()=>{})
 }
 async revokeOrigin(origin){if(!this.data)return;for(const r of [...this.data.rows])if(scopeOrigin(r.scope)===origin)await this.revokeScope(r.scope)}
 async disable(){
  this.generation++;this.enabled=false;this.lastResult=null;this.registration.close();const t=this.transport;this.transport=null;
  this.clearVisibility();
  try{if(this.data){const channels=[...this.data.rows.map(r=>r.channel),...this.data.pending];this.data.rows=[];this.data.pending=[];this.data.uaid='';this.store.erase();if(t?.ready)await Promise.race([Promise.allSettled(channels.map(id=>t.unregister(id))),wait(2000)])}else this.store.erase()
  }finally{t?.close()}return this.status()
 }
 async receive(m){
  if(!this.enabled||!this.data)return 102;
  const r=this.data.rows.find(x=>x.channel===m.channelID);if(!r||!this.permits(r.scope))return 102;
  const duplicate=m.channelID+'|'+m.version;if(this.recent.has(duplicate))return 100;
  const now=Date.now();for(const [k,v] of this.recent)if(v<now-3600000)this.recent.delete(k);
  for(const [k,v] of this.rates)if(!v.some(x=>x>now-60000))this.rates.delete(k);
  const origin=scopeOrigin(r.scope),rate=(this.rates.get(origin)||[]).filter(x=>x>now-60000);if(rate.length>=20||this.recent.size>1000)return 102;this.rates.set(origin,[...rate,now]);
  this.lastResult='Received';let data;try{data=decrypt(m.data,m.headers,r.keys)}catch{this.lastResult='Decryption failed';return 101}
  if(!this.permits(r.scope)||!this.data.rows.includes(r))return 102;
  const marker=Symbol();let pending=this.visibility.get(r.scope);
  if(!pending){pending=new Map();this.visibility.set(r.scope,pending)}
  const timer=setTimeout(()=>{pending.delete(marker);if(!pending.size)this.visibility.delete(r.scope);if(this.workerAllowed(r.scope))Promise.resolve(this.notify?.(r.scope)).catch(()=>{})},6500);timer.unref?.();pending.set(marker,timer);
  try{if(!await this.registration.deliver(r.scope,data,()=>this.workerAllowed(r.scope)&&this.data.rows.includes(r))){clearTimeout(timer);pending.delete(marker);this.lastResult='Worker unavailable';return 102}}
  catch{clearTimeout(timer);pending.delete(marker);this.lastResult='Worker delivery failed';return 102}
  if(this.lastResult!=='Desktop accepted')this.lastResult='Delivered to worker';this.recent.set(duplicate,now);return 100
 }
 visible(scope){const pending=this.visibility.get(scope);if(pending){this.lastResult='Desktop accepted';for(const timer of pending.values())clearTimeout(timer);this.visibility.delete(scope)}}
 clearVisibility(){for(const scope of this.visibility.keys())this.visible(scope)}
 workerAllowed(scope){return this.permits(scope)&&this.data?.rows.some(r=>r.scope===scope)}
 close(){this.enabled=false;this.generation++;this.transport?.close();this.transport=null;this.registration.close();this.clearVisibility()}
}
module.exports={PushService,Registrations};
