'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const LIMIT=5000,MAX_FILE=32*1024*1024;
function originOf(value){
 try{const u=new URL(String(value));if(u.protocol!=='https:'||u.username||u.password||!u.hostname)return null;return u.origin}catch{return null}
}
function validRecord(row){const origin=originOf(row?.origin||row?.url);if(!origin||typeof row.username!=='string'||typeof row.password!=='string'||row.username.length>1024||!row.password||row.password.length>8192)return null;return {origin,username:row.username,password:row.password}}
function parseCSV(text){
 if(typeof text!=='string'||Buffer.byteLength(text)>MAX_FILE)throw Error('CSV too large');
 text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],v='',quoted=false,closed=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){v+='"';i++}else{quoted=false;closed=true}}else v+=c;continue}
 if(c==='"'){if(v||closed)throw Error('Invalid CSV quoting');quoted=true;continue}
 if(c===','||c==='\n'||c==='\r'){row.push(v);v='';closed=false;if(row.length>100)throw Error('Too many CSV columns');if(c!==','){if(c==='\r'&&text[i+1]==='\n')i++;if(row.some(x=>x!==''))rows.push(row);row=[];if(rows.length>LIMIT+1)throw Error('Too many CSV rows')}continue}
 if(closed)throw Error('Invalid CSV');v+=c;
 }
 if(quoted)throw Error('Unclosed CSV field');if(v||closed||row.length){row.push(v);rows.push(row)}
 if(!rows.length||rows.length>LIMIT+1)throw Error('Invalid CSV');
 const header=rows.shift().map(x=>x.trim().toLowerCase());
 const idx=(...names)=>header.findIndex(x=>names.includes(x));
 const u=idx('url','origin','website','login_uri','uri'),n=idx('username','login_username','user','email'),p=idx('password','login_password');
 if(u<0||n<0||p<0)throw Error('CSV must contain URL, username and password columns');
 let skipped=0;const entries=[],seen=new Set();
 for(const cols of rows){const rec=validRecord({url:cols[u],username:cols[n],password:cols[p]});if(!rec){skipped++;continue}const key=JSON.stringify([rec.origin,rec.username]);if(seen.has(key)){skipped++;continue}seen.add(key);entries.push(rec)}
 return {entries,skipped};
}
function safeStorageAdapter(safeStorage,platform=process.platform){
 // This build uses the pinned Electron 45 synchronous API to inspect the
 // selected Linux backend. Do not use the async provider's undocumented fallback.
 const available=()=>{try{return platform==='linux'&&safeStorage.isEncryptionAvailable()&&['gnome_libsecret','kwallet','kwallet5','kwallet6'].includes(safeStorage.getSelectedStorageBackend())}catch{return false}};
 function check(buf){if(!Buffer.isBuffer(buf)||buf.length<16||buf.subarray(0,3).toString('ascii')!=='v11')throw Error('OS keyring unavailable');return buf}
 return {available,wrap:key=>{if(!available())throw Error('OS keyring unavailable');return check(safeStorage.encryptString(key))},unwrap:buf=>{if(!available())throw Error('OS keyring unavailable');return safeStorage.decryptString(check(buf))}};
}
class Vault{
 constructor(file,adapter){this.file=file;this.adapter=adapter}
 available(){return this.adapter.available()}
 load(){
  if(!this.available())throw Error('Keyring unavailable');
  let raw;try{const st=fs.lstatSync(this.file);if(!st.isFile()||st.size>MAX_FILE||(st.mode&0o077)!==0)throw Error('Unsafe vault');raw=fs.readFileSync(this.file,'utf8')}catch(e){if(e.code==='ENOENT')return {records:[],key:null,sealed:null};throw Error('Vault locked or damaged')}
  try{
   const obj=JSON.parse(raw);if(obj.version!==1||!['sealed','iv','tag','data'].every(k=>typeof obj[k]==='string'))throw Error();
   const key=Buffer.from(this.adapter.unwrap(Buffer.from(obj.sealed,'base64')),'base64');if(key.length!==32)throw Error();
   const iv=Buffer.from(obj.iv,'base64'),tag=Buffer.from(obj.tag,'base64');if(iv.length!==12||tag.length!==16)throw Error();
   const dec=crypto.createDecipheriv('aes-256-gcm',key,iv);dec.setAAD(Buffer.from('jelajah-vault-v1'));dec.setAuthTag(tag);
   const records=JSON.parse(Buffer.concat([dec.update(Buffer.from(obj.data,'base64')),dec.final()]).toString('utf8'));
   if(!Array.isArray(records)||records.length>LIMIT||records.some(r=>!validRecord(r)||typeof r.id!=='string'))throw Error();
   return {records,key,sealed:obj.sealed};
  }catch{throw Error('Vault locked or damaged')}
 }
 save(data){
  if(!this.available())throw Error('Keyring unavailable');
  const key=data.key||crypto.randomBytes(32),sealed=data.sealed||this.adapter.wrap(key.toString('base64')).toString('base64');
  const iv=crypto.randomBytes(12),enc=crypto.createCipheriv('aes-256-gcm',key,iv);enc.setAAD(Buffer.from('jelajah-vault-v1'));
  const ciphertext=Buffer.concat([enc.update(JSON.stringify(data.records),'utf8'),enc.final()]);
  const bytes=JSON.stringify({version:1,sealed,iv:iv.toString('base64'),tag:enc.getAuthTag().toString('base64'),data:ciphertext.toString('base64')});
  if(Buffer.byteLength(bytes)>MAX_FILE)throw Error('Vault exceeds size limit');
  const tmp=this.file+'.'+crypto.randomUUID()+'.tmp';try{fs.writeFileSync(tmp,bytes,{mode:0o600,flag:'wx'});fs.renameSync(tmp,this.file)}finally{try{fs.rmSync(tmp,{force:true})}catch{}}
 }
 list(){const d=this.load();return d.records.map(({id,origin,username,updatedAt})=>({id,origin,username,updatedAt}))}
 match(origin){return this.load().records.filter(r=>r.origin===originOf(origin))}
 get(id,origin){return this.load().records.find(r=>r.id===id&&r.origin===originOf(origin))||null}
 compare(rec){const row=validRecord(rec);if(!row)return null;return this.match(row.origin).find(r=>r.username===row.username)||null}
 upsert(rec){const row=validRecord(rec);if(!row)throw Error('HTTPS origin and password required');const d=this.load(),old=d.records.find(r=>r.origin===row.origin&&r.username===row.username);if(old){old.password=row.password;old.updatedAt=Date.now()}else{if(d.records.length>=LIMIT)throw Error('Vault full');d.records.push({...row,id:crypto.randomUUID(),updatedAt:Date.now()})}this.save(d);return this.list()}
 edit(id,username,password){const d=this.load(),r=d.records.find(x=>x.id===id);if(!r)throw Error('Login unavailable');if(typeof username!=='string'||username.length>1024||typeof password!=='string'||password.length>8192)throw Error('Invalid login');if(d.records.some(x=>x.id!==id&&x.origin===r.origin&&x.username===username))throw Error('Duplicate login');r.username=username;if(password)r.password=password;r.updatedAt=Date.now();this.save(d);return this.list()}
 remove(id){const d=this.load(),before=d.records.length;d.records=d.records.filter(x=>x.id!==id);if(d.records.length!==before)this.save(d);return this.list()}
 import(rows){const d=this.load(),seen=new Set(d.records.map(x=>JSON.stringify([x.origin,x.username])));let added=0,skipped=0;for(const value of rows){const r=validRecord(value),key=r&&JSON.stringify([r.origin,r.username]);if(!r||seen.has(key)||d.records.length>=LIMIT){skipped++;continue}seen.add(key);d.records.push({...r,id:crypto.randomUUID(),updatedAt:Date.now()});added++}if(added)this.save(d);return {added,skipped,rows:this.list()}}
}
module.exports={Vault,originOf,parseCSV,validRecord,safeStorageAdapter};
