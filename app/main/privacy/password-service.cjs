'use strict';
const fs=require('node:fs');
const {Vault,originOf,parseCSV,validRecord,safeStorageAdapter}=require('./password-vault.cjs');
const fill=require('./password-fill.cjs');
// The only process that reads/decrypts stored records is the browser main
// process. The trusted shell receives metadata, not passwords.
function createService({path,safeStorage,dialog,Menu,ipcMain,getWin,getTab,getActive,prefs,persist,notify}){
 const vault=new Vault(path,safeStorageAdapter(safeStorage));
 let ready=false,prompting=false,candidateAt=0;
 const safeMessage=process.platform==='linux'?'GNOME Keyring or a supported OS keyring is required.':'The password vault is currently available on Linux only.';
 function status(startup=false){
  if(startup&&!prefs.passwordSave&&!fs.existsSync(path))return {available:false,enabled:false,rows:[],message:'Open Passwords to check OS keyring.'};
  let rows=[],available=false,message='';
  try{available=vault.available();if(!available)message=safeMessage;else rows=vault.list()}catch{available=false;message='Vault locked or damaged. Existing data was not changed.'}
  ready=available;return {available,enabled:!!prefs.passwordSave,rows,message}
 }
 function safe(action){try{return action()}catch{return {...status(),message:'Password operation failed. Existing data was not changed.'}}}
 function notifyStatus(){notify('password-status',status())}
 function sender(e){const tab=getTab(e.sender);if(!tab||e.senderFrame!==e.sender.mainFrame||!originOf(e.senderFrame.url))return null;return tab}
 ipcMain.on('jelajah:password-policy',e=>{e.returnValue=!!(ready&&prefs.passwordSave&&sender(e))});
 ipcMain.on('jelajah:password-submitted',(e,value)=>{
  const tab=sender(e),win=getWin();if(!ready||!prefs.passwordSave||!tab||!win?.isFocused()||getActive()!==tab||prompting||Date.now()-candidateAt<2500)return;
  const rec=validRecord(value);if(!rec||rec.origin!==originOf(e.senderFrame.url)||rec.origin!==originOf(value?.action))return;
  candidateAt=Date.now();prompting=true;
  // Keep a candidate only in main-process memory until the user confirms
  // a submitted login. Never write it, log it, or pass it to the shell.
  setTimeout(async()=>{
   try{
    if(!getWin()?.isFocused()||getActive()!==tab||!prefs.passwordSave||!vault.available()||tab.view.webContents.isDestroyed()||originOf(tab.view.webContents.getURL())!==rec.origin)return;
    const old=vault.compare(rec);if(old?.password===rec.password)return;
    const excluded=Array.isArray(prefs.passwordNever)?prefs.passwordNever:[];
    if(excluded.includes(rec.origin))return;
    const result=await dialog.showMessageBox(getWin(),{type:'question',title:old?'Update password?':'Save password?',message:(old?'Update':'Save')+' login for '+rec.origin+'?',detail:'Account: '+(rec.username||'(no username)')+'\nOnly the submitted login will be saved locally. Jelajah cannot verify whether this login succeeds.',buttons:[old?'Update':'Save','Not now','Never for this site'],defaultId:1,cancelId:1,noLink:true});
    if(result.response===0){if(getActive()===tab&&!tab.view.webContents.isDestroyed()&&originOf(tab.view.webContents.getURL())===rec.origin){vault.upsert(rec);notifyStatus()}}
    else if(result.response===2){prefs.passwordNever=[...new Set([...excluded,rec.origin])].slice(0,500);persist()}
   }catch{}finally{rec.password='';prompting=false}
  },650)
 });
 async function importCSV(){
  if(!status().available)return status();
  const pick=await dialog.showOpenDialog(getWin(),{title:'Import passwords from CSV',properties:['openFile'],filters:[{name:'CSV password export',extensions:['csv']}]});
  if(pick.canceled)return status();
  let parsed;
  try{const file=pick.filePaths[0],st=fs.statSync(file);if(!st.isFile()||st.size>32*1024*1024)throw Error();parsed=parseCSV(fs.readFileSync(file,'utf8'))}catch{return {...status(),message:'Invalid CSV. Use a browser or password-manager export with URL, username and password columns.'}}
  const choice=await dialog.showMessageBox(getWin(),{type:'warning',title:'Import passwords?',message:'Import '+parsed.entries.length+' HTTPS login(s)?',detail:parsed.skipped+' duplicate or unsupported CSV row(s) skipped. Existing logins are never overwritten. The original CSV contains plaintext passwords; remove it yourself after import if no longer needed.',buttons:['Cancel','Import'],defaultId:0,cancelId:0,noLink:true});
  if(choice.response!==1){for(const r of parsed.entries)r.password='';return status()}
  try{const out=vault.import(parsed.entries);return {...status(),message:'Imported '+out.added+' login(s). Skipped '+(out.skipped+parsed.skipped)+'. Delete the original plaintext CSV when finished.'}}catch{return {...status(),message:'Import failed; existing passwords were not changed.'}}finally{for(const r of parsed.entries)r.password=''}
 }
 async function remove(id){
  if(!status().available)return status();
  const row=vault.list().find(x=>x.id===id);if(!row)return status();
  const result=await dialog.showMessageBox(getWin(),{type:'warning',title:'Delete saved login?',message:'Delete '+(row.username||'(no username)')+' for '+row.origin+'?',buttons:['Cancel','Delete'],defaultId:0,cancelId:0,noLink:true});
  if(result.response===1)return safe(()=>{vault.remove(id);return status()});return status();
 }
 function fillActive(){
  if(!status().available)return false;const tab=getActive(),wc=tab?.view.webContents,origin=wc&&!wc.isDestroyed()?originOf(wc.getURL()):null;
  if(!origin){notify('toast',{text:'Passwords can only be filled on HTTPS websites.'});return false}
  const rows=vault.list().filter(r=>r.origin===origin);if(!rows.length){notify('toast',{text:'No saved login for this exact website.'});return false}
  const choose=async id=>{
   let row;try{
    if(getActive()!==tab||wc.isDestroyed()||originOf(wc.getURL())!==origin)return;
    row=vault.get(id,origin);if(!row)return;
    const ok=await wc.executeJavaScriptInIsolatedWorld(1009,[{code:fill.source(origin,row.username,row.password)}],true);
    if(!ok)notify('toast',{text:'No unambiguous login form on this page.'});
   }catch{notify('toast',{text:'Could not fill this login.'})}finally{if(row)row.password=''}
  };
  Menu.buildFromTemplate([{label:'Fill login for '+origin,enabled:false},{type:'separator'},...rows.map(r=>({label:(r.username||'(no username)').slice(0,100),click:()=>choose(r.id)}))]).popup({window:getWin()});return true;
 }
 return {status,importCSV,remove,fillActive,enable(value){if(typeof value!=='boolean')return status();if(value&&!status().available)return status();prefs.passwordSave=value;persist();return status()},save(row){return safe(()=>{vault.upsert(row);return status()})},edit(id,name,pass){return safe(()=>{vault.edit(id,name,pass);return status()})}};
}
module.exports={createService};
