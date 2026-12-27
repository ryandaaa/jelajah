'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const {validKey,validEndpoint,validUAID,decode}=require('./web-push-transport.cjs');
const MAX=512*1024;
function scopeOrigin(scope){try{const u=new URL(scope);return typeof scope==='string'&&scope.length<=2048&&u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&u.href===scope?u.origin:null}catch{return null}}
function validChannel(v){return typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)}
function clean(data){
 if(!data||data.version!==1||!(data.uaid===''||validUAID(data.uaid))||!Array.isArray(data.rows)||data.rows.length>100||!Array.isArray(data.pending)||data.pending.length>300)throw Error('Invalid web push store');
 const scopes=new Set(),channels=new Set();
 for(const r of data.rows){
  if(!scopeOrigin(r.scope)||!validChannel(r.channel)||!validKey(r.key)||!validEndpoint(r.endpoint)||!validKey(r.keys?.p256dh)||decode(r.keys?.auth,24).length!==16||decode(r.keys?.privateKey,48).length!==32||scopes.has(r.scope)||channels.has(r.channel))throw Error('Invalid subscription');
  scopes.add(r.scope);channels.add(r.channel);
 }
 if(data.pending.some(x=>!validChannel(x)||channels.has(x)))throw Error('Invalid revoked channel');
 return data
}
class PushStore{
 constructor(file,adapter){this.file=file;this.adapter=adapter}
 available(){return this.adapter.available()}
 erase(){fs.rmSync(this.file,{force:true})}
 read(){
  if(!this.available())throw Error('OS keyring unavailable');
  try{const st=fs.lstatSync(this.file);if(!st.isFile()||st.size>MAX||(st.mode&0o077)!==0)throw Error('Unsafe push store');return clean(JSON.parse(this.adapter.unwrap(fs.readFileSync(this.file))))}catch(e){if(e.code==='ENOENT')return {version:1,uaid:'',rows:[],pending:[]};throw e}
 }
 write(data){
  if(!this.available())throw Error('OS keyring unavailable');clean(data);
  const encrypted=this.adapter.wrap(JSON.stringify(data));if(encrypted.length>MAX)throw Error('Push store too large');
  const tmp=this.file+'.'+crypto.randomUUID()+'.tmp';try{fs.writeFileSync(tmp,encrypted,{mode:0o600,flag:'wx'});fs.renameSync(tmp,this.file)}finally{try{fs.rmSync(tmp,{force:true})}catch{}}
 }
}
module.exports={PushStore,scopeOrigin,validChannel,clean};
