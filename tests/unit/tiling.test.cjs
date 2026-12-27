const test=require('node:test'),assert=require('node:assert/strict'),T=require('../../app/shared/tiling.js');
test('binary split tree inserts adjacent to target without changing other panes',()=>{
 const t=T.insert(T.leaf('a'),'a','b','right');const n=T.insert(t,'b','c','top');
 assert.deepEqual(T.ids(n),['a','c','b']);assert.equal(n.axis,'x');assert.equal(n.second.axis,'y');assert(T.valid(n,['a','b','c']));
});
test('moving existing tile collapses old branch; no duplicate tab IDs',()=>{
 const a=T.insert(T.insert(T.leaf('a'),'a','b','right'),'b','c','top');
 const b=T.insert(a,'a','c','left');assert.deepEqual(T.ids(b),['c','a','b']);assert(T.valid(b,['a','b','c']));const c=T.remove(b,'b');assert.deepEqual(T.ids(c),['c','a']);assert(T.valid(c,['a','c']));
});
test('split cap, malformed state, migration and precise target edges',()=>{
 let t=T.leaf('a');for(const id of ['b','c','d','e','f'])t=T.insert(t,'a',id,'bottom');assert(T.valid(t,['a','b','c','d','e','f']));assert.equal(T.insert(t,'a','g','right'),null);
 assert(!T.valid(T.split('x',.5,T.leaf('a'),T.leaf('a')),['a']));
 assert(T.valid(T.migrate({left:'a',right:'b',ratio:.5}),['a','b']));
 const r={x:100,y:100,width:500,height:300};assert.equal(T.edgeFor(r,110,250),'left');assert.equal(T.edgeFor(r,350,105),'top');assert.deepEqual(T.preview(r,'right'),{x:350,y:100,width:250,height:300});
});
