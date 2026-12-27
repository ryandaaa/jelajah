'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {candidates,fetchIcon,iconURL}=require('../../app/main/network/favicon.cjs');
const page='https://web.whatsapp.com/chat',cdn='https://static.whatsapp.net/favicon.svg',fallback='https://web.whatsapp.com/favicon.ico';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="green"/></svg>';
test('site-declared CDN and data icons precede only the site root fallback',()=>{
 const data='data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
 assert.deepEqual(candidates(page,[cdn,cdn,data,'file:///etc/passwd','https://127.0.0.1/a','http://static.whatsapp.net/a','https://user:pw@static.whatsapp.net/a']),[cdn,data,fallback]);
 assert.deepEqual(candidates(page,[]),[fallback]);
 assert.equal(iconURL('https://server.internal/favicon.ico',page),null);
 assert.equal(iconURL('http://127.0.0.1:1234/favicon.ico','http://127.0.0.1:1234/').href,'http://127.0.0.1:1234/favicon.ico')
});
test('fetch CDN SVG without cookies or referer; only return bounded image data',async()=>{
 let seen;
 const v=await fetchIcon(cdn,page,async(u,o)=>{seen=[u,o];return new Response(svg,{headers:{'content-type':'image/svg+xml'}})});
 assert.equal(seen[0],cdn);assert.equal(seen[1].credentials,'omit');assert.equal(seen[1].referrerPolicy,'no-referrer');
 assert.equal(v,'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64'));
 assert.equal(await fetchIcon(cdn,page,async()=>new Response('<html>bad</html>',{headers:{'content-type':'text/html'}})),null);
 assert.equal(await fetchIcon(cdn,page,async()=>new Response(Buffer.alloc(200001),{headers:{'content-type':'image/png'}})),null)
});
test('bounded redirect to a declared-site CDN and reject credential/local targets',async()=>{
 let calls=[];
 const f=async(u)=>{calls.push(u);return u===fallback?new Response(null,{status:302,headers:{location:cdn}}):new Response(svg,{headers:{'content-type':'image/svg+xml'}})};
 assert.ok(await fetchIcon(fallback,page,f));assert.deepEqual(calls,[fallback,cdn]);
 assert.equal(await fetchIcon(fallback,page,async()=>new Response(null,{status:302,headers:{location:'https://127.0.0.1/private'}})),null);
 assert.equal(await fetchIcon(fallback,page,async()=>new Response(null,{status:302,headers:{location:'http://web.whatsapp.com/icon.png'}})),null)
});
test('ICO with generic HTTP content type is detected, and inline SVG stays image data',async()=>{
 const ico=Buffer.from([0,0,1,0,1,0,0,0]);
 assert.equal(await fetchIcon(fallback,page,async()=>new Response(ico,{headers:{'content-type':'application/octet-stream'}})),'data:image/x-icon;base64,'+ico.toString('base64'));
 const data='data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
 assert.equal(await fetchIcon(data,page,()=>{throw Error('must not fetch')}),data)
});
