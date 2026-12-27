'use strict';
// Site-scoped, bundled script. Never sends information to any service and
// does not expose Electron or Node APIs to web pages.
const HOSTS=['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'];
function isYouTube(value){try{const u=new URL(value);return u.protocol==='https:'&&HOSTS.includes(u.hostname)&&!u.username&&!u.password}catch{return false}}
function isYouTubeAdRequest(source,target){
 if(!isYouTube(source))return false;
 try{
  const u=new URL(target),h=u.hostname,p=u.pathname.toLowerCase();
  if(!['http:','https:'].includes(u.protocol))return false;
  if(['doubleclick.net','googlesyndication.com','googleadservices.com'].some(d=>h===d||h.endsWith('.'+d)))return true;
  return HOSTS.includes(h)&&(
   p==='/pagead'||p.startsWith('/pagead/')||p==='/api/stats/ads'||p.startsWith('/api/stats/ads/')||p.startsWith('/get_midroll_info')
  );
 }catch{return false}
}
function installYouTubeGuard(policy) {
 'use strict';
 const hosts=['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'];
 const host=location.hostname;
 if(window.top!==window||location.protocol!=='https:'||!hosts.includes(host))return;
 const key=Symbol.for('jelajah.youtube.guard.v1');
 const prior=window[key];
 if(prior&&typeof prior.stop==='function'){try{prior.stop()}catch{}}
 if(!policy.enabled||policy.excluded.includes(host))return;
 const adFields=['adPlacements','playerAds','adSlots','adBreakParams','adBreakHeartbeatParams','instreamAdBreak'];
 const undos=[];let running=true,observer=null,playerObserver=null,observedPlayer=null,timer=null,queued=null,activeAd=null;
 const has=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
 const object=o=>o!==null&&typeof o==='object';
 const playerShape=o=>object(o)&&['playabilityStatus','videoDetails','streamingData','playerConfig','playerResponse'].some(k=>has(o,k));
 function prune(o,explicit=false){
  if(!object(o)||(!explicit&&!playerShape(o)))return o;
  for(const field of adFields)if(has(o,field))try{delete o[field]}catch{}
  if(object(o.playerResponse))for(const field of adFields)if(has(o.playerResponse,field))try{delete o.playerResponse[field]}catch{}
  return o;
 }
 function playerEndpoint(value){try{const u=new URL(value,location.href);return u.protocol==='https:'&&hosts.includes(u.hostname)&&/^\/youtubei\/v1\/player\/?$/.test(u.pathname)}catch{return false}}
 function hook(obj,name,make){
  try{const orig=Object.getOwnPropertyDescriptor(obj,name);if(!orig||typeof orig.value!=='function'||!orig.configurable)return;
   const patched=make(orig.value);
   Object.defineProperty(obj,name,{...orig,value:patched});
   undos.push(()=>{if(Object.getOwnPropertyDescriptor(obj,name)?.value===patched)Object.defineProperty(obj,name,orig)});
  }catch{}
 }
 // Preserve native method signatures/semantics. Only mutate known player-shaped
 // data; other JSON, including account/API results, is returned unchanged.
 hook(JSON,'parse',original=>function(...args){const value=Reflect.apply(original,this,args);return running?prune(value):value});
 if(typeof Response==='function')hook(Response.prototype,'json',original=>function(...args){
  const matching=playerEndpoint(this.url);
  const result=Reflect.apply(original,this,args);
  return matching?result.then(o=>running?prune(o,true):o):result;
 });
 if(typeof XMLHttpRequest==='function'){
  try{
   const proto=XMLHttpRequest.prototype,original=Object.getOwnPropertyDescriptor(proto,'response');
   if(original?.configurable&&typeof original.get==='function'){
    const getter=function(){const value=Reflect.apply(original.get,this,[]);return running&&playerEndpoint(this.responseURL)&&this.responseType==='json'?prune(value,true):value};
    Object.defineProperty(proto,'response',{...original,get:getter});
    undos.push(()=>{if(Object.getOwnPropertyDescriptor(proto,'response')?.get===getter)Object.defineProperty(proto,'response',original)});
   }
  }catch{}
 }
 // Early inline initial-player assignment, without unsafe global proxying.
 try{
  const name='ytInitialPlayerResponse',original=Object.getOwnPropertyDescriptor(window,name);
  if(!original||(original.configurable&&'value' in original&&original.writable)){
   let value=prune(original?.value,true);
   const get=()=>value,set=v=>{value=running?prune(v,true):v};
   Object.defineProperty(window,name,{get,set,configurable:true,enumerable:original?.enumerable??true});
   undos.push(()=>{if(Object.getOwnPropertyDescriptor(window,name)?.get===get){if(original)Object.defineProperty(window,name,{...original,value});else if(value!==undefined)Object.defineProperty(window,name,{value,writable:true,configurable:true,enumerable:true});else delete window[name]}});
  }
 }catch{}
 // Do not hide, pause, or alter ordinary content. Ad controls are acted upon
 // only within the actual player while its ad state is present.
 const css='ytd-ad-slot-renderer,ytd-promoted-sparkles-web-renderer,ytd-promoted-sparkles-text-search-renderer,ytm-promoted-sparkles-web-renderer,ytmusic-ad-slot-renderer,#masthead-ad {display:none!important}';
 let style;
 function mountStyle(){if(!running||style?.isConnected||!document.documentElement)return;style=document.createElement('style');style.textContent=css;document.documentElement.append(style)}
 function shown(el){try{return !!el&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&getComputedStyle(el).display!=='none'&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'}catch{return false}}
 function restore(){
  const r=activeAd;activeAd=null;if(!r)return;
  try{if(r.imposedMute&&r.video.muted===true)r.video.muted=r.muted}catch{}
  try{if(r.imposedRate&&r.video.playbackRate===r.imposedRate)r.video.playbackRate=r.rate}catch{}
 }
 function observePlayer(player){
  if(player===observedPlayer)return;
  playerObserver?.disconnect();observedPlayer=player;
  if(player&&typeof MutationObserver==='function'){playerObserver=new MutationObserver(schedule);playerObserver.observe(player,{attributes:true,attributeFilter:['class'],childList:true,subtree:false})}
 }
 function tick(){
  if(!running)return;
  mountStyle();
  const player=document.querySelector('#movie_player.html5-video-player,.html5-video-player');
  observePlayer(player);
  const video=player?.querySelector('video');
  // 'ad-interrupting' can appear before an ad media element is ready.
  // Require visible ad-specific UI for that transitional state.
  const explicitAd=!!player?.classList.contains('ad-showing');
  const transitionAd=!!player?.classList.contains('ad-interrupting')&&[...player.querySelectorAll('.ytp-ad-player-overlay,.ytp-ad-text,.ytp-ad-preview-container,button.ytp-ad-skip-button-modern')].some(shown);
  const isAd=!!(video&&(explicitAd||transitionAd));
  if(!isAd){restore();return}
  if(activeAd?.video!==video){restore();activeAd={video,muted:video.muted,rate:video.playbackRate,imposedMute:false,imposedRate:null,clicked:null,signature:null,seeked:false}}
  const r=activeAd;
  const skip=[...player.querySelectorAll('button.ytp-ad-skip-button,button.ytp-ad-skip-button-modern,button.ytp-skip-ad-button,.ytp-ad-skip-button-container button')].find(shown);
  if(skip&&r.clicked!==skip){r.clicked=skip;try{skip.click()}catch{};return}
  // Only accelerate an active ad. Restore when the ad class disappears.
  try{if(!video.muted){video.muted=true;r.imposedMute=true}}catch{}
  try{if(video.playbackRate<16){video.playbackRate=16;r.imposedRate=video.playbackRate}}catch{}
  // Skip ahead if the ad is seekable. At most once per actual media/duration
  // within an ad state, rather than repeatedly seeking the normal program.
  try{
   const dur=video.duration,target=Math.max(0,dur-.15),sig=String(video.currentSrc||'')+'|'+dur;
   if(r.signature!==sig){r.signature=sig;r.seeked=false}
   if(explicitAd&&!r.seeked&&Number.isFinite(dur)&&dur>0&&video.currentTime<target&&Array.from({length:video.seekable.length},(_,i)=>i).some(i=>video.seekable.start(i)<=target&&video.seekable.end(i)>=target)){
    r.seeked=true;video.currentTime=target;
   }
  }catch{}
 }
 function schedule(){if(!running||queued!==null)return;queued=setTimeout(()=>{queued=null;tick()},120)}
 function start(){
  if(!running)return;
  mountStyle();
  if(document.documentElement&&typeof MutationObserver==='function'){observer=new MutationObserver(schedule);observer.observe(document.documentElement,{childList:true,subtree:true})}
  timer=setInterval(tick,500);tick();
 }
 function stop(){
  if(!running)return;running=false;clearTimeout(queued);clearInterval(timer);observer?.disconnect();playerObserver?.disconnect();
  document.removeEventListener('DOMContentLoaded',start);restore();style?.remove();
  for(let i=undos.length-1;i>=0;i--)try{undos[i]()}catch{}
  try{if(window[key]?.stop===stop)delete window[key]}catch{}
 }
 Object.defineProperty(window,key,{value:Object.freeze({stop}),configurable:true});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
}
function source(enabled,excluded=[]){return '('+installYouTubeGuard.toString()+')('+JSON.stringify({enabled:!!enabled,excluded:excluded.filter(x=>HOSTS.includes(x))})+');'}
// When loaded as an Electron sandboxed preload, only the small boolean
// configuration is read from the main process; no bridge is exposed.
if(typeof process!=='undefined'&&process.type==='renderer'){
 if(window.top===window&&isYouTube(location.href)){
  const {contextBridge,ipcRenderer}=require('electron');
  try{
   const policy=ipcRenderer.sendSync('jelajah:youtube-policy');
   if(policy?.enabled&&!policy.excluded.includes(location.hostname)){
    // Runs synchronously in the site's main world before its inline scripts.
    // The function is serialized; no Electron or Node references cross worlds.
    contextBridge.executeInMainWorld({func:installYouTubeGuard,args:[policy]});
   }
   ipcRenderer.send('jelajah:youtube-status',true);
  }catch{ipcRenderer.send('jelajah:youtube-status',false)}
 }
}else module.exports={isYouTube,isYouTubeAdRequest,source,installYouTubeGuard};

// Optional standard login-form save prompt. This sandboxed preload exposes no
// page-facing API. Only when the owner enables the feature and keyring is
// available does it observe a trusted, same-origin top-level POST submission.
if(typeof process!=='undefined'&&process.type==='renderer'&&window.top===window&&location.protocol==='https:'){
 const {ipcRenderer}=require('electron');
 let enabled=false;try{enabled=ipcRenderer.sendSync('jelajah:password-policy')===true}catch{}
 if(enabled){
  let lastInteraction=0;
  for(const kind of ['pointerdown','keydown'])window.addEventListener(kind,e=>{if(e.isTrusted)lastInteraction=Date.now()},{capture:true,passive:true});
  window.addEventListener('submit',e=>{
   try{
    if(!e.isTrusted||Date.now()-lastInteraction>5000||!(e.target instanceof HTMLFormElement)||ipcRenderer.sendSync('jelajah:password-policy')!==true)return;
    const form=e.target;if(form.method.toLowerCase()!=='post'||form.target&&!['_self',''].includes(form.target))return;
    const action=new URL(form.action||location.href,location.href);if(action.origin!==location.origin)return;
    const visible=x=>x instanceof HTMLInputElement&&!x.disabled&&!x.readOnly&&x.getClientRects().length>0&&getComputedStyle(x).visibility!=='hidden';
    const pw=[...form.querySelectorAll('input[type=password]')].filter(visible);
    if(pw.length!==1||pw[0].autocomplete==='new-password'||!pw[0].value||pw[0].value.length>8192)return;
    const names=[...form.querySelectorAll('input')].filter(x=>visible(x)&&['text','email','tel'].includes(x.type)&&x.autocomplete!=='one-time-code');
    const user=names.find(x=>x.autocomplete==='username')||names.find(x=>x.type==='email')||(names.length===1?names[0]:null);
    if(user&&user.value.length>1024)return;
    ipcRenderer.send('jelajah:password-submitted',{origin:location.origin,action:action.origin,username:user?.value||'',password:pw[0].value});
   }catch{}
  },true);
 }
}

// Boolean-only dirty-page hint for the opt-in memory saver, no form values.
if(typeof process!=='undefined'&&process.type==='renderer'&&window.top===window){
 const {ipcRenderer}=require('electron');let reported=false;
 for(const kind of ['input','change'])window.addEventListener(kind,e=>{if(reported||!e.isTrusted||!e.target?.closest?.('input,textarea,select,[contenteditable]'))return;reported=true;ipcRenderer.send('jelajah:dirty-page')},{capture:true,passive:true});
}

// Linux notification compatibility. Use the local libnotify pathway when
// present for direct and page-side service-worker notifications. No network.
if(typeof process!=='undefined'&&process.type==='renderer'&&process.platform==='linux'&&process.versions?.electron?.startsWith('45.')&&window.top===window&&location.protocol==='https:'){
 const {contextBridge,ipcRenderer}=require('electron');
 try{
  contextBridge.exposeInMainWorld('__jelajahNotificationCompat',{
   permission:()=>ipcRenderer.sendSync('jelajah:notification-permission'),
   show:(title,body,tag,silent,directId=null)=>ipcRenderer.invoke('jelajah:page-notification',{title,body,tag,silent,directId}),
   directEnabled:()=>ipcRenderer.sendSync('jelajah:direct-notice-enabled'),
   close:id=>ipcRenderer.invoke('jelajah:page-notification-close',id),
   onEvent:callback=>{ipcRenderer.on('jelajah:direct-notice-event',(_e,value)=>{if(typeof value?.id==='string'&&['click','close'].includes(value.type))callback(value.id,value.type)})}
  });
  contextBridge.executeInMainWorld({func:()=>{
   // Electron's boolean check otherwise reports Ask as denied, so
   // a site that tests permission === 'default' never offers its opt-in.
   const permission=Object.getOwnPropertyDescriptor(Notification,'permission');
   if(permission?.configurable)Object.defineProperty(Notification,'permission',{...permission,get:()=>window.__jelajahNotificationCompat.permission()});
   // Linux systems with libnotify can use a bounded, origin-checked local
   // notification bridge instead of Chromium's unreliable desktop portal.
   // Native permission requests and other static Notification methods remain.
   if(window.__jelajahNotificationCompat.directEnabled()){
    const Native=window.Notification,active=new Map();
    const dispatch=(n,type)=>n.dispatchEvent(new Event(type));
    window.__jelajahNotificationCompat.onEvent((id,type)=>{
     const n=active.get(id);if(!n)return;if(type==='close'){active.delete(id);n._closed=true}dispatch(n,type)
    });
    const Compat=new Proxy(Native,{construct(_ctor,args){
     if(!args.length)throw new TypeError('Notification title required');
     const title=String(args[0]).slice(0,180),o=args[1]||{},id=crypto.randomUUID(),n=new EventTarget();
     Object.setPrototypeOf(n,Native.prototype);
     const props={title,body:String(o.body||'').slice(0,1200),tag:String(o.tag||'').slice(0,100),dir:String(o.dir||'auto'),lang:String(o.lang||''),icon:String(o.icon||''),badge:String(o.badge||''),image:String(o.image||''),data:o.data??null,timestamp:Number.isFinite(o.timestamp)?o.timestamp:Date.now(),silent:o.silent===true,renotify:o.renotify===true,requireInteraction:o.requireInteraction===true,vibrate:[],actions:[]};
     for(const [k,v] of Object.entries(props))Object.defineProperty(n,k,{value:v,enumerable:true});
     Object.defineProperty(n,'_closed',{value:false,writable:true});
     for(const type of ['show','click','close','error']){let listener=null;Object.defineProperty(n,'on'+type,{get:()=>listener,set:v=>{if(listener)n.removeEventListener(type,listener);listener=typeof v==='function'?v:null;if(listener)n.addEventListener(type,listener)}})}
     Object.defineProperty(n,'close',{value:()=>{if(n._closed)return;n._closed=true;active.delete(id);window.__jelajahNotificationCompat.close(id).catch(()=>{});dispatch(n,'close')}});
     if(Native.permission!=='granted'){queueMicrotask(()=>{if(!n._closed)dispatch(n,'error')});return n}
     active.set(id,n);if(active.size>20){const [oldId,old]=active.entries().next().value;active.delete(oldId);old.close()}
     window.__jelajahNotificationCompat.show(title,props.body,props.tag,props.silent,id).then(r=>{if(n._closed)return;if(r?.ok)dispatch(n,'show');else{active.delete(id);dispatch(n,'error')}}).catch(()=>{active.delete(id);if(!n._closed)dispatch(n,'error')});
     return n
    }});
    Object.defineProperty(window,'Notification',{value:Compat,writable:true,configurable:true});
   }
   const proto=window.ServiceWorkerRegistration?.prototype,original=proto&&Object.getOwnPropertyDescriptor(proto,'showNotification');
   if(!original?.configurable||typeof original.value!=='function')return;
   Object.defineProperty(proto,'showNotification',{...original,value:async function(title,options={}){
    if(!(this instanceof ServiceWorkerRegistration)||!this.active||Notification.permission!=='granted')return Reflect.apply(original.value,this,arguments);
    const result=await window.__jelajahNotificationCompat.show(String(title).slice(0,180),String(options?.body||'').slice(0,1200),String(options?.tag||'').slice(0,100),options?.silent===true);
    if(!result?.ok)throw new DOMException('Desktop notification unavailable or blocked','NotAllowedError');
   }});
  }});
 }catch{}
}
