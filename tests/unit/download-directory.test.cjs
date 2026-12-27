'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{createDownloads}=require('../../app/main/workspace/download-manager.cjs');
test('download directory persists normally but not in private sessions',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'jelajah-download-dir-')),first=path.join(root,'first'),second=path.join(root,'second'),file=path.join(root,'download.json');fs.mkdirSync(first);fs.mkdirSync(second);
 try{const build=f=>createDownloads({file:f,directory:first,session:new EventEmitter(),send:()=>{},osShell:{},dialog:{},getWin:()=>null});let n=build(file);assert.equal(n.snapshot().directory,first);assert.equal(n.setDirectory(second).directory,second);n.setAsk(false);n.close();n=build(file);assert.equal(n.snapshot().directory,second);assert.equal(n.snapshot().ask,false);assert.equal(n.setDirectory(path.join(root,'missing')).directory,second);const priv=build(null);assert.equal(priv.snapshot().directory,first);priv.setDirectory(second);priv.setAsk(false);priv.close();assert.equal(build(null).snapshot().directory,first);assert.equal(build(file).snapshot().directory,second)}finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('download speed is measured in decimal Mbps with monotonic samples',()=>{
 const {speedSample}=require('../../app/main/workspace/download-manager.cjs');let s=speedSample(null,0,100);
 assert.equal(s.mbps,null);
 s=speedSample(s,1000000,1100);assert.equal(s.mbps,8);
 const same=speedSample(s,1200000,1200);assert.equal(same,s);
 s=speedSample(s,2000000,2100);assert.equal(s.mbps,8);
 s=speedSample(s,2000000,3100);assert.equal(s.mbps,0);
 s=speedSample(s,10,4100);assert.equal(s.mbps,null);
});
