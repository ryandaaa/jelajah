'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createExtensionManager} = require('../../app/main/extensions/extension-manager.cjs');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jelajah-extension-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const source = path.join(dir, 'source');
  const root = path.join(dir, 'extensions');
  fs.mkdirSync(source);fs.mkdirSync(root);
  const manifest = {manifest_version:3,name:'Fixture extension',version:'1',permissions:['storage'],action:{default_popup:'popup.html'}};
  fs.writeFileSync(path.join(source,'manifest.json'),JSON.stringify(manifest));
  fs.writeFileSync(path.join(source,'popup.html'),'<h1>Fixture</h1>');
  let registry = [], saved = 0, response = 1, pickCanceled = false;
  const calls = [];
  const id = 'abcdefghijklmnopabcdefghijklmnop';
  const ses = {extensions:{
    async loadExtension(target,options) {
      calls.push(['load',target,options]);
      return {id,name:'Fixture extension',version:'1'};
    },
    removeExtension(value) {calls.push(['remove',value])}
  }};
  const win = {};
  class BrowserWindow {
    constructor(options) {
      calls.push(['popup',options]);
      this.webContents={setWindowOpenHandler:fn=>calls.push(['windowOpen',fn()])};
    }
    async loadURL(url){calls.push(['url',url])}
  }
  const manager = createExtensionManager({
    dialog:{showOpenDialog:async()=>({canceled:pickCanceled,filePaths:[source]}),showMessageBox:async()=>({response})},
    BrowserWindow,nativeImage:{},
    store:{storeID:()=>id,prepareStore:async(_id,dest)=>{fs.cpSync(source,dest,{recursive:true});return {manifest}}},
    validURL:value=>value.startsWith('chrome-extension://'+id+'/')?value:null,
    persist:()=>saved++,readJSON:(file,fallback)=>{try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return fallback}},
    getRegistry:()=>registry,replaceRegistry:value=>{registry=value},getRoot:()=>root,getWindow:()=>win,getSession:()=>ses
  });
  return {source,root,manager,calls,id,win,ses,setResponse:n=>response=n,setPickCanceled:v=>pickCanceled=v,getRegistry:()=>registry,saved:()=>saved};
}

test('extension folder lifecycle keeps original untouched and sandboxed popup', async t => {
  const f=fixture(t),m=f.manager;
  f.setPickCanceled(true);assert.deepEqual(await m.installExtension(),[]);assert.equal(f.saved(),0);
  f.setPickCanceled(false);f.setResponse(0);assert.deepEqual(await m.installExtension(),[]);assert.equal(f.saved(),0);
  f.setResponse(1);let rows=await m.installExtension();assert.equal(rows.length,1);assert.equal(rows[0].id,f.id);
  assert.equal(f.saved(),1);assert.deepEqual(f.calls[0][2],{allowFileAccess:false});
  const copied=m.safeExtPath(f.getRegistry()[0]);assert.notEqual(copied,f.source);
  assert(fs.existsSync(path.join(copied,'popup.html')));
  rows=await m.toggleExtension(f.id);assert.equal(rows[0].enabled,false);
  rows=await m.toggleExtension(f.id);assert.equal(rows[0].enabled,true);
  assert.equal(m.openPopup(f.id),true);
  const popup=f.calls.find(c=>c[0]==='popup')[1];
  assert.equal(popup.parent,f.win);assert.equal(popup.webPreferences.session,f.ses);
  for(const [name,value] of Object.entries({nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true})) assert.equal(popup.webPreferences[name],value);
  assert.deepEqual(f.calls.find(c=>c[0]==='windowOpen')[1],{action:'deny'});
  f.setResponse(0);rows=await m.removeExtension(f.id);assert.equal(rows.length,1);assert(fs.existsSync(copied));
  f.setResponse(1);rows=await m.removeExtension(f.id);assert.deepEqual(rows,[]);assert(!fs.existsSync(copied));assert(fs.existsSync(path.join(f.source,'manifest.json')));
  assert.throws(()=>m.safeExtPath({key:'../../outside'}),/Invalid extension path/);
});

test('a symlink in an unpacked extension is refused without persisting or deleting source', {skip:process.platform==='win32'}, async t=>{
  const f=fixture(t);
  fs.symlinkSync(path.join(f.source,'manifest.json'),path.join(f.source,'linked'));
  await assert.rejects(f.manager.installExtension(),/Symlinks/);
  assert.deepEqual(f.getRegistry(),[]);assert.equal(f.saved(),0);
  assert.deepEqual(fs.readdirSync(f.root),[]);assert(fs.existsSync(path.join(f.source,'manifest.json')));
});

test('store preparation respects confirmation and never persists canceled or duplicate installs',async t=>{
  const f=fixture(t),m=f.manager;
  f.setResponse(0);assert.deepEqual(await m.installFromStore('fixture'),[]);assert.equal(f.saved(),0);assert.deepEqual(fs.readdirSync(f.root),[]);
  f.setResponse(1);const installed=await m.installFromStore('fixture');assert.equal(installed[0].source,'store');
  assert.equal(f.saved(),1);await assert.rejects(m.installFromStore('fixture'),/already installed/);
  assert.equal(f.saved(),1);assert.equal(f.getRegistry().length,1);assert.equal(fs.readdirSync(f.root).length,1);
});
