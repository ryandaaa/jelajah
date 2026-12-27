'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const lib=require('../../app/renderer/shared/lucide-icons.js');
test('official offline icon subset covers all browser icon call sites',()=>{
 assert.equal(lib.version,'1.96.0');
 assert.equal(Object.keys(lib.paths).length,50);
 const renderer=path.join(__dirname,'../../app/renderer');
 const chrome=fs.readdirSync(renderer).filter(name=>name.endsWith('.js')).map(name=>fs.readFileSync(path.join(renderer,name),'utf8')).join('\n');
 for(const m of chrome.matchAll(/\bI\('([A-Za-z]+)'\)/g)) assert(Object.hasOwn(lib.paths,m[1]),m[1]);
 assert(!chrome.includes('Object.assign(paths,'));
 for(const [name,shape] of Object.entries(lib.paths)){
  const svg=lib.icon(name);
  assert(svg.includes('data-lucide="'+lib.source[name]+'"'));
  assert(svg.includes(shape));
  assert(!/<script|\bhref\s*=|\bon\w+\s*=/i.test(svg));
  assert(svg.includes('aria-hidden="true"'));
 }
 assert.equal(lib.icon('__proto__'),lib.icon('file'));
 assert(fs.readFileSync(path.join(__dirname,'../../app/renderer/shared/LUCIDE-LICENSE.txt'),'utf8').includes('ISC License'));
});
