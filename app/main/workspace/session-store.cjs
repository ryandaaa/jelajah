'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Tiles=require('../../shared/tiling.js'),Workspace=require('../../shared/workspace-policy.js');
const LIMIT=16*1024*1024;
const kinds=new Set(['home','journal','guide','history','library','settings','extensions','passwords','downloads','mountain','search','tasks']);
const entryURLs={home:'jelajah://home',journal:'jelajah://journal',guide:'jelajah://guide',history:'jelajah://history',library:'jelajah://bookmarks',settings:'jelajah://settings',extensions:'jelajah://extensions',passwords:'jelajah://passwords',downloads:'jelajah://downloads',mountain:'jelajah://mountain',search:'jelajah://search',tasks:'jelajah://tasks'};
function cleanTree(t){return t.kind==='leaf'?Tiles.leaf(t.id):Tiles.split(t.axis,t.ratio,cleanTree(t.first),cleanTree(t.second))}
const idOK=id=>typeof id==='string'&&/^[a-z0-9_-]{1,80}$/i.test(id);
function cleanEntry(e){if(!e||typeof e!=='object')return null;let url,kind=e.kind;
 if(kind==='external'){try{const u=new URL(e.url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.href.length>12000)return null;url=u.href}catch{return null}}
 else if(kinds.has(kind)){url=entryURLs[kind]}else return null;
 return {kind,url,title:String(e.title||url).slice(0,300),icon:kind==='external'?'globe':String(e.icon||'home').slice(0,24),desc:'',...(kind==='search'?{query:String(e.query||'').slice(0,500)}:{})}
}
function validState(s){return !!s&&s.version===1&&Array.isArray(s.tabs)&&s.tabs.length>0&&s.tabs.length<=Workspace.MAX_TABS&&Array.isArray(s.spaces)&&s.spaces.length>0&&s.spaces.length<=Workspace.MAX_SPACES&&s.spaces.every(x=>typeof x==='string'&&x.length<=120)&&s.tabs.every(t=>idOK(t.id)&&typeof t.space==='string'&&s.spaces.includes(t.space)&&Array.isArray(t.entries)&&t.entries.length>0&&t.entries.length<=500&&Number.isInteger(t.pos)&&t.pos>=0&&t.pos<t.entries.length&&(!!cleanEntry(t.entries[t.pos])||(t.entries[t.pos]?.kind==='external'&&/^chrome-extension:\/\/[a-p]{32}\//.test(t.entries[t.pos].url||''))))}
function sanitizeState(s){if(!validState(s))return null;const fields=['version','theme','spaces','space','width','collapsed','bookmarks','history','tabs','activeBySpace','wash','toolbarAutoHide','splits','uiScale','closedTabs','mru','savedAt','searchEngines','defaultSearchEngine','homepage','newTabHomepage','downloadSound','defaultPageZoom'];const safe={};for(const k of fields)if(Object.hasOwn(s,k))safe[k]=s[k];return safe}
function atomic(file,obj,durable=false){
 const data=JSON.stringify(obj);if(Buffer.byteLength(data)>LIMIT)throw Error('Session too large');
 const tmp=file+'.'+crypto.randomUUID()+'.tmp';
 try{
  fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600,flush:durable});fs.renameSync(tmp,file);
  if(durable&&process.platform!=='win32'){const fd=fs.openSync(path.dirname(file),'r');try{fs.fsyncSync(fd)}catch(e){if(process.platform==='linux'||!['EINVAL','ENOTSUP','EBADF'].includes(e.code))throw e}finally{fs.closeSync(fd)}}
 }finally{try{fs.rmSync(tmp,{force:true})}catch{}}
}
function read(file){try{const st=fs.statSync(file);if(st.size>LIMIT)return null;return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return null}}
// A recovery snapshot must never contain a history row absent from the
// newest snapshot. Tabs, bookmarks and workspace recovery remain separate.
function scrubHistory(backup,current){
 const allowed=new Set((Array.isArray(current.history)?current.history:[]).map(e=>e?.url));
 return {...backup,history:(Array.isArray(backup.history)?backup.history:[]).filter(e=>allowed.has(e?.url))};
}
function createSessionStore(dir){
 const file=path.join(dir,'session-backup.json'),previous=path.join(dir,'session-backup.previous.json'),marker=path.join(dir,'session-marker.json');
 const lastMarker=read(marker),wasUnclean=lastMarker?.clean===false;
 let authoritative=lastMarker?.storageVersion===2;
 const primary=sanitizeState(read(file)),oldBackup=sanitizeState(read(previous));
 const initial=primary||oldBackup;let latest=initial,timer=null,dirty=!primary&&!!initial;
 // Repair legacy copies even if no new navigation occurs after upgrade.
 if(primary&&oldBackup)try{atomic(previous,scrubHistory(oldBackup,primary))}catch{}
 function mark(clean){atomic(marker,{storageVersion:authoritative?2:1,clean,...(clean?{endedAt:Date.now()}:{startedAt:Date.now()})},true)}
 try{mark(false)}catch{}
 function flush(erase=false){
  clearTimeout(timer);timer=null;
  if(!latest)return true;
  if(!dirty&&!erase)return true;
  try{
   const old=sanitizeState(read(file));
   // Privacy commits synchronously replace BOTH copies before acknowledging.
   // Normal writes preserve the prior workspace but never its removed history.
   if(erase||!authoritative)atomic(previous,latest,true);
   else if(old)atomic(previous,scrubHistory(old,latest));
   atomic(file,latest,erase||!authoritative);
   if(!authoritative){authoritative=true;try{mark(false)}catch(e){authoritative=false;throw e}}
   dirty=false;return true;
  }catch{return false}
 }
 function write(value,immediate=false){
  if(typeof value!=='string'||Buffer.byteLength(value)>LIMIT)return false;
  let parsed;try{parsed=sanitizeState(JSON.parse(value))}catch{return false}
  if(!parsed)return false;
  const before=latest;
  latest=parsed;dirty=true;
  if(immediate){
   if(flush(true))return true;
   // A failed explicit import/deletion must not later be silently committed by
   // the clean-exit flush after the renderer has reported a failed operation.
   latest=before;dirty=!!before;
   if(dirty&&!timer){timer=setTimeout(()=>flush(),1000);timer.unref()}
   return false
  }
  if(!timer){timer=setTimeout(()=>flush(),1000);timer.unref()}return true
 }
 return {initial:()=>({state:initial,unclean:wasUnclean,authoritative}),write,flush,clean(){if(flush())try{mark(true)}catch{}}}
}
function exportWorkspaces(state){
 if(!validState(state))throw Error('Invalid workspace state');const data={format:'jelajah-workspaces',version:1,spaces:state.spaces.map(name=>{
  const tabs=state.tabs.filter(t=>t.space===name).map(t=>({id:t.id,entry:cleanEntry(t.entries[t.pos]),pinned:t.pinned===true,...(typeof t.customTitle==='string'&&t.customTitle.trim()?{customTitle:t.customTitle.trim().slice(0,120)}:{}),zoom:Number.isFinite(t.zoom)?Math.max(.5,Math.min(2.5,t.zoom)):null,muted:t.muted===true})).filter(t=>t.entry);
  const raw=state.splits?.[name],split=Tiles.valid(raw,tabs.filter(t=>t.entry.kind==='external').map(t=>t.id))?cleanTree(raw):null;
  return {name,tabs,activeId:tabs.some(t=>t.id===state.activeBySpace?.[name])?state.activeBySpace[name]:tabs[0]?.id||null,split}
 })};
 // Validate the exact exported form against the importer before writing.
 importWorkspaces(data);if(Buffer.byteLength(JSON.stringify(data))>Workspace.MAX_BYTES)throw Error('Workspace file too large');return data
}
function importWorkspaces(value){
 if(!value||value.format!=='jelajah-workspaces'||value.version!==1||!Array.isArray(value.spaces)||value.spaces.length<1||value.spaces.length>Workspace.MAX_SPACES)throw Error('Invalid workspace file');
 let total=0;const result=[],names=new Set();
 for(const s of value.spaces){if(!s||!Workspace.safeName(s.name)||names.has(s.name.trim().toLowerCase())||!Array.isArray(s.tabs)||s.tabs.length>Workspace.MAX_TABS)throw Error('Invalid workspace');
  names.add(s.name.trim().toLowerCase());const seen=new Set(),tabs=[];for(const t of s.tabs){if(!t||!idOK(t.id)||seen.has(t.id))throw Error('Invalid tab');seen.add(t.id);const entry=cleanEntry(t.entry);if(!entry)throw Error('Invalid URL');tabs.push({id:t.id,entry,pinned:t.pinned===true,...(typeof t.customTitle==='string'&&t.customTitle.trim()?{customTitle:t.customTitle.trim().slice(0,120)}:{}),zoom:Number.isFinite(t.zoom)?Math.max(.5,Math.min(2.5,t.zoom)):null,muted:t.muted===true})}
  total+=Math.max(1,tabs.length);if(total>Workspace.MAX_TABS)throw Error('Too many tabs');
  const split=Tiles.valid(s.split,tabs.filter(t=>t.entry.kind==='external').map(t=>t.id))?cleanTree(s.split):null;
  result.push({name:s.name.trim(),tabs,activeId:tabs.some(t=>t.id===s.activeId)?s.activeId:tabs[0]?.id||null,split})
 }return {format:'jelajah-workspaces',version:1,spaces:result,total}
}
module.exports={createSessionStore,validState,sanitizeState,exportWorkspaces,importWorkspaces};
