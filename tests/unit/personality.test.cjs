const test=require('node:test'),assert=require('node:assert/strict'),P=require('../../app/renderer/shared/personality.js');
test('at least sixty unique local headlines',()=>assert.ok(new Set([...P.general,...P.developer,...Object.values(P.contextual).flat()]).size>=60));
test('context eligibility only from time and tab count',()=>{
 assert.deepEqual(P.eligible(new Date(2026,11,27,12),1),[]);
 assert.deepEqual(P.eligible(new Date(2026,11,27,4),1),P.contextual.dawn);
 assert.deepEqual(P.eligible(new Date(2026,11,28,9),1),P.contextual.monday);
 assert.deepEqual(P.eligible(new Date(2026,11,25,16),1),P.contextual.friday);
 for(const [n,t] of [[10,'ten'],[20,'twenty'],[30,'thirty'],[50,'fifty']])assert.deepEqual(P.eligible(new Date(2026,11,27,12),n),P.contextual[t]);
});
test('no repeated headline in last twelve draws, contextual fallback',()=>{
 const choose=P.createPicker(()=>.95),d=new Date(2026,11,27,12);
 const last=[];for(let i=0;i<300;i++){const x=choose(d,50);assert.ok(x&&!last.includes(x));last.push(x);if(last.length>12)last.shift()}
});
test('context is occasional, never ineligible',()=>{const choose=P.createPicker(()=>.1);assert.ok(P.general.includes(choose(new Date(2026,11,27,4),50)));const selected=P.createPicker(()=>.9)(new Date(2026,11,27,12),1);assert.ok(P.general.includes(selected))});
