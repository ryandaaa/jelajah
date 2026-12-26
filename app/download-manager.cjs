'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const STATES=new Set(['progressing','paused','completed','cancelled','interrupted']);
function fileName(value){const n=path.basename(String(value||'download').replace(/\\/g,'/')).replace(/[\x00-\x1f\x7f]/g,'').slice(0,180);return !n||n==='.'||n==='..'?'download':n}
function host(value){try{return new URL(value).hostname.slice(0,200)||'Local file'}catch{return 'Local file'}}
function safePath(p){return typeof p==='string'&&path.isAbsolute(p)&&p.length<4096&&!p.includes('\0')?p:''}
function count(n){return Number.isFinite(n)&&n>=0?Math.min(Math.floor(n),Number.MAX_SAFE_INTEGER):0}
function speedSample(previous,bytes,now){
 if(!previous||now<=previous.at||bytes<previous.bytes)return {at:now,bytes,mbps:null};
 const dt=now-previous.at;if(dt<300)return previous;
 const instant=(bytes-previous.bytes)*8/(dt*1000);
 return {at:now,bytes,mbps:instant===0?0:previous.mbps==null?instant:.55*instant+.45*previous.mbps}
}
function createDownloads({file,directory,session,send,osShell,getWin,dialog,onStart=()=>{},onDone=()=>{}}){
 let rows=[],ask=true,timer=null,speedTimer=null;const items=new Map(),selectedPaths=new Set(),samples=new Map(),started=new Set();
 try{if(!file)throw Error('Private session');const raw=JSON.parse(fs.readFileSync(file,'utf8'));ask=raw.ask!==false;if(safePath(raw.directory))try{if(fs.statSync(raw.directory).isDirectory())directory=raw.directory}catch{}rows=(Array.isArray(raw.rows)?raw.rows:[]).filter(r=>r&&typeof r.id==='string'&&STATES.has(r.state)).slice(0,200).map(r=>({...r,name:fileName(r.name),path:safePath(r.path),state:['progressing','paused'].includes(r.state)?'interrupted':r.state,canResume:false,speedMbps:null,received:count(r.received),total:count(r.total)}))}catch{}
 function save(){if(!file)return;const temp=file+'.'+crypto.randomUUID()+'.tmp';try{fs.writeFileSync(temp,JSON.stringify({ask,rows:rows.map(({speedMbps,...r})=>r),directory}),{mode:0o600,flag:'wx'});fs.renameSync(temp,file)}catch{}finally{try{fs.rmSync(temp,{force:true})}catch{}}}
 function snapshot(){return {ask,directory,rows:rows.map(r=>({...r,exists:r.state==='completed'&&!!r.path&&fs.existsSync(r.path)}))}}
 function emit(immediate=false){if(immediate){clearTimeout(timer);timer=null;save();send(snapshot());return}if(!timer)timer=setTimeout(()=>{timer=null;save();send(snapshot())},220)}
 function uniquePath(name){fs.mkdirSync(directory,{recursive:true});const ext=path.extname(name),base=name.slice(0,name.length-ext.length);for(let i=0;i<10000;i++){const p=path.join(directory,i?base+' ('+i+')'+ext:name);if(!fs.existsSync(p)&&!selectedPaths.has(p)){selectedPaths.add(p);return p}}throw Error('No unique download path')}
 function markStarted(row){if(started.has(row.id))return;started.add(row.id);samples.set(row.id,{at:performance.now(),bytes:row.received,mbps:null});onStart({...row})}
 function ensureSpeedTimer(){if(speedTimer)return;speedTimer=setInterval(()=>{let changed=false,active=false;for(const row of rows){const item=items.get(row.id);if(!item||row.state!=='progressing'||!started.has(row.id))continue;active=true;let old=row.speedMbps;refresh(row,item,'progressing');if(old!==row.speedMbps)changed=true}if(changed)send(snapshot());if(!active){clearInterval(speedTimer);speedTimer=null}},1000);speedTimer.unref?.()}
 function refresh(row,item,state){
  try{row.path=safePath(item.getSavePath())||row.path;row.name=row.path?fileName(row.path):row.name;row.received=count(item.getReceivedBytes());row.total=count(item.getTotalBytes());row.state=state==='progressing'&&item.isPaused()?'paused':STATES.has(state)?state:'interrupted';row.canResume=!!item.canResume();if(row.state==='progressing'&&started.has(row.id)){const sample=speedSample(samples.get(row.id),row.received,performance.now());samples.set(row.id,sample);row.speedMbps=sample.mbps}else{samples.delete(row.id);row.speedMbps=null}if(row.state==='completed'){row.canResume=false;row.ended=Date.now()}}catch{}
 }
 session.on('will-download',(event,item,wc)=>{
  const id=crypto.randomUUID(),declared=fileName(item.getFilename()),row={id,name:declared,host:host(item.getURL()),path:'',sourceId:wc?.id||null,state:'progressing',received:0,total:count(item.getTotalBytes()),started:Date.now(),canResume:false,speedMbps:null};
  try{if(ask)item.setSaveDialogOptions({defaultPath:path.join(directory,declared),title:'Save download'});else{const p=uniquePath(declared);item.setSavePath(p);row.path=p;row.name=fileName(p)}}catch{event.preventDefault();return}
  rows.unshift(row);if(rows.length>200)rows=rows.filter((r,i)=>i<200||items.has(r.id));items.set(id,item);emit(true);if(!ask){markStarted(row);ensureSpeedTimer()}
  item.on('updated',(_e,state)=>{refresh(row,item,state);if(row.state==='progressing'&&(row.received>0||row.path)&&!started.has(row.id)){markStarted(row);ensureSpeedTimer()}emit()});
  item.on('done',(_e,state)=>{refresh(row,item,state);row.ended=Date.now();if(row.path)selectedPaths.delete(row.path);if(state!=='interrupted'||!row.canResume){items.delete(id);started.delete(id)}samples.delete(id);emit(true);onDone({...row})});
 });
 async function act(id,action){
  const r=rows.find(x=>x.id===id),item=items.get(id);if(!r)return snapshot();
  try{
   if(action==='cancel'&&item){item.cancel();return snapshot()}
   if(action==='pause'&&item&&r.state==='progressing'){item.pause();refresh(r,item,'progressing');emit(true)}
   if(action==='resume'&&item&&r.canResume){item.resume();refresh(r,item,'progressing');if(r.state==='progressing'){if(!started.has(r.id))markStarted(r);else samples.set(r.id,{at:performance.now(),bytes:r.received,mbps:null});ensureSpeedTimer()}emit(true)}
   if(action==='remove'&&!item){rows=rows.filter(x=>x!==r);emit(true)}
   if(['open','folder'].includes(action)&&r.state==='completed'&&safePath(r.path)&&fs.existsSync(r.path)){
    if(action==='folder')osShell.showItemInFolder(r.path);
    else{const st=fs.statSync(r.path);if(!st.isFile())return snapshot();if((st.mode&0o111)||/\.(?:deb|rpm|appimage|sh|desktop|exe|msi|bat|run)$/i.test(r.name)){
      const choice=await dialog.showMessageBox(getWin(),{type:'warning',title:'Open downloaded file?',message:'Open '+r.name+'?',detail:'This file may be executable or install software. Only continue if you trust it.',buttons:['Cancel','Open'],defaultId:0,cancelId:0,noLink:true});if(choice.response!==1)return snapshot()
     }const error=await osShell.openPath(r.path);if(error)return {...snapshot(),message:'Could not open this file.'}}
   }
  }catch{return {...snapshot(),message:'Download action unavailable.'}}return snapshot();
 }
 return {snapshot,act,activeFor(wcId){return rows.some(r=>r.sourceId===wcId&&items.has(r.id))},setDirectory(value){const p=safePath(value);try{if(!p||!fs.statSync(p).isDirectory())return {...snapshot(),message:'Choose an existing folder.'};directory=p;emit(true);return {...snapshot(),message:'Download folder updated.'}}catch{return {...snapshot(),message:'Download folder unavailable.'}}},setAsk(value){if(typeof value==='boolean'){ask=value;emit(true)}return snapshot()},openFolder(){try{fs.mkdirSync(directory,{recursive:true});osShell.openPath(directory).catch(()=>{})}catch{}return snapshot()},close(){clearInterval(speedTimer);clearTimeout(timer);save()}};
}
module.exports={createDownloads,fileName,speedSample};
