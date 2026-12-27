const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const {createService}=require('../../app/main/privacy/password-service.cjs');
test('native CSV import, explicit fill, submitted login confirmation, metadata-only IPC, and no keyring fail-closed',{skip:process.platform!=='linux'?'Linux keyring integration fixture':false},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jelajah-service-test-')),file=path.join(dir,'vault.enc'),csv=path.join(dir,'dummy.csv'),key=crypto.randomBytes(32);
 let backend='gnome_libsecret',dialogs=[],menu=null,fillCode=null,events=[],response=1,prefs={passwordSave:false,passwordNever:[]};
 const safeStorage={getSelectedStorageBackend:()=>backend,isEncryptionAvailable:()=>true,encryptString(s){const i=crypto.randomBytes(12),e=crypto.createCipheriv('aes-256-gcm',key,i);return Buffer.concat([Buffer.from('v11'),i,e.update(s),e.final(),e.getAuthTag()])},decryptString(b){const d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(3,15));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(15,-16)),d.final()]).toString('utf8')}};
 const wc={mainFrame:{url:'https://example.com/login'},getURL(){return this.mainFrame.url},isDestroyed:()=>false,async executeJavaScriptInIsolatedWorld(world,scripts){fillCode={world,code:scripts[0].code};return true}};
 const tab={view:{webContents:wc}},ipcMain=new EventEmitter(),win={isFocused:()=>true},service=createService({path:file,safeStorage,ipcMain,dialog:{async showOpenDialog(){return {filePaths:[csv]}},async showMessageBox(win,opts){dialogs.push(opts);return {response}}},Menu:{buildFromTemplate(rows){menu=rows;return {popup(){}}}},getWin:()=>win,getTab:x=>x===wc?tab:null,getActive:()=>tab,prefs,persist(){},notify:(type,body)=>events.push({type,body})});
 try{
  fs.writeFileSync(csv,'name,url,username,password\nDummy,https://example.com/login,dummy-account,dummy-import-only\n',{mode:0o600});
  const imported=await service.importCSV();assert.equal(imported.rows.length,1);assert(!JSON.stringify(imported).includes('dummy-import-only'));assert(!JSON.stringify(dialogs).includes('dummy-import-only'));
  service.enable(true);const policy={sender:wc,senderFrame:wc.mainFrame};ipcMain.emit('jelajah:password-policy',policy);assert.equal(policy.returnValue,true);
  assert(service.fillActive());assert(menu[2].label==='dummy-account');await menu[2].click();assert.equal(fillCode.world,1009);assert(fillCode.code.includes('dummy-import-only'));
  wc.mainFrame.url='https://different.example.com/';fillCode=null;await menu[2].click();assert.equal(fillCode,null);assert.equal(service.fillActive(),false);
  wc.mainFrame.url='https://example.com/login';response=0;
  ipcMain.emit('jelajah:password-submitted',{sender:wc,senderFrame:wc.mainFrame},{origin:'https://example.com',action:'https://example.com',username:'new-dummy',password:'dummy-form-only'});await new Promise(r=>setTimeout(r,900));assert.equal(service.status().rows.length,2);assert(!JSON.stringify(events).includes('dummy-form-only'));assert(!JSON.stringify(dialogs).includes('dummy-form-only'));assert(!fs.readFileSync(file,'utf8').includes('dummy-form-only'));
  backend='basic_text';assert.equal(service.status().available,false);assert.equal(service.fillActive(),false);const before=fs.readFileSync(file);service.save({origin:'https://example.com',username:'other',password:'do-not-store'});assert.deepEqual(fs.readFileSync(file),before)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
