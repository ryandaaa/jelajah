'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const session=require('../../app/main/workspace/session-store.cjs'),policy=require('../../app/shared/workspace-policy.js'),Tiles=require('../../app/shared/tiling.js');
function source(n,k){
 const spaces=Array.from({length:k},(_,i)=>'Space '+i),tabs=Array.from({length:n},(_,i)=>({id:'tab'+i,space:spaces[i%k],entries:[{kind:'external',url:'https://example.test/'+i,title:'Fixture '+i}],pos:0,pinned:i%9===0,zoom:1.25,muted:i%11===0,...(i%13===0?{customTitle:'Alias '+i}:{})}));
 return {version:1,spaces,space:spaces[0],tabs,activeBySpace:Object.fromEntries(spaces.map((s,i)=>[s,'tab'+i])),splits:k===1&&n>=2?{[spaces[0]]:Tiles.split('x',.5,Tiles.leaf('tab0'),Tiles.leaf('tab1'))}:{},mru:{},closedTabs:[],bookmarks:[{url:'https://keep.test/'}],history:[{url:'https://history.test/'}]}
}
function restorable(s){return session.importWorkspaces(JSON.parse(JSON.stringify(session.exportWorkspaces(s))))}
function maker(){let i=0;return (space,entry={kind:'home',url:'jelajah://home',title:'Home'},pinned=false)=>({id:'new'+(++i),space,entries:[entry],pos:0,pinned,zoom:null})}
test('638 bounded valid export/import cases restore without limits disagreeing',()=>{
 let cases=0;
 for(let k=1;k<=40;k++)for(const n of [k,k+1,Math.max(k,99),Math.max(k,100),Math.max(k,101),Math.max(k,199),Math.max(k,200),Math.max(k,201),Math.max(k,250),Math.max(k,299),300,Math.max(k,60),Math.max(k,80),Math.max(k,120),Math.max(k,180),Math.max(k,220)]){
  if(cases===638)break;
  const s=source(n,k),data=restorable(s);assert.equal(data.spaces.length,k);assert.equal(data.total,n);
  const restored=policy.plan(source(2,2),{...data,mode:'replace'},maker(),e=>e);
  assert.equal(restored.tabs.length,n);assert.equal(restored.spaces.length,k);
  assert.deepEqual(restored.tabs.map(t=>t.entries[0].url).sort(),s.tabs.map(t=>t.entries[0].url).sort());cases++;
 }
 assert.equal(cases,638);
});
test('merge preflight is all-or-nothing, full size restore preserves non-workspace data and tiling',()=>{
 const existing=source(2,2);const before=JSON.stringify(existing);
 const backup=restorable(source(300,1));
 assert(!policy.fits(existing,backup.spaces));assert.throws(()=>policy.plan(existing,{...backup,mode:'merge'},maker(),e=>e),/limit/);
 assert.equal(JSON.stringify(existing),before);
 const restored=policy.plan(existing,{...backup,mode:'replace'},maker(),e=>e);
 assert.equal(restored.tabs.length,300);assert.equal(restored.spaces.length,1);
 assert.deepEqual(restored.bookmarks,existing.bookmarks);assert.deepEqual(restored.history,existing.history);
 assert.equal(Tiles.ids(restored.splits['Space 0']).length,2);assert(restored.tabs[0].pinned);assert.equal(restored.tabs[0].customTitle,'Alias 0');
 const fitting=policy.plan(existing,{...restorable(source(101,1)),mode:'merge'},maker(),e=>e);
 assert.equal(fitting.tabs.length,103);assert.equal(fitting.spaces.length,3);assert(fitting.spaces.includes('Space 0 (2)'));assert.equal(JSON.stringify(existing),before);
});
test('names, limits and placeholder counting reject malformed or unrestorable inputs',()=>{
 const good=restorable(source(100,2));
 for(const s of ['__proto__','constructor','prototype','', 'x'.repeat(121)]){const bad=structuredClone(good);bad.spaces[0].name=s;assert.throws(()=>session.importWorkspaces(bad))}
 const dup=structuredClone(good);dup.spaces[1].name=dup.spaces[0].name.toUpperCase();assert.throws(()=>session.importWorkspaces(dup));
 const tooMany=structuredClone(restorable(source(300,1)));tooMany.spaces[0].tabs.push({...tooMany.spaces[0].tabs[0],id:'last'});assert.throws(()=>session.importWorkspaces(tooMany));
 const empty=structuredClone(restorable(source(300,1)));empty.spaces.push({name:'Empty',tabs:[]});assert.throws(()=>session.importWorkspaces(empty));
 const old=source(300,40);old.spaces.push('extra');assert.throws(()=>session.exportWorkspaces(old));
});
test('large valid URL backup fits the shared file bound, exceeding it never exports success',()=>{
 const s=source(300,1);for(let i=0;i<300;i++)s.tabs[i].entries[0].url='https://example.test/'+i+'?query='+'a'.repeat(11900);
 const data=session.exportWorkspaces(s);assert(Buffer.byteLength(JSON.stringify(data))>2*1024*1024);assert(Buffer.byteLength(JSON.stringify(data))<policy.MAX_BYTES);assert.equal(session.importWorkspaces(data).total,300);
});

test('failed immediate store commit is not silently applied on later clean exit',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jelajah-import-failure-'));
 try{
  const original=source(2,2),incoming=source(101,1),store=session.createSessionStore(dir);
  assert(store.write(JSON.stringify(original),true));
  const prev=path.join(dir,'session-backup.previous.json');
  fs.rmSync(prev);fs.mkdirSync(prev); // deterministic rename failure, no real user data
  assert.equal(store.write(JSON.stringify(incoming),true),false);
  fs.rmSync(prev,{recursive:true});store.clean();
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'session-backup.json'),'utf8')).tabs.length,2);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
