'use strict';
const fs = require('node:fs');
const path = require('node:path');

// One lifecycle per process: normal and private profiles never share disk state.
function createPrivateLifecycle(app, privateMode) {
 let privateRoot=null;
 if(privateMode){
  privateRoot=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'jelajah-private-'));
  // A separate process, no access to normal profile. Both content and shell
  // use in-memory partitions; temporary process metadata is never restored.
  app.setPath('userData',privateRoot);app.setPath('sessionData',privateRoot);
  try{app.setPath('crashDumps',privateRoot);app.setAppLogsPath(privateRoot)}catch{}
 }
 // Use the portable entry point for independent AppImage processes so each
 // child retains its own runtime mount. Other installed formats are unchanged.
 function packagedExecutable(){
  const portable=process.platform==='linux'&&process.env.APPIMAGE;
  return portable&&path.isAbsolute(portable)&&fs.existsSync(portable)?portable:process.execPath;
 }
 function cleanPrivateAfterExit(){
  if(!privateRoot)return;
  // Chromium can recreate preference metadata after Electron's quit event.
  // This bounded helper waits for this specific process to end, then removes
  // only its own random temporary profile. No persistent background service.
  try{
   const source=`const fs=require('node:fs'),path=require('node:path'),os=require('node:os');const dir=process.argv[1],pid=Number(process.argv[2]);if(path.dirname(dir)!==os.tmpdir()||!/^jelajah-private-[A-Za-z0-9]+$/.test(path.basename(dir))||!Number.isInteger(pid)||pid<1)process.exit(1);let tries=0;function tick(){try{process.kill(pid,0);if(++tries<150)setTimeout(tick,200);return}catch{};try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{if(++tries<150)setTimeout(tick,200)}}tick();`;
   const child=require('node:child_process').spawn(packagedExecutable(),['-e',source,privateRoot,String(process.pid)],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},stdio:'ignore',detached:true});child.unref();
  }catch{}
 }
 function privateWindow(){
  const args=[...(app.isPackaged?[]:[app.getAppPath()]),'--jelajah-private',...process.argv.filter(x=>x.startsWith('--jelajah-window-frame=')||x.startsWith('--ozone-platform='))];
  // Test-only child debugging: never forwarded for a regular launch.
  if(process.argv.includes('--jelajah-isolated-test')&&process.argv.some(x=>x.startsWith('--remote-debugging-port='))&&/^\d{4,5}$/.test(process.env.JELAJAH_TEST_PRIVATE_PORT||''))args.push('--jelajah-isolated-test','--remote-debugging-port='+process.env.JELAJAH_TEST_PRIVATE_PORT,'--disable-setuid-sandbox','--disable-gpu');
  return new Promise(resolve=>{try{const child=require('node:child_process').spawn(packagedExecutable(),args,{stdio:'ignore',detached:true});child.once('error',()=>resolve({ok:false,message:'Could not start the private window.'}));child.once('spawn',()=>{child.unref();resolve({ok:true,message:'Private window started.'})})}catch{resolve({ok:false,message:'Could not start the private window.'})}})
 }

 return {privateRoot, packagedExecutable, privateWindow, cleanPrivateAfterExit};
}
module.exports = {createPrivateLifecycle};
