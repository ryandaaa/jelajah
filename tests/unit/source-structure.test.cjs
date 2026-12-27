'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createPrivateLifecycle} = require('../../app/main/privacy/private-window.cjs');

const root = path.resolve(__dirname, '../../app');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
function asset(from,relative){
  const target = path.resolve(path.dirname(from),relative);
  assert(target.startsWith(root+path.sep), `Asset escapes app: ${from} -> ${relative}`);
  assert(fs.statSync(target).isFile(), `Missing asset: ${from} -> ${relative}`);
  return target;
}
function collect(dir) {
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry => {
    const p=path.join(dir,entry.name);
    return entry.isDirectory()&&entry.name!=='node_modules'?collect(p):entry.isFile()?[p]:[];
  });
}

test('trusted renderer entrypoints resolve ordered local scripts, styles, and imported assets', () => {
  for (const file of fs.readdirSync(root).filter(f=>f.endsWith('.html'))) {
    const html=read(file),from=path.join(root,file);
    for (const match of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)) asset(from,match[1]);
    assert.match(html,/script-src 'self'/);
    assert(!html.includes('script-src *'));
    assert.match(html,/font-src 'self' data:/);
  }
  const chrome=read('chrome.html');
  for(const name of ['renderer/shared/lucide-icons.js','assets/images/journal-images.js','renderer/local-pages.js','renderer/context-menus.js']) {
    assert(chrome.indexOf(name)>=0&&chrome.indexOf(name)<chrome.indexOf('renderer/chrome.js'),name);
  }
  const css=read('styles/chrome.css');
  const imports=[...css.matchAll(/@import url\("([^"]+)"\)/g)].map(x=>x[1]);
  assert.deepEqual(imports,['foundation.css','shell-and-canvas.css','local-pages.css','panes-and-sidebar.css','toolbar-and-overlays.css','utility-pages.css','navigation-and-reader.css','private-and-window-modes.css']);
  for(const name of imports) asset(path.join(root,'styles/chrome.css'),name);
  const foundation=read('styles/foundation.css');
  for(const weight of [400,500,600,700]) {
    const name=`../assets/fonts/onest-${weight}.ttf`;
    assert(foundation.includes(name));
    const f=fs.readFileSync(asset(path.join(root,'styles/foundation.css'),name));
    assert.equal(f.subarray(0,4).toString('hex'),'00010000');
  }
});

test('main/preload absolute local paths and static relative imports are present after source moves', () => {
  for(const p of collect(root).filter(f=>/\.(?:js|cjs)$/.test(f))) {
    const source=fs.readFileSync(p,'utf8');
    for(const m of source.matchAll(/require\(['"](\.[^'"]+)['"]\)/g)) asset(p,m[1]);
    for(const m of source.matchAll(/__dirname\s*,\s*['"]([^'"]+)['"]/g)) {
      // These static paths are renderer documents, preloads, local filters or desktop helpers.
      if (/\.(?:html|js|cjs|txt|py)$/.test(m[1])) asset(p,m[1]);
    }
  }
  assert.match(read('main.cjs'),/chromePath=path\.join\(__dirname,'chrome\.html'\)/);
  assert.match(read('main.cjs'),/preload:path\.join\(__dirname,'main\/network\/youtube-guard\.cjs'\)/);
  assert.match(read('main.cjs'),/e\.senderFrame\?\.url===trustedURL/);
});

test('private lifecycle allocates its own profile only in explicit private mode', t=>{
  const calls=[],app={setPath:(k,v)=>calls.push([k,v]),setAppLogsPath:v=>calls.push(['logs',v])};
  const normal=createPrivateLifecycle(app,false);
  assert.equal(normal.privateRoot,null);assert.deepEqual(calls,[]);
  normal.cleanPrivateAfterExit();
  const isolated=createPrivateLifecycle(app,true);
  t.after(()=>fs.rmSync(isolated.privateRoot,{recursive:true,force:true}));
  assert.equal(path.dirname(isolated.privateRoot),os.tmpdir());
  assert.match(path.basename(isolated.privateRoot),/^jelajah-private-[A-Za-z0-9]+$/);
  assert(fs.statSync(isolated.privateRoot).isDirectory());
  assert.deepEqual(calls.map(x=>x[0]),['userData','sessionData','crashDumps','logs']);
  assert(calls.every(x=>x[1]===isolated.privateRoot));
});
