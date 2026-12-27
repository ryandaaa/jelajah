'use strict';
// The Chrome Web Store does not expose Chrome's installer API to Electron.
// Import the official CRX3 package, verify developer & production publisher proofs,
// then load the unpacked extension under Electron's limited extension APIs.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto');
const {Readable}=require('node:stream'),{pipeline}=require('node:stream/promises');
const yauzl=require('yauzl');
const PUBLISHER='61f7f2a6bfcf74cd0bc1fe2497cc9b04254c658f79f2145392867ea8366367cf';
const LIMIT=100*1024*1024, EXTRACT_LIMIT=150*1024*1024;
function storeID(value){
 if(typeof value!=='string'||value.length>3000)throw Error('Enter a Chrome Web Store URL or extension ID.');
 let s=value.trim();if(/^[a-p]{32}$/.test(s))return s;
 let u;try{u=new URL(s)}catch{throw Error('Invalid Chrome Web Store URL.')}
 if(u.protocol!=='https:'||u.username||u.password||!['chromewebstore.google.com','chrome.google.com'].includes(u.hostname))throw Error('Use an official Chrome Web Store URL.');
 let m=u.pathname.match(/^(?:\/webstore)?\/detail\/(?:[^/]+\/)?([a-p]{32})\/?$/);
 if(!m)throw Error('The URL must point to an extension detail page.');
 return m[1];
}
function fields(bytes){
 let i=0,ret=new Map();
 function vi(){let v=0,m=1;for(let j=0;j<6;j++){if(i>=bytes.length)throw Error('Truncated CRX');let b=bytes[i++];v+=(b&127)*m;if(!(b&128))return v;m*=128}throw Error('Invalid CRX varint')}
 while(i<bytes.length){let tag=vi(),n=Math.floor(tag/8),wire=tag%8;if(!n)throw Error('Invalid CRX header');
  if(wire===2){let size=vi();if(size>bytes.length-i)throw Error('Truncated CRX');let a=ret.get(n)||[];a.push(bytes.subarray(i,i+size));ret.set(n,a);i+=size}
  else if(wire===0)vi();else if(wire===1)i+=8;else if(wire===5)i+=4;else throw Error('Unsupported CRX format');
  if(i>bytes.length)throw Error('Truncated CRX');
 }
 return ret;
}
const idFromBytes=b=>b.toString('hex').replace(/[0-9a-f]/g,x=>String.fromCharCode(97+parseInt(x,16)));
function verifyCrx(data,expected,{publisher=PUBLISHER}={}){
 if(!Buffer.isBuffer(data)||data.length<20||data.length>LIMIT||data.toString('ascii',0,4)!=='Cr24'||data.readUInt32LE(4)!==3)throw Error('Invalid CRX3 package.');
 let n=data.readUInt32LE(8);if(!n||n>2*1024*1024||12+n>=data.length)throw Error('CRX header is too large.');
 let header=data.subarray(12,12+n);for(let marker of ['504b0506','504b0606','504b0607'])if(header.includes(Buffer.from(marker,'hex')))throw Error('Unsafe CRX header.');
 let meta=fields(header),signed=meta.get(10000);if(signed?.length!==1)throw Error('CRX has no signed header.');
 let sid=fields(signed[0]).get(1);if(sid?.length!==1||sid[0].length!==16||idFromBytes(sid[0])!==expected)throw Error('CRX ID does not match the store page.');
 let archive=data.subarray(12+n),len=Buffer.alloc(4);len.writeUInt32LE(signed[0].length);
 let prefix=Buffer.concat([Buffer.from('CRX3 SignedData\0'),len,signed[0]]),developer=null,hasPublisher=false,count=0;
 for(const kind of [2,3])for(const proof of meta.get(kind)||[]){
  if(++count>16)throw Error('Too many CRX signatures.');
  let p=fields(proof),key=p.get(1),sig=p.get(2);if(key?.length!==1||sig?.length!==1)throw Error('Incomplete CRX signature.');
  let hash=crypto.createHash('sha256').update(key[0]).digest(),pub=crypto.createPublicKey({key:key[0],format:'der',type:'spki'});
  if((kind===2&&pub.asymmetricKeyType!=='rsa')||(kind===3&&pub.asymmetricKeyType!=='ec'))throw Error('Signature algorithm mismatch.');
  let verifier=crypto.createVerify('sha256');verifier.update(prefix);verifier.update(archive);if(!verifier.verify(pub,sig[0]))throw Error('Invalid CRX signature.');
  if(idFromBytes(hash.subarray(0,16))===expected)developer=key[0];
  if(hash.toString('hex')===publisher)hasPublisher=true;
 }
 if(!developer||!hasPublisher)throw Error('Missing developer or Chrome Web Store publisher proof.');
 if(archive.readUInt32LE(0)!==0x04034b50)throw Error('CRX payload is not a ZIP archive.');
 return {archive,key:developer.toString('base64'),id:expected};
}
function allowedDownload(u){return u.protocol==='https:'&&!u.username&&!u.password&&(u.hostname==='clients2.google.com'||u.hostname==='chrome.google.com'||u.hostname==='chromewebstore.google.com'||u.hostname.endsWith('.googleusercontent.com')||u.hostname.endsWith('.gvt1.com')||u.hostname.endsWith('.google.com'))}
async function downloadStore(id,fetcher=fetch){
 let u=new URL('https://clients2.google.com/service/update2/crx');u.search=new URLSearchParams({response:'redirect',prodversion:process.versions.chrome||'156.0.8078.159',acceptformat:'crx3',x:'id='+id+'&installsource=ondemand&uc'});
 let controller=new AbortController(),timer=setTimeout(()=>controller.abort(),60000);
 try{
  for(let i=0;i<6;i++){
   if(!allowedDownload(u))throw Error('Untrusted store redirect.');
   let r=await fetcher(u.href,{redirect:'manual',credentials:'omit',signal:controller.signal});if(r.url&&!allowedDownload(new URL(r.url)))throw Error('Untrusted store download destination.');
   if([301,302,303,307,308].includes(r.status)){let l=r.headers.get('location');if(!l)throw Error('Redirect has no destination.');u=new URL(l,u);await r.body?.cancel().catch(()=>{});continue}
   if(!r.ok||r.status===204)throw Error('Chrome Web Store did not return a package (HTTP '+r.status+').');
   let size=Number(r.headers.get('content-length'));if(size>LIMIT)throw Error('Extension package is too large.');
   let chunks=[],sum=0;if(!r.body)throw Error('Empty package.');
   for await(const c of r.body){sum+=c.length;if(sum>LIMIT){controller.abort();throw Error('Extension package is too large.')}chunks.push(Buffer.from(c))}
   return Buffer.concat(chunks,sum);
  }
  throw Error('Too many store redirects.');
 }finally{clearTimeout(timer)}
}
function zipPath(name){
 if(typeof name!=='string'||name.includes('\0')||name.includes('\\')||name.startsWith('/')||/^[a-zA-Z]:/.test(name))throw Error('Unsafe ZIP path.');
 let dir=name.endsWith('/'),parts=name.replace(/\/$/,'').split('/');
 if(!parts.length||parts.some(p=>!p||p==='.'||p==='..'||p.length>255)||name.length>1000)throw Error('Unsafe ZIP path.');
 return {parts,dir};
}
async function extractZip(archive,dest){
 await fsp.mkdir(dest,{recursive:true,mode:0o700});
 let zip=await new Promise((resolve,reject)=>yauzl.fromBuffer(archive,{lazyEntries:true,validateEntrySizes:true,strictFileNames:true},(err,z)=>err?reject(err):resolve(z)));
 return new Promise((resolve,reject)=>{
  let total=0,count=0,seen=new Set(),done=false;
  const fail=e=>{if(done)return;done=true;try{zip.close()}catch{}reject(e)};
  zip.on('error',fail);zip.on('end',()=>{if(!done){done=true;resolve()}});
  zip.on('entry',async entry=>{
   try{
    const {parts,dir}=zipPath(entry.fileName),key=parts.join('/');if(seen.has(key))throw Error('Duplicate ZIP path.');seen.add(key);
    let mode=(entry.externalFileAttributes>>>16)&0xf000;if(mode&&mode!==0x8000&&mode!==0x4000)throw Error('Symlinks and special files are not allowed.');
    if(++count>30000||(total+=entry.uncompressedSize)>EXTRACT_LIMIT||entry.uncompressedSize>EXTRACT_LIMIT)throw Error('Extracted package is too large.');
    if(entry.generalPurposeBitFlag&1)throw Error('Encrypted ZIP archives are not allowed.');
    let file=path.join(dest,...parts);if(!file.startsWith(dest+path.sep))throw Error('Unsafe ZIP path.');
    if(dir)await fsp.mkdir(file,{recursive:true,mode:0o700});
    else{await fsp.mkdir(path.dirname(file),{recursive:true,mode:0o700});let stream=await new Promise((res,rej)=>zip.openReadStream(entry,(err,s)=>err?rej(err):res(s)));await pipeline(stream,fs.createWriteStream(file,{flags:'wx',mode:0o600}))}
    if(!done)zip.readEntry();
   }catch(e){fail(e)}
  });zip.readEntry();
 });
}
async function prepareStore(value,dest,fetcher){
 let id=storeID(value),buffer=await downloadStore(id,fetcher),verified=verifyCrx(buffer,id);
 await extractZip(verified.archive,dest);
 let file=path.join(dest,'manifest.json'),st=await fsp.stat(file);if(!st.isFile()||st.size>2*1024*1024)throw Error('Manifest is too large.');
 let m=JSON.parse(await fsp.readFile(file,'utf8'));
 if(m.manifest_version!==3)throw Error('Jelajah supports Manifest V3 imports only.');
 if(m.key&&m.key!==verified.key)throw Error('Manifest key differs from the verified package.');
 // Preserve extension ID after unpacking rather than deriving it from local path.
 m.key=verified.key;await fsp.writeFile(file,JSON.stringify(m,null,2),{mode:0o600});
 return {id,manifest:m};
}
module.exports={storeID,verifyCrx,extractZip,prepareStore,downloadStore};
