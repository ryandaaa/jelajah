'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// The application owns the persisted registry and current Electron objects.
// Accessors deliberately read their current values after asynchronous dialogs.
function createExtensionManager({
  dialog, BrowserWindow, nativeImage, store, validURL, persist, readJSON,
  getRegistry, replaceRegistry, getRoot, getWindow, getSession
}) {
 let storeBusy = false;
 const extensionIconCache=new Map();
 function extensionIcon(e){try{if(extensionIconCache.has(e.key))return extensionIconCache.get(e.key);const root=fs.realpathSync(safeExtPath(e));const manifest=readJSON(path.join(root,'manifest.json'),{});const paths=Object.entries(manifest.icons||{}).filter(([size,name])=>/^\d+$/.test(size)&&typeof name==='string'&&/\.png$/i.test(name)).sort((a,b)=>Math.abs(Number(a[0])-48)-Math.abs(Number(b[0])-48));let value=null;for(const [,name] of paths){const file=fs.realpathSync(path.resolve(root,name));if(!file.startsWith(root+path.sep)||!fs.statSync(file).isFile()||fs.statSync(file).size>512*1024)continue;const buf=fs.readFileSync(file);if(buf.length<24||buf.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||buf.toString('ascii',12,16)!=='IHDR'||buf.readUInt32BE(16)>512||buf.readUInt32BE(20)>512||!buf.readUInt32BE(16)||!buf.readUInt32BE(20))continue;const img=nativeImage.createFromBuffer(buf);if(img.isEmpty())continue;value=img.resize({width:32,height:32}).toDataURL();break}extensionIconCache.set(e.key,value);return value}catch{return null}}
 function extensionList(){return getRegistry().map(e=>({id:e.id,name:e.name,version:e.version,enabled:e.enabled,favicon:extensionIcon(e),error:e.error||'',popup:e.popup||'',permissions:e.permissions||[],source:e.source||'folder',warning:e.source==='store'?((e.permissions||[]).some(p=>p.startsWith('declarativeNetRequest'))?'Electron does not support declarativeNetRequest; this extension’s blocking functionality is unverified.':'Chrome compatibility is partial; some features may not work.'):(e.warning||'')}))}
 function copyTree(src,dst,stats){let st=fs.lstatSync(src);if(st.isSymbolicLink())throw Error('Symlinks are not allowed in extensions');if(st.isDirectory()){fs.mkdirSync(dst,{recursive:true});for(const name of fs.readdirSync(src))copyTree(path.join(src,name),path.join(dst,name),stats)}else if(st.isFile()){stats.count++;stats.bytes+=st.size;if(stats.count>30000||stats.bytes>150*1024*1024)throw Error('Extension package is too large');fs.copyFileSync(src,dst)}else throw Error('Unsupported extension file')}
 async function installExtension(){let pick=await dialog.showOpenDialog(getWindow(),{title:'Choose a Manifest V3 extension folder',properties:['openDirectory']});if(pick.canceled)return extensionList();let folder=fs.realpathSync(pick.filePaths[0]);let manifest=readJSON(path.join(folder,'manifest.json'),null);if(!manifest||manifest.manifest_version!==3)throw Error('Choose an unpacked folder with manifest_version 3.');let permissions=[...(Array.isArray(manifest.permissions)?manifest.permissions:[]),...(Array.isArray(manifest.host_permissions)?manifest.host_permissions:[])].filter(x=>typeof x==='string').slice(0,35);let conf=await dialog.showMessageBox(getWindow(),{type:'warning',title:'Install extension',message:'Install the extension from the selected folder?',detail:String(manifest.name).slice(0,120)+'\n\nRequested permissions: '+(permissions.join(', ')||'None')+'\n\nInstall only trusted extensions. Chrome API support is limited; uBO Lite is not compatible.',buttons:['Cancel','Install'],defaultId:0,cancelId:0});if(conf.response!==1)return extensionList();return installFromFolder(folder,manifest,permissions)}
 async function installFromFolder(folder,manifest,permissions){let key=crypto.randomUUID(),dest=path.join(getRoot(),key);try{copyTree(folder,dest,{count:0,bytes:0});let ex=await getSession().extensions.loadExtension(dest,{allowFileAccess:false});getRegistry().push({id:ex.id,key,name:ex.name||String(manifest.name),version:ex.version||String(manifest.version),enabled:true,permissions,popup:manifest.action?.default_popup||'',error:''});persist();return extensionList()}catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e}}
 function safeExtPath(e){if(!/^[0-9a-f-]{36}$/.test(e.key))throw Error('Invalid extension path');return path.join(getRoot(),e.key)}
 async function toggleExtension(id){let e=getRegistry().find(x=>x.id===id);if(!e)throw Error('Extension not found');if(e.enabled){getSession().extensions.removeExtension(e.id);e.enabled=false}else{try{let ex=await getSession().extensions.loadExtension(safeExtPath(e),{allowFileAccess:false});e.id=ex.id;e.enabled=true;e.error=''}catch(err){e.error=String(err.message||err).slice(0,200);e.enabled=false}}persist();return extensionList()}
 async function removeExtension(id){let e=getRegistry().find(x=>x.id===id);if(!e)return extensionList();let conf=await dialog.showMessageBox(getWindow(),{type:'question',message:'Remove '+e.name+'?',detail:'The copy in Jelajah will be removed. The original folder will not change.',buttons:['Cancel','Remove'],defaultId:0,cancelId:0});if(conf.response!==1)return extensionList();if(e.enabled)getSession().extensions.removeExtension(e.id);fs.rmSync(safeExtPath(e),{recursive:true,force:true});extensionIconCache.delete(e.key);replaceRegistry(getRegistry().filter(x=>x!==e));persist();return extensionList()}
 function openPopup(id){let e=getRegistry().find(x=>x.id===id&&x.enabled);if(!e||!e.popup)throw Error('Extension has no popup');let u=validURL('chrome-extension://'+e.id+'/'+String(e.popup).replace(/^\/+/,''),true);if(!u)throw Error('Invalid popup URL');let popup=new BrowserWindow({width:420,height:520,title:e.name,parent:getWindow(),autoHideMenuBar:true,webPreferences:{session:getSession(),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});popup.webContents.setWindowOpenHandler(()=>({action:'deny'}));popup.loadURL(u).catch(()=>{});return true}

 function displayName(m,folder){
  let n=String(m.name||'Extension');let match=n.match(/^__MSG_(.+)__$/);if(match){for(let locale of ['en',m.default_locale].filter(Boolean)){if(!/^[a-zA-Z0-9_@-]+$/.test(locale))continue;let messages=readJSON(path.join(folder,'_locales',locale,'messages.json'),{});let val=Object.entries(messages).find(([k])=>k.toLowerCase()===match[1].toLowerCase())?.[1]?.message;if(typeof val==='string')return val.slice(0,120)}}return n.slice(0,120)
 }
 async function installFromStore(value){
  if(storeBusy)throw Error('An extension download is in progress.');
  storeBusy=true;let temp=path.join(getRoot(),'store-'+crypto.randomUUID());
  try{
   let id=store.storeID(value);if(getRegistry().some(e=>e.id===id))throw Error('This extension is already installed.');
   // Node's Fetch returns the manual 30x response; Electron net.fetch cancels it
   // before exposing Location on some Chromium builds. Every hop remains checked.
   let {manifest:m}=await store.prepareStore(id,temp);
   let name=displayName(m,temp);let permissions=[...new Set([...(m.permissions||[]),...(m.host_permissions||[]),...(m.optional_permissions||[]),...(m.optional_host_permissions||[]),...(Array.isArray(m.content_scripts)?m.content_scripts.flatMap(c=>c.matches||[]):[])].filter(x=>typeof x==='string'))];
   let dnr=permissions.some(p=>p.startsWith('declarativeNetRequest')),warning=dnr?'Electron does not support declarativeNetRequest; this extension’s blocking functionality is unverified.':'Chrome compatibility is partial; some features may not work.';
   let conf=await dialog.showMessageBox(getWindow(),{type:'warning',title:'Install from Chrome Web Store',message:'Install '+name+'?',detail:'CRX3 package and publisher proof verified.\nVersion: '+String(m.version).slice(0,40)+'\n\nPermissions and site access: '+(permissions.join(', ').slice(0,6000)||'None')+'\n\n'+warning+'\nInstall only trusted extensions. Automatic updates are not available.',buttons:['Cancel','Install'],defaultId:0,cancelId:0});
   if(conf.response!==1)return extensionList();
   let key=crypto.randomUUID(),dest=path.join(getRoot(),key);await fs.promises.rename(temp,dest);
   try{let ex=await getSession().extensions.loadExtension(dest,{allowFileAccess:false});if(ex.id!==id){getSession().extensions.removeExtension(ex.id);throw Error('Extension ID mismatch after import.')}
    getRegistry().push({id,key,name,version:ex.version||String(m.version),enabled:true,permissions,popup:m.action?.default_popup||'',error:'',source:'store',warning});persist();return extensionList()
   }catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e}
  }finally{fs.rmSync(temp,{recursive:true,force:true});storeBusy=false}
 }
 return {extensionList, installExtension, toggleExtension, removeExtension,
   openPopup, installFromStore, safeExtPath};
}
module.exports = {createExtensionManager};
