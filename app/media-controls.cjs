'use strict';
// Executed only inside the tab that actually started playing media.
// All controls are explicit user gestures; never fetch audio or start it automatically.
function pageMedia(action){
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
 const meta=navigator.mediaSession?.metadata;
 let art='';
 try{const items=meta?.artwork||[];const match=[...document.images].find(i=>i.complete&&i.naturalWidth>0&&items.some(a=>a.src===i.currentSrc||a.src===i.src));if(match){const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.drawImage(match,0,0,64,64);art=c.toDataURL('image/png')}}catch{}
 return {title:String(meta?.title||document.title||host).slice(0,160),artist:String(meta?.artist||host).slice(0,100),playing:!media.paused&&!media.ended,previous:!!prev,next:!!next,art:art.slice(0,35000)};
}
function source(action='probe'){return '('+pageMedia.toString()+')('+JSON.stringify(action)+')'}
module.exports={source};
