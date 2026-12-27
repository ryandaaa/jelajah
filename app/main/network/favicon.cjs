'use strict';
const {isIP}=require('node:net');
const MAX_BYTES=200000;
const TYPES=new Set(['image/png','image/jpeg','image/webp','image/gif','image/x-icon','image/vnd.microsoft.icon','image/svg+xml','image/bmp','image/avif']);
function webURL(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u:null}catch{return null}}
function iconURL(value,page){
 const top=webURL(page),u=webURL(value);if(!top||!u)return null;
 if(u.origin===top.origin)return u;
 // Explicit website/CDN icons may be cross-origin, but not cross-origin
 // cleartext, local hostnames or literal IPs.
 const h=u.hostname.toLowerCase().replace(/\.$/,'').replace(/^\[|\]$/g,'');
 if(u.protocol!=='https:'||isIP(h)||!h.includes('.')||/(^|\.)(localhost|local|internal|lan|home|test|invalid)$/.test(h))return null;
 return u
}
function candidates(page,declared){
 const top=webURL(page);if(!top)return [];
 const found=new Set();
 for(const raw of Array.isArray(declared)?declared.slice(0,12):[]){
  if(typeof raw!=='string'||raw.length>280000)continue;
  const data=/^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=]+)$/i.exec(raw);
  if(data&&TYPES.has(data[1].toLowerCase()))found.add(raw);
  else{const u=iconURL(raw,page);if(u){u.hash='';found.add(u.href)}}
  if(found.size>=7)break;
 }
 found.add(new URL('/favicon.ico',top).href);
 return [...found]
}
function imageMime(buf,header){
 if(buf.length>=4&&buf[0]===0&&buf[1]===0&&buf[2]===1&&buf[3]===0)return 'image/x-icon';
 if(buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(buf[0]===255&&buf[1]===216&&buf[2]===255)return 'image/jpeg';
 if(/^GIF8[79]a/.test(buf.subarray(0,6).toString('ascii')))return 'image/gif';
 if(buf.subarray(0,4).toString('ascii')==='RIFF'&&buf.subarray(8,12).toString('ascii')==='WEBP')return 'image/webp';
 if(TYPES.has(header))return header;
 return null
}
async function fetchIcon(raw,page,fetcher,signal){
 let mime,buf;
 const data=/^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=]+)$/i.exec(raw);
 if(data){mime=data[1].toLowerCase();if(!TYPES.has(mime)||data[2].length>Math.ceil(MAX_BYTES/3)*4)return null;buf=Buffer.from(data[2],'base64')}
 else{
  let u=iconURL(raw,page);if(!u)return null;
  for(let n=0;n<3;n++){
   if(signal?.aborted)return null;
   const resp=await fetcher(u.href,{credentials:'omit',redirect:'manual',referrerPolicy:'no-referrer',signal});
   if([301,302,303,307,308].includes(resp.status)){
    await resp.body?.cancel().catch(()=>{});
    const loc=resp.headers.get('location');if(!loc||n===2)return null;
    const target=iconURL(new URL(loc,u).href,page);if(!target||u.protocol==='https:'&&target.protocol!=='https:')return null;
    u=target;continue
   }
   if(!resp.ok||Number(resp.headers.get('content-length'))>MAX_BYTES){await resp.body?.cancel().catch(()=>{});return null}
   mime=(resp.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
   const parts=[];let size=0;
   for await(const c of resp.body||[]){size+=c.length;if(size>MAX_BYTES)return null;parts.push(Buffer.from(c))}
   buf=Buffer.concat(parts,size);break
  }
 }
 if(!buf||!buf.length||buf.length>MAX_BYTES)return null;
 mime=imageMime(buf,mime);if(!mime)return null;
 return 'data:'+mime+';base64,'+buf.toString('base64')
}
module.exports={candidates,fetchIcon,iconURL};
