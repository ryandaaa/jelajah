'use strict';
// Runs only inside a tab that has actually reported media playback. Artwork
// is the image declared by that tab; never fetch audio or video.
async function pageMedia(action,previousArtKey){
 const host=location.hostname;
 const nodes=[...document.querySelectorAll('audio,video')].filter(m=>m.readyState>0||!m.paused);
 const media=nodes.find(m=>!m.paused&&!m.ended)||nodes.find(m=>!m.ended&&m.currentTime>0)||nodes[0];
 if(!media||media.ended)return null;
 const specific=host==='music.youtube.com'?{previous:'.previous-button',next:'.next-button'}:host==='www.youtube.com'||host==='youtube.com'?{previous:'.ytp-prev-button',next:'.ytp-next-button'}:host==='open.spotify.com'?{previous:'[data-testid="control-button-skip-back"]',next:'[data-testid="control-button-skip-forward"]'}:{};
 const find=key=>{const label=key==='previous'?'Previous':'Next';const s=[specific[key],`button[aria-label="${label} track"]`,`button[aria-label="${label} song"]`].filter(Boolean).join(',');return [...document.querySelectorAll(s)].find(b=>!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&b.offsetWidth>0&&b.offsetHeight>0)};
 const prev=find('previous'),next=find('next');
 if(action==='toggle'){if(media.paused)media.play().catch(()=>{});else media.pause()}
 if(action==='previous'&&prev)prev.click();
 if(action==='next'&&next)next.click();
 let seeked=false;
 const duration=Number.isFinite(media.duration)&&media.duration>0?Math.min(media.duration,86400):0;
 let seekable=false;try{seekable=duration>0&&Array.from({length:media.seekable.length},(_,i)=>media.seekable.end(i)-media.seekable.start(i)).some(n=>n>.1)}catch{}
 if(action?.kind==='seek'&&seekable&&Number.isFinite(action.position)){
  try{const requested=Math.max(0,Math.min(duration,action.position));for(let i=0;i<media.seekable.length;i++){const start=media.seekable.start(i),end=media.seekable.end(i);if(requested>=start&&requested<=end){media.currentTime=requested;seeked=true;break}}}catch{}
 }
 const meta=navigator.mediaSession?.metadata,items=Array.isArray(meta?.artwork)?meta.artwork.slice(0,12):[];
 let art='',artKey='';
 const candidate=items.find(a=>typeof a.src==='string'&&a.src.length<=4096);
 try{if(candidate)artKey=new URL(candidate.src,location.href).href}catch{}
 if(artKey&&artKey!==previousArtKey){
  const render=img=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.drawImage(img,0,0,64,64);return c.toDataURL('image/png')};
  try{const match=[...document.images].find(i=>i.complete&&i.naturalWidth>0&&(i.currentSrc===artKey||i.src===artKey));if(match)art=render(match)}catch{}
  if(!art)try{
   const u=new URL(artKey);
   if(u.protocol==='https:'||u.origin===location.origin&&['http:','blob:'].includes(u.protocol)){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),650);
    try{
     const response=await fetch(u.href,{credentials:'omit',mode:'cors',cache:'force-cache',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
     const type=String(response.headers.get('content-type')||'').split(';')[0].toLowerCase(),length=Number(response.headers.get('content-length')||0);
     if(response.ok&&['image/png','image/jpeg','image/webp','image/avif','image/gif'].includes(type)&&length<=524288&&response.body){
      const reader=response.body.getReader(),parts=[];let size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>524288){controller.abort();break}parts.push(value)}
      if(size<=524288&&!controller.signal.aborted){const bitmap=await createImageBitmap(new Blob(parts,{type}),{resizeWidth:64,resizeHeight:64});try{art=render(bitmap)}finally{bitmap.close()}}
     }
    }finally{clearTimeout(timer)}
   }
  }catch{}
 }
 return {title:String(meta?.title||document.title||host).slice(0,160),artist:String(meta?.artist||host).slice(0,100),playing:!media.paused&&!media.ended,previous:!!prev,next:!!next,art:art.slice(0,35000),artKey:artKey.slice(0,4096),position:Number.isFinite(media.currentTime)?Math.max(0,Math.min(86400,media.currentTime)):0,duration,seekable,seeked};
}
function source(action='probe',previousArtKey=''){return '('+pageMedia.toString()+')('+JSON.stringify(action)+','+JSON.stringify(previousArtKey)+')'}
module.exports={source};
