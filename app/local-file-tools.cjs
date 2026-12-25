'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto'),{Readable}=require('node:stream');
const MIME={'.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8','.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.avif':'image/avif','.bmp':'image/bmp','.ico':'image/x-icon','.svg':'image/svg+xml'};
const MAX=128*1024*1024;
const htmlCSP="default-src 'none'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; worker-src blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
function createRegistry(){
 const files=new Map();
 function add(input){
  if(typeof input!=='string'||!path.isAbsolute(input)||input.includes('\0'))return null;
  try{const real=fs.realpathSync(input),ext=path.extname(real).toLowerCase(),stat=fs.statSync(real),mime=MIME[ext];if(!mime||!stat.isFile()||stat.size>MAX)return null;
   const token=randomUUID(),url='jelajah-local://'+token+'/view';files.set(token,{real,mime,url});return {token,url,title:path.basename(input).slice(0,180)}
  }catch{return null}
 }
 function get(token){return files.get(token)||null}
 function drop(token){files.delete(token)}
 async function respond(request){
  try{
   const u=new URL(request.url);if(u.protocol!=='jelajah-local:'||u.pathname!=='/view'||u.username||u.password||u.port||!files.has(u.hostname))return new Response('Not found',{status:404});
   if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
   const f=files.get(u.hostname),real=fs.realpathSync(f.real);if(real!==f.real)return new Response('File changed',{status:410});
   const st=fs.statSync(real);if(!st.isFile()||st.size>MAX)return new Response('File unavailable',{status:410});
   const headers={'Content-Type':f.mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'};
   if(f.mime.startsWith('text/html')||f.mime==='image/svg+xml')headers['Content-Security-Policy']=htmlCSP;
   const raw=request.headers.get('range');let start=0,end=st.size-1,status=200;
   if(raw){const m=raw.match(/^bytes=(\d*)-(\d*)$/);if(!m||!st.size||!m[1]&&!m[2])return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+st.size}});if(m[1]){start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),end):end}else start=Math.max(0,st.size-Number(m[2]));if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end||end>=st.size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+st.size}});status=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+st.size}
   headers['Content-Length']=String(Math.max(0,end-start+1));
   return new Response(request.method==='HEAD'||st.size===0?null:Readable.toWeb(fs.createReadStream(real,{start,end})),{status,headers})
  }catch{return new Response('Local file unavailable',{status:404})}
 }
 return {add,get,drop,respond}
}
module.exports={createRegistry};
