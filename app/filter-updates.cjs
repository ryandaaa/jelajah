'use strict';
const crypto=require('node:crypto'),fs=require('node:fs');
const URLS=['https://easylist.to/easylist/easylist.txt','https://easylist.to/easylist/easyprivacy.txt'];
const MAX=10*1024*1024;
function validList(text){if(typeof text!=='string'||Buffer.byteLength(text)>MAX||!/^\[Adblock Plus[^\]]*\]/i.test(text.trimStart())||text.split('\n').length<1000)throw Error('Invalid filter list');return text}
function bundle(a,b,time=Date.now()){return {version:1,updatedAt:time,lists:[validList(a),validList(b)],sha256:crypto.createHash('sha256').update(a+'\n'+b).digest('hex')}}
function read(file){try{if(fs.statSync(file).size>2*MAX+4096)return null;const b=JSON.parse(fs.readFileSync(file,'utf8'));if(b.version!==1||!Array.isArray(b.lists)||b.lists.length!==2)return null;const c=bundle(...b.lists,b.updatedAt);return c.sha256===b.sha256?c:null}catch{return null}}
async function fetchOne(url,fetcher=fetch){const timeout=AbortSignal.timeout(25000),r=await fetcher(url,{redirect:'error',credentials:'omit',signal:timeout,headers:{'Accept':'text/plain'}});if(!r.ok||!r.body||Number(r.headers.get('content-length')||0)>MAX)throw Error('Filter download failed');
 const reader=r.body.getReader(),chunks=[];let size=0;try{while(true){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>MAX){await reader.cancel();throw Error('Filter list too large')}chunks.push(Buffer.from(item.value))}}finally{reader.releaseLock()}return validList(Buffer.concat(chunks).toString('utf8'))}
async function fetchBundle(fetcher=fetch){const [a,b]=await Promise.all(URLS.map(url=>fetchOne(url,fetcher)));return bundle(a,b)}
module.exports={URLS,validList,bundle,read,fetchBundle};
