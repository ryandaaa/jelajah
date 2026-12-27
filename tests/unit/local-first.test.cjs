'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const site=require('../../app/main/privacy/site-permissions.cjs'),memory=require('../../app/main/workspace/memory-saver.cjs'),session=require('../../app/main/workspace/session-store.cjs'),filter=require('../../app/main/network/filter-updates.cjs'),tiles=require('../../app/shared/tiling.js');
test('permission rules are exact origin and conservative across media types',()=>{
 const p=site.sanitize({'https://example.test':{camera:'allow',microphone:'block'},'http://example.test':{camera:'allow'}});
 assert.equal(site.decision(p,'https://example.test',['camera']),'allow');
 assert.equal(site.decision(p,'https://example.test:8443',['camera']),'ask');
 assert.equal(site.decision(p,'https://example.test',['camera','microphone']),'block');
 assert.deepEqual(site.keysFor('media',{mediaTypes:['audio','video']},true),['microphone','camera']);
 assert.equal(site.decision(p,'https://example.test',site.keysFor('media',{},true)),'block');
 assert.equal(site.originOf('http://example.test'),null);
 assert(site.set(p,'https://example.test','camera','ask'));
 assert.equal(site.status(p,'https://example.test').camera,'ask');
});
test('memory saver excludes active, pinned, media, loading, downloads and dirty pages',()=>{
 const t={lastActive:0};
 assert(memory.eligible(t,60000,1000));assert(!memory.eligible(t,600,1000));
 for(const k of ['visible','active','pinned','media','audible','downloading','dirty','loading','suspending'])assert(!memory.eligible({...t,[k]:true},60000,1000,true),k);
});
function state(){return {version:1,theme:'dark',spaces:['Personal'],space:'Personal',tabs:[{id:'first',space:'Personal',entries:[{kind:'external',url:'https://example.test/a',title:'A',password:'never-export'}],pos:0,pinned:true,zoom:1.25},{id:'second',space:'Personal',entries:[{kind:'external',url:'https://example.test/b',title:'B'}],pos:0}],activeBySpace:{Personal:'second'},splits:{Personal:tiles.split('x',.5,tiles.leaf('first'),tiles.leaf('second'))},passwords:'never-export',cookies:'never-export'}}
test('workspace export/import roundtrip local tabs and split, no passwords or cookies',()=>{
 const original=state();original.tabs[0].customTitle='Research';const exported=session.exportWorkspaces(original);assert(!JSON.stringify(exported).includes('never-export'));const actual=session.importWorkspaces(exported);
 assert.equal(actual.total,2);assert.equal(actual.spaces[0].tabs[0].customTitle,'Research');assert.equal(actual.spaces[0].tabs[0].pinned,true);assert.equal(actual.spaces[0].tabs[0].zoom,1.25);assert.equal(actual.spaces[0].activeId,'second');assert.deepEqual(tiles.ids(actual.spaces[0].split),['first','second']);
 for(const url of ['file:///tmp/pw','javascript:alert(1)','https://user:pass@example.test/']){let bad=structuredClone(exported);bad.spaces[0].tabs[0].entry.url=url;assert.throws(()=>session.importWorkspaces(bad),/Invalid URL/)}
});
test('session store reports crash, restores previous backup when newest corrupt, clears marker after clean',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jelajah-session-test-'));try{
 const a=session.createSessionStore(dir);assert(!a.initial().unclean);assert(a.write(JSON.stringify(state())));a.flush();
 const b=session.createSessionStore(dir);assert(b.initial().unclean);assert.equal(b.initial().state.theme,'dark');assert(!('passwords' in b.initial().state));assert(b.write(JSON.stringify({...state(),theme:'light'})));b.flush();
 fs.writeFileSync(path.join(dir,'session-backup.json'),'broken');const c=session.createSessionStore(dir);assert.equal(c.initial().state.theme,'dark');c.clean();
 const d=session.createSessionStore(dir);assert(!d.initial().unclean);if(process.platform!=='win32')assert.equal(fs.statSync(path.join(dir,'session-backup.json')).mode&0o777,0o600);d.clean();
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test('filter updater checks official URLs, size, syntax and checksum',async()=>{
 const fixture='[Adblock Plus 2.0]\n'+Array.from({length:1100},(_,i)=>'||fixture'+i+'.test^').join('\n');
 const seen=[];const b=await filter.fetchBundle(async(url,opts)=>{seen.push(url);assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');return new Response(fixture,{status:200})});
 assert.deepEqual(seen,filter.URLS);assert.equal(b.lists.length,2);await assert.rejects(filter.fetchBundle(async()=>new Response('<html>broken</html>')),/Invalid/);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jelajah-filter-test-'));try{const f=path.join(dir,'cache');fs.writeFileSync(f,JSON.stringify(b));assert.equal(filter.read(f).sha256,b.sha256);fs.writeFileSync(f,JSON.stringify({...b,sha256:'broken'}));assert.equal(filter.read(f),null)}finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('default website zoom is saved locally and inherited zoom survives workspace export',()=>{
 const s=state();s.defaultPageZoom=1.25;s.tabs[1].zoom=null;
 assert.equal(session.sanitizeState(s).defaultPageZoom,1.25);
 const exported=session.exportWorkspaces(s);assert.equal(exported.spaces[0].tabs[0].zoom,1.25);assert.equal(exported.spaces[0].tabs[1].zoom,null);
 const restored=session.importWorkspaces(exported);assert.equal(restored.spaces[0].tabs[1].zoom,null);
});

test('history deletion is synchronous in both generations and survives corrupt primary',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jelajah-history-test-'));
 const primary=path.join(dir,'session-backup.json'),previous=path.join(dir,'session-backup.previous.json');
 const deleted={url:'https://deleted.example.test/private',title:'Deleted visit'},kept={url:'https://keep.example.test/',title:'Kept visit'};
 const original={...state(),history:[deleted,kept],bookmarks:[kept]};
 try{
  const store=session.createSessionStore(dir);
  assert(store.write(JSON.stringify(original),true));
  // A queued ordinary save must not overwrite an acknowledged erase.
  assert(store.write(JSON.stringify({...original,theme:'light'})));
  assert(store.write(JSON.stringify({...original,history:[kept]}),true));
  for(const f of [primary,previous]){const contents=fs.readFileSync(f,'utf8');assert(!contents.includes(deleted.url));assert.deepEqual(JSON.parse(contents).history,[kept]);}
  // A later normal save cannot rotate the erased history back into recovery.
  assert(store.write(JSON.stringify({...original,history:[kept],theme:'light'})));assert(store.flush());
  fs.writeFileSync(primary,'broken');
  const recovered=session.createSessionStore(dir);
  assert(recovered.initial().authoritative);assert.deepEqual(recovered.initial().state.history,[kept]);
  assert.equal(recovered.initial().state.tabs.length,2);assert.deepEqual(recovered.initial().state.bookmarks,[kept]);
  assert(recovered.write(JSON.stringify({...original,history:[]}),true));
  for(const f of [primary,previous])assert.deepEqual(JSON.parse(fs.readFileSync(f,'utf8')).history,[]);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test('legacy backup migration removes deleted history and preserves unrelated recovery state',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jelajah-history-legacy-'));
 try{
  let kept={url:'https://keep.example.test/',title:'Kept'},deleted={url:'https://erase.example.test/',title:'Deleted'};
  const p=path.join(dir,'session-backup.json'),q=path.join(dir,'session-backup.previous.json');
  fs.writeFileSync(p,JSON.stringify({...state(),history:[kept],theme:'light'}));
  fs.writeFileSync(q,JSON.stringify({...state(),history:[deleted,kept],theme:'dark'}));
  const store=session.createSessionStore(dir);
  assert.equal(store.initial().authoritative,false);
  assert.deepEqual(JSON.parse(fs.readFileSync(q,'utf8')).history,[kept]);
  assert.equal(JSON.parse(fs.readFileSync(q,'utf8')).theme,'dark');
  assert(store.write(JSON.stringify({...state(),history:[kept],theme:'light'}),true));
  assert(session.createSessionStore(dir).initial().authoritative);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test('ordinary backup rotation respects removed history without explicit privacy commit',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jelajah-history-rotation-'));
 try{
  const deleted={url:'https://removed.example.test/'},kept={url:'https://keep.example.test/'};
  const store=session.createSessionStore(dir);
  assert(store.write(JSON.stringify({...state(),history:[deleted,kept]})));assert(store.flush());
  assert(store.write(JSON.stringify({...state(),history:[kept]})));assert(store.flush());
  const backup=JSON.parse(fs.readFileSync(path.join(dir,'session-backup.previous.json'),'utf8'));
  assert.deepEqual(backup.history,[kept]);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
