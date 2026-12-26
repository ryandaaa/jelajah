'use strict';
const {app,BrowserWindow,WebContentsView,session,protocol,ipcMain,dialog,clipboard,Menu,nativeTheme,webContents,net,desktopCapturer,nativeImage,safeStorage,shell:osShell,Notification}=require('electron');
const linuxNotice=require('./linux-notification.cjs');const {PushService}=require('./web-push-service.cjs');const {PushStore,scopeOrigin}=require('./web-push-store.cjs');const {safeStorageAdapter}=require('./password-vault.cjs');let webPush=null;
const faviconTools=require('./favicon.cjs');const sessionTools=require('./session-store.cjs');const localFiles=require('./local-file-tools.cjs').createRegistry();const readerTools=require('./reader-tools.cjs');const filterTools=require('./filter-updates.cjs');let sessionBackup=null,filterCacheFile=null,filterUpdatedAt=null,filterUpdating=false;const memorySaver=require('./memory-saver.cjs');let memoryTimer=null,memoryBusy=false;const sleepingTabs=new Set();const mprisBridge=require('./mpris-bridge.cjs');let mpris=null;const sitePermissions=require('./site-permissions.cjs');const downloadManager=require('./download-manager.cjs');let downloads=null;const passwordService=require('./password-service.cjs');let passwordManager=null;const mediaControls=require('./media-controls.cjs');const themeBridge=require('./native-theme.cjs');const store=require('./store.cjs');const youtube=require('./youtube-guard.cjs');const spotify=require('./spotify-compat.cjs');const whatsapp=require('./whatsapp-compat.cjs');const path=require('node:path');const fs=require('node:fs');const {pathToFileURL}=require('node:url');const crypto=require('node:crypto');
app.setName('Jelajah');app.enableSandbox();protocol.registerSchemesAsPrivileged([{scheme:'jelajah-local',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}]);
const privateMode=process.argv.includes('--jelajah-private');
const frameTools=require('./window-frame.cjs'),clientFrame=frameTools.clientFrame(process.platform,process.env,process.argv);
let privateRoot=null;
if(privateMode){
 privateRoot=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'jelajah-private-'));
 // A separate process, no access to normal profile. Both content and shell
 // use in-memory partitions; temporary process metadata is never restored.
 app.setPath('userData',privateRoot);app.setPath('sessionData',privateRoot);
 try{app.setPath('crashDumps',privateRoot);app.setAppLogsPath(privateRoot)}catch{}
}
// Use the portable entry point for independent AppImage processes so each
// child retains its own runtime mount. Other installed formats are unchanged.
function packagedExecutable(){
 const portable=process.platform==='linux'&&process.env.APPIMAGE;
 return portable&&path.isAbsolute(portable)&&fs.existsSync(portable)?portable:process.execPath;
}
function cleanPrivateAfterExit(){
 if(!privateRoot)return;
 // Chromium can recreate preference metadata after Electron's quit event.
 // This bounded helper waits for this specific process to end, then removes
 // only its own random temporary profile. No persistent background service.
 try{
  const source=`const fs=require('node:fs'),path=require('node:path'),os=require('node:os');const dir=process.argv[1],pid=Number(process.argv[2]);if(path.dirname(dir)!==os.tmpdir()||!/^jelajah-private-[A-Za-z0-9]+$/.test(path.basename(dir))||!Number.isInteger(pid)||pid<1)process.exit(1);let tries=0;function tick(){try{process.kill(pid,0);if(++tries<150)setTimeout(tick,200);return}catch{};try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{if(++tries<150)setTimeout(tick,200)}}tick();`;
  const child=require('node:child_process').spawn(packagedExecutable(),['-e',source,privateRoot,String(process.pid)],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},stdio:'ignore',detached:true});child.unref();
 }catch{}
}
function privateWindow(){
 const args=[...(app.isPackaged?[]:[app.getAppPath()]),'--jelajah-private',...process.argv.filter(x=>x.startsWith('--jelajah-window-frame=')||x.startsWith('--ozone-platform='))];
 // Test-only child debugging: never forwarded for a regular launch.
 if(process.argv.includes('--jelajah-isolated-test')&&process.argv.some(x=>x.startsWith('--remote-debugging-port='))&&/^\d{4,5}$/.test(process.env.JELAJAH_TEST_PRIVATE_PORT||''))args.push('--jelajah-isolated-test','--remote-debugging-port='+process.env.JELAJAH_TEST_PRIVATE_PORT,'--disable-setuid-sandbox','--disable-gpu');
 return new Promise(resolve=>{try{const child=require('node:child_process').spawn(packagedExecutable(),args,{stdio:'ignore',detached:true});child.once('error',()=>resolve({ok:false,message:'Could not start the private window.'}));child.once('spawn',()=>{child.unref();resolve({ok:true,message:'Private window started.'})})}catch{resolve({ok:false,message:'Could not start the private window.'})}})
}

const chromePath=path.join(__dirname,'chrome.html'),trustedURL=pathToFileURL(chromePath).href,overlayPath=path.join(__dirname,'overlay.html'),overlayURL=pathToFileURL(overlayPath).href;
let overlayView,overlayReady,overlayTimer,overlayEpoch=0,overlayIdle,overlayModeActive=null,overlayShown=false,sidebarLeaving=false,suggestionFocusGuardUntil=0,suggestionMouseDown=false,toolbarRevealAt=0,storeBusy=false;
let cornerMasks=[],shuttingDown=false,sidebarDragActive=false,hoverPreviewView=null,hoverPreviewReady=null,hoverPreviewEpoch=0,downloadToastView=null,downloadToastReady=null,downloadToastTimer=null,downloadToastEpoch=0;
let win,ses,fileSession,views=new Map(),activeId=null,visibleTiles=null,previewRequested=false,bounds={x:258,y:9,width:1000,height:800},registry=[],prefs={blocker:true,aggressive:true,spotifyDesktop:true,whatsappDesktop:true,allowSites:[]},engine=null,blockedCount=0,youtubeBlockedCount=0,perms=new Set(),persistFile,extRoot;
const limit=(n,min,max)=>Math.min(max,Math.max(min,Math.round(Number(n)||0)));
function readJSON(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return fallback}}
function atomic(file,data){const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(data,null,2),{mode:0o600});fs.renameSync(tmp,file)}
const persist=()=>{if(!privateMode)atomic(persistFile,{registry,prefs})};
function liveContents(owner){try{const wc=owner?.webContents;return wc&&!wc.isDestroyed()?wc:null}catch{return null}}
function tabContents(id,t){return !shuttingDown&&t&&views.get(id)===t?liveContents(t.view):null}
function notify(type,data={}){if(shuttingDown)return;const wc=liveContents(win);if(wc)try{wc.send('jelajah:event',{type,...data})}catch{}}

// Window-local shortcut routing for every focusable Chrome or website view.
// No global shortcuts: the desktop and other applications keep their keys.
function windowShortcut(key){if(!liveContents(win))return;if((key==='l'||key==='k')&&chromeWindowFocused())win.webContents.focus();notify('shortcut',{key})}
function routeWindowShortcut(event,input){
 const key=String(input.key||'').toLowerCase(),modifier=input.control||input.meta;
 if(key==='control'||key==='meta'){if(input.type==='keyUp'){notify('shortcut',{key:'mru-end'});return true}if(input.type==='keyDown'&&!input.isAutoRepeat)notify('shortcut',{key:'mru-end'});return false}
 if(input.type!=='keyDown')return false;
 if(key==='escape'&&overlayModeActive==='mru'){event.preventDefault();notify('shortcut',{key:'mru-cancel'});return true}
 if(!modifier||input.alt)return false;
 if(key==='tab'){event.preventDefault();windowShortcut(input.shift?'mru-prev':'mru-next');return true}
 if(key==='r'){event.preventDefault();if(!input.isAutoRepeat)windowShortcut(input.shift?'hard-reload':'r');return true}
 if(!input.shift&&['l','k','w'].includes(key)){event.preventDefault();if(!input.isAutoRepeat)windowShortcut(key);return true}
 return false
}
function installWindowShortcuts(){
 // Native menu accelerators cover the small interval with no focused renderer,
 // for example after hiding an overlay or switching a WebContentsView.
 const menu=Menu.buildFromTemplate([{label:'Browser',submenu:[
  {label:'Focus address',accelerator:'CommandOrControl+L',click:()=>windowShortcut('l')},
  {label:'Command palette',accelerator:'CommandOrControl+K',click:()=>windowShortcut('k')},
  {label:'Close tab',accelerator:'CommandOrControl+W',click:()=>windowShortcut('w')},
  {label:'Reload',accelerator:'CommandOrControl+R',click:()=>windowShortcut('r')},
  {label:'Hard reload',accelerator:'CommandOrControl+Shift+R',click:()=>windowShortcut('hard-reload')}
 ]}]);
 Menu.setApplicationMenu(menu);if(process.platform!=='darwin'){win.setAutoHideMenuBar(false);win.setMenuBarVisibility(false)}
 win.webContents.on('before-input-event',routeWindowShortcut)
}
function hideGuestView(t){if(!t.view.getVisible())return;const focused=webContents.getFocusedWebContents()===liveContents(t.view);t.view.setVisible(false);if(focused&&chromeWindowFocused())win.webContents.focus()}
function validId(id){return typeof id==='string'&&/^[a-z0-9_-]{1,80}$/i.test(id)}
function validURL(value,extension=false){try{let u=new URL(value);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)return u.href;if(extension&&u.protocol==='chrome-extension:'&&registry.some(e=>e.enabled&&e.id===u.hostname))return u.href}catch{}return null}
function trusted(e){const wc=liveContents(win);return !!wc&&e.sender===wc&&e.senderFrame===wc.mainFrame&&e.senderFrame?.url===trustedURL}
function handle(name,fn){ipcMain.handle('jelajah:'+name,async(e,...args)=>{if(!trusted(e))throw new Error('Untrusted caller');return await fn(...args)})}
function fitRect(rect){const [w,h]=win.getContentSize(),x=limit(rect.x,0,w),y=limit(rect.y,frameTools.inset(clientFrame,win.isFullScreen(),h),h);const right=limit(Number(rect.x)+Number(rect.width),x,w),bottom=limit(Number(rect.y)+Number(rect.height),y,h);return {x,y,width:right-x,height:bottom-y}}
const CORNER_RADIUS=12;
const cornerPath=path.join(__dirname,'corner.html'),cornerURL=pathToFileURL(cornerPath).href,splitPreviewPath=path.join(__dirname,'split-preview.html'),splitPreviewURL=pathToFileURL(splitPreviewPath).href;
function raiseChromeLayers(){
 if(shuttingDown||!win||win.isDestroyed())return;
 for(const c of cornerMasks)win.contentView.addChildView(c.view);
 if(hoverPreviewView)win.contentView.addChildView(hoverPreviewView);
 if(downloadToastView)win.contentView.addChildView(downloadToastView);
 if(overlayView)win.contentView.addChildView(overlayView);
}
function createCorner(side){
 const v=new WebContentsView({webPreferences:{...(privateMode?{partition:'jelajah-private-chrome'}:{}),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false,backgroundThrottling:false}});
 v.setVisible(false);v.setBackgroundColor('#00000000');
 const wc=v.webContents,c={view:v,ready:false,key:null,side};wc.on('before-input-event',routeWindowShortcut);
 cornerMasks.push(c);win.contentView.addChildView(v);wc.setWindowOpenHandler(()=>({action:'deny'}));
 wc.on('will-navigate',(e,u)=>{if(!u.startsWith(cornerURL+'?'))e.preventDefault()});
 wc.loadFile(cornerPath,{query:{side:String(side)}}).then(()=>{c.ready=true;updateCornerMasks()}).catch(()=>{});
}
function updateCornerMasks(){
 if(shuttingDown||!win||win.isDestroyed())return;
 const r=fitRect(bounds),radius=Math.round(CORNER_RADIUS*(bounds.uiScale||1)),visible=!bounds.zen&&!!activeId&&r.width>=radius&&r.height>=2*radius;
 if(!visible){for(const c of cornerMasks)c.view.setVisible(false);return}
 if(!cornerMasks.length){createCorner(0);createCorner(1);raiseChromeLayers()}
 const [w,h]=win.getContentSize();
 for(const c of cornerMasks){
  const v=c.view;if(!c.ready||!liveContents(v))continue;
  if(c.side===0&&bounds.roundTop===false){v.setVisible(false);continue}
  const patch={x:r.x,y:c.side?r.y+r.height-radius:r.y,width:radius,height:radius};
  const spec={...patch,w,h,theme:bounds.theme||'dark',wash:bounds.wash||'plain'};
  const key=JSON.stringify(spec);
  v.setBounds(patch);
  if(key!==c.key){c.key=key;v.webContents.executeJavaScript('paintCorner('+key+')').then(()=>{if(!shuttingDown&&liveContents(v)&&c.key===key&&activeId&&(c.side!==0||bounds.roundTop!==false))v.setVisible(true)}).catch(()=>{})}
  else v.setVisible(true);
 }
}
const downloadToastPath=path.join(__dirname,'download-toast.html'),downloadToastURL=pathToFileURL(downloadToastPath).href;
function toastBounds(){const z=bounds.uiScale||1,[w,h]=win.getContentSize(),width=Math.min(Math.round(330*z),w-24),height=Math.round(64*z),margin=Math.round(14*z);return {x:w-width-margin,y:h-height-margin,width,height}}
function destroyDownloadToast(){
 clearTimeout(downloadToastTimer);downloadToastTimer=null;downloadToastEpoch++;
 const v=downloadToastView;downloadToastView=null;downloadToastReady=null;
 if(!v)return;try{v.setVisible(false);if(win&&!win.isDestroyed())win.contentView.removeChildView(v);liveContents(v)?.close()}catch{}
}
async function showDownloadToast(row){
 if(shuttingDown||!liveContents(win))return;const epoch=++downloadToastEpoch;clearTimeout(downloadToastTimer);
 if(!downloadToastView){
  const v=new WebContentsView({webPreferences:{...(privateMode?{partition:'jelajah-private-chrome'}:{}),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,webviewTag:false,backgroundThrottling:false}});
  downloadToastView=v;v.setVisible(false);v.setBackgroundColor('#00000000');try{v.setBorderRadius(10);v.setIgnoreMouseEvents?.(true)}catch{}
  const wc=liveContents(v);wc.setWindowOpenHandler(()=>({action:'deny'}));wc.on('will-navigate',(e,u)=>{if(u!==downloadToastURL)e.preventDefault()});
  wc.on('before-input-event',routeWindowShortcut);wc.on('before-mouse-event',(event,m)=>{if(m.type==='mouseDown'&&m.button==='left'){event.preventDefault();setImmediate(()=>{destroyDownloadToast();notify('shortcut',{key:'j'})})}});
  win.contentView.addChildView(v);raiseChromeLayers();downloadToastReady=wc.loadFile(downloadToastPath)
 }
 const v=downloadToastView;try{await downloadToastReady;if(epoch!==downloadToastEpoch||!liveContents(v))return;
 const r=toastBounds(),payload={name:row.name,theme:bounds.theme||'dark',scale:bounds.uiScale||1};
 v.setBounds(r);await liveContents(v).executeJavaScript('paintDownloadToast('+JSON.stringify(payload)+')');
 if(epoch!==downloadToastEpoch||!liveContents(v))return;
 const prior=webContents.getFocusedWebContents();v.setVisible(true);if(prior&&!prior.isDestroyed()&&chromeWindowFocused()&&webContents.getFocusedWebContents()===liveContents(v))prior.focus();
 downloadToastTimer=setTimeout(destroyDownloadToast,4000)
 }catch{if(epoch===downloadToastEpoch)destroyDownloadToast()}
}
function updateBounds(){
 if(shuttingDown||!win||win.isDestroyed())return;
 if(visibleTiles&&!bounds.tiles)return;
 for(const [id,t] of views){
  let rect=visibleTiles?(visibleTiles.includes(id)?bounds.tiles.find(x=>x.id===id)?.rect:null):id===activeId?bounds:null;
  if(t.failed)rect=null;if(!rect){if(t.view.getVisible()){t.lastActive=Date.now();hideGuestView(t)}continue}
  const r=fitRect(rect),shown=r.width>0&&r.height>0&&!t.awaitingDocument;
  if(r.width>0&&r.height>0){t.lastActive=Date.now();const before=t.view.getBounds();if(before.x!==r.x||before.y!==r.y||before.width!==r.width||before.height!==r.height)t.view.setBounds(r)}
  if(t.view.getVisible()!==shown){if(shown)t.view.setVisible(true);else hideGuestView(t)}
 }
 updateCornerMasks();if(downloadToastView?.getVisible())downloadToastView.setBounds(toastBounds());
}
function activatePane(id){if(visibleTiles&&visibleTiles.includes(id)&&activeId!==id){activeId=id;notify('pane-focus',{id})}}
function destroyHoverPreview(){
 hoverPreviewEpoch++;const v=hoverPreviewView;hoverPreviewView=null;hoverPreviewReady=null;if(!v)return;
 try{v.setVisible(false);if(win&&!win.isDestroyed())win.contentView.removeChildView(v);liveContents(v)?.close()}catch{}
}
function ensureHoverPreview(){
 if(hoverPreviewView)return hoverPreviewReady;
 const v=new WebContentsView({webPreferences:{...(privateMode?{partition:'jelajah-private-chrome'}:{}),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false,backgroundThrottling:false}});
 hoverPreviewView=v;v.setVisible(false);v.setBackgroundColor('#00000000');try{v.setBorderRadius(10)}catch{}
 // Insert beneath the hover sidebar; never re-add/move its pointer-capturing view.
 const children=win.contentView.children,idx=children.indexOf(overlayView);win.contentView.addChildView(v,idx<0?children.length:idx);
 const wc=liveContents(v);wc.on('before-input-event',routeWindowShortcut);wc.on('before-mouse-event',(_e,mouse)=>{if(sidebarDragActive)relaySidebarDragMouse(mouse,v.getBounds())});wc.setWindowOpenHandler(()=>({action:'deny'}));wc.on('will-navigate',(e,u)=>{if(u!==splitPreviewURL)e.preventDefault()});
 hoverPreviewReady=wc.loadFile(splitPreviewPath);return hoverPreviewReady
}
async function showHoverPreview(rect,edge,theme,wash){
 const epoch=++hoverPreviewEpoch;
 try{await ensureHoverPreview();if(epoch!==hoverPreviewEpoch||!sidebarDragActive||shuttingDown||!hoverPreviewView)return false;
 const v=hoverPreviewView,wc=liveContents(v);if(!wc)return false;v.setBounds(rect);
 const spec={edge,theme:theme==='dark'?'dark':'light',wash:['plain','lavender','mist','forest','sunset','ocean','apricot'].includes(wash)?wash:'plain',scale:bounds.uiScale||1,width:rect.width,height:rect.height};
 await wc.executeJavaScript('paintSplitPreview('+JSON.stringify(spec)+')');if(epoch!==hoverPreviewEpoch||!sidebarDragActive||hoverPreviewView!==v||shuttingDown)return false;
 v.setVisible(true);return true}catch{return false}
}
function previewSplit(rect){
 if(shuttingDown||!win||win.isDestroyed())return false;
 if(!rect){destroyHoverPreview();if(overlayModeActive==='drop-preview')hideOverlay(false);previewRequested=false;return true}
 const page=fitRect(bounds),r=fitRect(rect),x=Math.max(page.x,r.x),y=Math.max(page.y,r.y),right=Math.min(page.x+page.width,r.x+r.width),bottom=Math.min(page.y+page.height,r.y+r.height);
 if(right<=x||bottom<=y){destroyHoverPreview();return false}
 const edge=['left','right','top','bottom'].includes(rect.edge)?rect.edge:'right',box={x:x+2,y:y+2,width:Math.max(1,right-x-4),height:Math.max(1,bottom-y-4)};previewRequested=true;
 if(sidebarDragActive&&overlayModeActive==='sidebar')return showHoverPreview(box,edge,rect.theme,rect.wash);
 return showOverlay({mode:'drop-preview',html:'<div class="tile-drop-preview"><span>Split '+edge+'</span></div>',...box,theme:rect.theme,wash:rect.wash,uiScale:bounds.uiScale||1})
}
function relaySidebarDragMouse(mouse,origin){
 if(!sidebarDragActive||!['mouseMove','mouseEnter','mouseUp'].includes(mouse.type)||!Number.isFinite(mouse.x)||!Number.isFinite(mouse.y))return false;
 const end=mouse.type==='mouseUp';if(end&&mouse.button&&mouse.button!=='left')return false;
 if(end){sidebarDragActive=false;destroyHoverPreview()}
 notify('overlay-event',{kind:end?'hover-drag-end':'hover-drag-move',data:{},rect:{x:origin.x+mouse.x,y:origin.y+mouse.y}});return true
}
function stateEvent(id,reason='meta'){const t=views.get(id),wc=tabContents(id,t);if(!wc)return;notify('navigation',{id,url:wc.getURL(),title:wc.getTitle(),reason,canBack:wc.navigationHistory.canGoBack(),canForward:wc.navigationHistory.canGoForward(),loading:wc.isLoading(),favicon:t.favicon||null,zoom:wc.getZoomFactor()})}
function youtubePolicy(){return {enabled:!!prefs.blocker&&!!prefs.aggressive,excluded:(prefs.allowSites||[]).filter(host=>youtube.isYouTube('https://'+host+'/'))}}
function youtubeSender(e){if(shuttingDown)return null;for(const [id,tab] of views){const wc=tabContents(id,tab);if(wc&&e.sender===wc&&e.senderFrame===wc.mainFrame)return tab}return null}
function registerYoutubePreloadIPC(){
 ipcMain.on('jelajah:youtube-policy',e=>{e.returnValue=youtubeSender(e)?youtubePolicy():{enabled:false,excluded:[]}});
 ipcMain.on('jelajah:youtube-status',(e,success)=>{const tab=youtubeSender(e);if(tab&&typeof success==='boolean')tab.youtubeGuardError=!success});
}
async function refreshYouTubeGuards(){
 const policy=youtubePolicy();
 await Promise.all([...views.values()].map(async t=>{
  const wc=liveContents(t.view);if(shuttingDown||!wc||!youtube.isYouTube(wc.getURL()))return;
  let timer;
  try{await Promise.race([wc.executeJavaScript(youtube.source(policy.enabled,policy.excluded),false),new Promise((_,r)=>{timer=setTimeout(()=>r(Error('Script timeout')),2500)})]);t.youtubeGuardError=false}catch{t.youtubeGuardError=policy.enabled}
  finally{clearTimeout(timer)}
 }))
}
function tabForContents(wc){if(shuttingDown||!wc||wc.isDestroyed())return null;for(const t of views.values())if(liveContents(t.view)===wc)return t;return null}
function setPageUserAgent(tab,url){
 const wc=liveContents(tab.view);
 if(shuttingDown||!wc)return;
 const ua=whatsapp.userAgentFor(url,prefs.whatsappDesktop,spotify.userAgentFor(url,prefs.spotifyDesktop,tab.defaultUA,process.versions.chrome),process.versions.chrome);
 if(wc.getUserAgent()!==ua)wc.setUserAgent(ua);
}
function configureCompatibilityHeaders(){
 ses.webRequest.onBeforeSendHeaders({urls:['http://*/*','https://*/*']},(d,cb)=>{
  if(d.resourceType!=='mainFrame'||!d.webContentsId)return cb({requestHeaders:d.requestHeaders});
  let tab=null;try{tab=tabForContents(webContents.fromId(d.webContentsId))}catch{}
  if(!tab)return cb({requestHeaders:d.requestHeaders});
  const headers=d.requestHeaders,key=Object.keys(headers).find(k=>k.toLowerCase()==='user-agent')||'User-Agent';
  // Align a main-frame redirect/request with its destination's actual UA.
  // Do not modify arbitrary third-party subresources.
  if((prefs.spotifyDesktop&&spotify.isSpotifyPage(d.url))||(prefs.whatsappDesktop&&whatsapp.isWhatsAppPage(d.url)))headers[key]=spotify.desktopUA(process.versions.chrome);
  else if(headers[key]===spotify.desktopUA(process.versions.chrome))headers[key]=tab.defaultUA;
  return cb({requestHeaders:headers});
 });
}
function spotifyPermission(wc,permission,origin,details){
 return spotify.allowsProtectedMedia({enabled:prefs.spotifyDesktop,managed:!!tabForContents(wc),permission,requestingOrigin:origin,topURL:wc?.getURL()||'',isMainFrame:details?.isMainFrame});
}
async function spotifyStatus(){
 if(shuttingDown)return {status:'no-tab'};const tab=[...views.values()].reverse().find(t=>{const wc=liveContents(t.view);return wc&&spotify.isSpotifyPage(wc.getURL())});
 if(!tab)return {status:'no-tab'};
 const wc=liveContents(tab.view);if(!wc)return {status:'no-tab'};let timer;
 try{
  const result=await Promise.race([wc.executeJavaScript(spotify.probeSource,false),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Capability check timed out')),4000)})]);
  if(!spotify.isSpotifyPage(wc.getURL()))return {status:'no-tab'};
  return {status:['supported','unsupported','unavailable','denied'].includes(result?.status)?result.status:'error'};
 }catch{return {status:'error'}}finally{clearTimeout(timer)}
}
let mediaTimer=null,mediaBusy=false,mediaLast='',mediaSerial=0;
function publishMedia(){if(shuttingDown)return;const sessions=[...views.entries()].filter(([id,t])=>t.mediaInfo&&tabContents(id,t)).map(([id,t])=>({id,...t.mediaInfo,stamp:t.mediaStamp||0}));sessions.sort((a,b)=>Number(b.playing)-Number(a.playing)||b.stamp-a.stamp);const key=JSON.stringify(sessions);if(key!==mediaLast){mediaLast=key;notify('media-sessions',{sessions});mpris?.update(sessions[0]||null)}}
function scheduleMedia(){if(shuttingDown||mediaTimer||!views.size||![...views.entries()].some(([id,t])=>t.mediaSeen&&tabContents(id,t)))return;mediaTimer=setTimeout(()=>{mediaTimer=null;pollMedia().catch(()=>{})},1600);mediaTimer.unref()}
async function probeMedia(id,action='probe'){
 const t=views.get(id),wc=tabContents(id,t);if(!wc||!t.mediaSeen)return false;
 let timeout;try{const url=wc.getURL();if(!validURL(url))return false;const v=await Promise.race([wc.executeJavaScript(mediaControls.source(action,t.mediaInfo?.artKey||''),action!=='probe'),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Media timeout')),1200)})]);if(tabContents(id,t)!==wc||wc.getURL()!==url)return false;
 if(!v){t.mediaInfo=null;t.mediaSeen=false}else{const artKey=String(v.artKey||'').slice(0,4096),validArt=typeof v.art==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v.art)&&v.art.length<35001?v.art:'',art=validArt||(artKey&&artKey===t.mediaInfo?.artKey?t.mediaInfo.art:'');t.mediaInfo={title:String(v.title||'Media').slice(0,160),artist:String(v.artist||'').slice(0,100),playing:!!v.playing,previous:!!v.previous,next:!!v.next,art,artKey,position:Number.isFinite(v.position)?Math.max(0,Math.min(86400,v.position)):0,duration:Number.isFinite(v.duration)?Math.max(0,Math.min(86400,v.duration)):0,seekable:!!v.seekable};}
 return action?.kind==='seek'?!!v?.seeked:!!v
 }catch{return false}finally{clearTimeout(timeout);publishMedia();scheduleMedia()}
}
async function pollMedia(){if(shuttingDown)return;if(mediaBusy)return scheduleMedia();mediaBusy=true;try{await Promise.all([...views.entries()].filter(([id,t])=>t.mediaSeen&&tabContents(id,t)).map(([id])=>probeMedia(id)))}finally{mediaBusy=false;publishMedia();scheduleMedia()}}
function mediaStarted(id,t){if(!tabContents(id,t))return;t.mediaSeen=true;t.mediaStamp=++mediaSerial;probeMedia(id).catch(()=>{});scheduleMedia()}
function resetMedia(t){t.mediaSeen=false;t.mediaInfo=null;publishMedia()}
let nativeThemeFile,nativeStartupTheme='light',nativeFrameHint=false;
async function syncNativeTheme(value){if(!['dark','light'].includes(value))return null;nativeTheme.themeSource=value;if(!privateMode)atomic(nativeThemeFile,{theme:value});if(clientFrame){try{win.setTitleBarOverlay(frameTools.overlayStyle(value));nativeStartupTheme=value;nativeFrameHint=true}catch{nativeFrameHint=false}}else nativeFrameHint=await themeBridge.x11Variant(win,value);return {theme:value,startup:nativeStartupTheme,hint:nativeFrameHint}}
function publishAudio(id,t){
 const wc=tabContents(id,t);if(!wc)return;
 let value;try{value={id,audible:!!(wc.isCurrentlyAudible()||t.mediaActive),muted:wc.isAudioMuted()}}catch{return}
 const key=JSON.stringify(value);if(t.lastAudio!==key){t.lastAudio=key;notify('tab-audio',value)}
}
function muteTab(id,value){if(shuttingDown||!validId(id)||typeof value!=='boolean')return false;const t=views.get(id);if(!t)return true;const wc=tabContents(id,t);if(!wc)return false;try{wc.setAudioMuted(value)}catch{return false}publishAudio(id,t);return true}
function stopFinding(id){const t=views.get(id),wc=tabContents(id,t);if(!wc)return false;t.findRequest=null;try{wc.stopFindInPage('clearSelection');return true}catch{return false}}
function findInTab(id,text,token,forward=true,repeat=false){
 const t=views.get(id),wc=tabContents(id,t);if(!wc||activeId!==id||typeof text!=='string'||text.length>500||!Number.isSafeInteger(token))return false;
 if(!text){stopFinding(id);return true}
 try{const rid=wc.findInPage(text,{forward:forward!==false,findNext:repeat===true,matchCase:false});t.findRequest={rid,token};return true}catch{return false}
}
// Website zoom belongs to a tab, not Chromium's shared per-origin state.
function validatedZoom(value,fallback=1){return typeof value==='number'&&Number.isFinite(value)&&value>=.5&&value<=2.5?value:fallback}
function applyTabZoom(id,tab,factor=tab.zoom){const wc=tabContents(id,tab);if(!wc)return false;tab.zoom=validatedZoom(factor,tab.zoom);if(Math.abs(wc.getZoomFactor()-tab.zoom)>.0001)wc.setZoomFactor(tab.zoom);return true}
function createView(id,localView=false,zoom=1){zoom=validatedZoom(zoom);const view=new WebContentsView({webPreferences:{session:localView?fileSession:ses,zoomMode:'isolated',zoomFactor:zoom,preload:path.join(__dirname,'youtube-guard.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false,allowRunningInsecureContent:false}});
 const wc=view.webContents;let tab={view,localView,zoom,awaitingDocument:true,pending:false,requested:null,favicon:null,faviconGeneration:0,faviconDocument:0,defaultUA:wc.getUserAgent(),lastActive:Date.now(),pinned:false,dirty:false,suspending:false};views.set(id,tab);win.contentView.addChildView(view);raiseChromeLayers();view.setVisible(false);try{view.setBorderRadius(0)}catch{}
 // Only trusted Jelajah chrome may define native window drag regions. A guest
 // site can incidentally ship Electron desktop CSS (e.g. ChatGPT's header).
 // User-origin CSS wins over author !important without affecting web drag/drop.
 wc.on('dom-ready',()=>{if(!tabContents(id,tab))return;applyTabZoom(id,tab);const url=wc.getURL();wc.insertCSS('* { app-region: none !important; -webkit-app-region: none !important; }',{cssOrigin:'user'}).catch(()=>{}).finally(()=>{if(tabContents(id,tab)&&wc.getURL()===url&&url&&url!=='about:blank'&&!tab.pending){tab.awaitingDocument=false;updateBounds()}})});
 wc.on('will-navigate',(event,url)=>{const dest=event.url||url;if(tab.localView){const allowed=localFiles.get(tab.localToken)?.url;if(dest===allowed||dest==='about:blank')return;event.preventDefault();const external=validURL(dest);if(external)notify('new-tab',{url:external});return}if(!validURL(dest,true)&&dest!=='about:blank')event.preventDefault()});
 wc.setWindowOpenHandler(details=>{let url=validURL(details.url,true);if(url)notify('new-tab',{url});return {action:'deny'}});
 wc.on('page-favicon-updated',(_e,urls)=>{refreshFavicon(id,tab,wc,urls).catch(()=>{})});
 wc.on('dom-ready',()=>{discoverFavicon(id,tab,wc).catch(()=>{})});
 wc.on('did-navigate',(_e,url)=>{if(!tabContents(id,tab))return;applyTabZoom(id,tab);resetMedia(tab);tab.mediaActive=false;tab.dirty=false;publishAudio(id,tab);stopFinding(id);if(overlayModeActive==='find'&&activeId===id)notify('find-dismiss');if(validURL(url,true))setPageUserAgent(tab,url);tab.favicon=null;tab.faviconGeneration++;tab.faviconDocument++;tab.faviconAbort?.abort();tab.faviconCandidates=[];const reason=tab.pending?'requested':'link';tab.pending=false;tab.requested=null;stateEvent(id,reason)});
 wc.on('did-navigate-in-page',(_e,url,isMainFrame)=>{if(isMainFrame&&tabContents(id,tab)){applyTabZoom(id,tab);let reason=tab.pending?'requested':'link';tab.pending=false;tab.requested=null;tab.awaitingDocument=false;updateBounds();stateEvent(id,reason)}});
 wc.on('media-started-playing',()=>{if(!tabContents(id,tab))return;tab.mediaActive=true;publishAudio(id,tab);mediaStarted(id,tab)});wc.on('media-paused',()=>{if(!tabContents(id,tab))return;tab.mediaActive=false;publishAudio(id,tab);probeMedia(id).catch(()=>{})});wc.on('audio-state-changed',()=>publishAudio(id,tab));wc.on('found-in-page',(_e,result)=>{if(tab.findRequest&&tab.findRequest.rid===result.requestId)notify('find-result',{id,token:tab.findRequest.token,matches:Number(result.matches)||0,ordinal:Number(result.activeMatchOrdinal)||0,final:!!result.finalUpdate})});wc.on('page-title-updated',()=>stateEvent(id));wc.on('did-start-loading',()=>{notify('loading',{id,loading:true});stateEvent(id)});wc.on('did-stop-loading',()=>{if(tabContents(id,tab)&&!tab.pending&&!tab.failed&&wc.getURL()&&wc.getURL()!=='about:blank'){applyTabZoom(id,tab);tab.awaitingDocument=false;updateBounds()}notify('loading',{id,loading:false});stateEvent(id)});
 wc.on('did-fail-load',(_e,code,desc,url,isMainFrame)=>{if(isMainFrame&&code!==-3){tab.failed=true;notify('loading',{id,loading:false});tab.pending=false;tab.requested=null;updateBounds();notify('failed',{id,url,description:desc})}});
 wc.on('render-process-gone',(_e,details)=>{const live=tabContents(id,tab);if(live){tab.failed=true;tab.pending=false;tab.requested=null;updateBounds();notify('failed',{id,url:live.getURL(),description:'Renderer stopped: '+details.reason})}});
 wc.on('focus',()=>{dismissSuggestions();activatePane(id)});wc.on('before-mouse-event',(_event,mouse)=>{if(sidebarDragActive&&relaySidebarDragMouse(mouse,view.getBounds()))return;if(['mouseMove','mouseEnter','mouseDown'].includes(mouse.type)){dismissSidebarFromExternalPointer();handleExternalToolbarPointer(view,mouse)}if(mouse.type==='mouseDown'){if(overlayModeActive==='mru')notify('shortcut',{key:'mru-cancel'});dismissContextMenuFromExternalPointer();if(overlayModeActive==='command')notify('overlay-event',{kind:'command-dismiss',data:{}});dismissSuggestions();activatePane(id);notify('address-blur',{at:Date.now()})}});
 wc.on('before-input-event',(event,input)=>{if(routeWindowShortcut(event,input))return;if(input.type==='keyDown'&&input.key.toUpperCase()==='F11'){event.preventDefault();if(input.shift&&(input.control||input.meta))notify('shortcut',{key:'zen'});else if(!input.control&&!input.meta&&!input.alt&&!input.shift)toggleFullscreen();return}if(input.type==='keyDown')activatePane(id);if(input.type==='keyDown'&&input.alt&&!input.control&&!input.meta&&['ArrowLeft','ArrowRight','Left','Right'].includes(input.key)){event.preventDefault();notify('shortcut',{key:input.key.endsWith('Left')?'back':'forward'});return}if(input.type==='keyDown'&&input.key==='Escape'){if(overlayModeActive==='menu'){event.preventDefault();dismissContextMenuFromExternalPointer();return}if(overlayModeActive==='find'){event.preventDefault();notify('find-dismiss');return}dismissSuggestions();}if(input.type==='keyDown'&&(input.control||input.meta)){let k=input.key.toLowerCase();if(input.shift&&k==='l'){event.preventDefault();passwordManager?.fillActive();return}if(input.shift&&k==='n'){event.preventDefault();privateWindow().catch(()=>{});return}if(input.shift&&k==='i'){event.preventDefault();toggleDevTools(id);return}if(input.shift&&k==='t'){event.preventDefault();notify('shortcut',{key:'restore-closed'});return}if(input.shift&&k==='m'&&(visibleTiles||bounds.focusTile)){event.preventDefault();notify('shortcut',{key:'focus-tile'});return}if(input.shift&&k==='f6'&&visibleTiles){event.preventDefault();notify('shortcut',{key:'focus-other-pane'});return}if(['f','j','k','l','p','t','w','r','+','=','-','0'].includes(k)){event.preventDefault();if((k==='l'||k==='k'||k==='f')&&win&&!win.isDestroyed()&&win.isFocused())win.webContents.focus();notify('shortcut',{key:k})}}});
 wc.on('context-menu',(_e,params)=>{let menu=[];let link=validURL(params.linkURL,true);if(link)menu.push({label:'Open link in new tab',click:()=>notify('new-tab',{url:link})},{label:'Open link in split pane',enabled:!visibleTiles||visibleTiles.length<6,click:()=>notify('split-link',{id,url:link})},{label:'Copy link',click:()=>clipboard.writeText(link)});
 if(params.selectionText)menu.push({label:'Copy text',click:()=>clipboard.writeText(params.selectionText)});if(params.isEditable)menu.push({role:'cut'},{role:'copy'},{role:'paste'});menu.push({label:'Back',enabled:wc.navigationHistory.canGoBack(),click:()=>notify('shortcut',{key:'back'})},{label:'Reload',click:()=>wc.reload()},{type:'separator'},{label:'Reader mode',click:()=>{activatePane(id);notify('browser-action',{action:'reader'})}},{label:'Print…',click:()=>{activatePane(id);notify('browser-action',{action:'print'})}},{label:'Inspect element',click:()=>{try{wc.inspectElement(params.x,params.y)}catch{notify('toast',{text:'Developer tools unavailable.'})}}});Menu.buildFromTemplate(menu).popup({window:win});
 });
 return tab}
function navigateContent(id,tab,safe,direction=0){
 const wc=tabContents(id,tab);if(!wc)return;setPageUserAgent(tab,safe);
 if(tab.failed||wc.getURL()!==safe&&tab.requested!==safe){
  tab.failed=false;tab.pending=true;tab.awaitingDocument=true;updateBounds();tab.requested=safe;notify('loading',{id,loading:true});
  const nh=wc.navigationHistory,idx=nh.getActiveIndex(),entries=nh.getAllEntries(),offset=Number.isSafeInteger(direction)?direction:0,n=idx+offset;
  if(offset&&n>=0&&n<entries.length&&entries[n]?.url===safe)nh.goToIndex(n);
  else wc.loadURL(safe).catch(e=>{if(tabContents(id,tab)===wc&&tab.requested===safe){tab.pending=false;tab.requested=null;const detail=String(e.message||e).slice(0,200);if(!detail.includes('ERR_ABORTED')){tab.failed=true;updateBounds();notify('loading',{id,loading:false});notify('failed',{id,url:safe,description:detail})}else{tab.awaitingDocument=false;updateBounds();notify('loading',{id,loading:false});stateEvent(id)}}});
 }else {notify('loading',{id,loading:wc.isLoading()});stateEvent(id)}
}
async function showTab(id,url,direction=0,muted=false,pinned=false,zoom=1){
 if(shuttingDown)return false;
 if(id===null){activeId=null;visibleTiles=null;previewSplit(null);updateBounds();return true}
 if(!validId(id))throw Error('Invalid tab');const safe=validURL(url,true);if(!safe)throw Error('Invalid URL');
 let tab=views.get(id);if(tab?.localView){closeTab(id);tab=null}if(tab&&!tabContents(id,tab)){views.delete(id);tab=null}if(tab)applyTabZoom(id,tab,validatedZoom(zoom,tab.zoom));else tab=createView(id,false,zoom);tab.pinned=pinned===true;if(sleepingTabs.delete(id))notify('tab-resumed',{id});activeId=id;visibleTiles=null;previewSplit(null);updateBounds();muteTab(id,muted===true);navigateContent(id,tab,safe,direction);return true
}
function toggleFullscreen(){if(!win||win.isDestroyed())return {ok:false};const next=!win.isFullScreen();win.setFullScreen(next);return {ok:true,fullscreen:next}}
function toggleDevTools(id){const wc=tabContents(id,views.get(id));if(!wc)return false;try{if(wc.isDevToolsOpened())wc.closeDevTools();else wc.openDevTools({mode:'detach',activate:true});return true}catch{return false}}
async function showLocal(id,token,zoom=1){
 const f=localFiles.get(token);if(!validId(id)||!f)return false;let t=views.get(id);
 if(t&&(!t.localView||!tabContents(id,t))){closeTab(id);t=null}
 if(t)applyTabZoom(id,t,validatedZoom(zoom,t.zoom));else t=createView(id,true,zoom);t.localToken=token;const wc=tabContents(id,t);if(!wc)return false;
 activeId=id;visibleTiles=null;previewSplit(null);const reload=t.failed||wc.getURL()!==f.url;t.failed=false;if(reload)t.awaitingDocument=true;updateBounds();
 if(reload){t.pending=true;wc.loadURL(f.url).catch(()=>{if(tabContents(id,t)){t.failed=true;t.pending=false;updateBounds();notify('failed',{id,url:f.url,description:'Local file unavailable'})}})}
 return true
}
async function showTiles(spec){
 if(shuttingDown)return false;
 if(!spec||!Array.isArray(spec.tiles)||spec.tiles.length<2||spec.tiles.length>6)throw Error('Invalid tile layout');
 const ids=spec.tiles.map(x=>x.id);if(ids.some(id=>!validId(id))||new Set(ids).size!==ids.length||!ids.includes(spec.active))throw Error('Invalid tile IDs');
 for(const item of spec.tiles)if(!validURL(item.url))throw Error('Tiling requires website tabs');
 const entries=spec.tiles.map(x=>{if(views.get(x.id)?.localView)closeTab(x.id);return {data:x,tab:tabContents(x.id,views.get(x.id))?views.get(x.id):createView(x.id,false,validatedZoom(x.zoom)),safe:validURL(x.url)}});
 for(const {data,tab} of entries)if(data.failed!==true)applyTabZoom(data.id,tab,validatedZoom(data.zoom,tab.zoom));
 visibleTiles=ids;activeId=spec.active;previewSplit(null);updateBounds();
 for(const {data,tab,safe} of entries){tab.pinned=data.pinned===true;if(sleepingTabs.delete(data.id))notify('tab-resumed',{id:data.id});if(data.failed===true){tab.failed=true;tab.view.setVisible(false);continue}muteTab(data.id,data.muted===true);navigateContent(data.id,tab,safe,data.direction)}
 return true
}
function closeTab(id){sleepingTabs.delete(id);if(!validId(id)||!views.has(id))return false;const t=views.get(id);t.faviconAbort?.abort();views.delete(id);publishMedia();if(visibleTiles?.includes(id)){visibleTiles=visibleTiles.filter(x=>x!==id);if(activeId===id)activeId=visibleTiles[0]||null;if(visibleTiles.length<2)visibleTiles=null}else if(activeId===id)activeId=null;try{win?.contentView.removeChildView(t.view);liveContents(t.view)?.close()}catch{}updateBounds();return true}
// Bulk actions are explicit and conservative; keep pinned, dirty, downloading
// and playing tabs, and honor renderer beforeunload rather than forcing close.
async function bulkCloseTabs(ids,mode){
 if(!Array.isArray(ids)||ids.length>300||ids.some(id=>!validId(id)))throw Error('Invalid tabs');
 const list=[...new Set(ids)],closed=[],skipped=[];
 const answer=await dialog.showMessageBox(win,{type:'question',title:'Close tabs',message:(mode==='duplicates'?'Merge duplicate tabs?':'Close '+list.length+' tabs?'),detail:'Pinned tabs, detected unsaved work, playing media, and active downloads are kept. A page that asks to stay is also kept. Closed tabs can be reopened.',buttons:['Cancel',mode==='duplicates'?'Merge':'Close tabs'],defaultId:0,cancelId:0});
 if(answer.response!==1)return {cancelled:true,closed,skipped};
 for(const id of list){
  const t=views.get(id),wc=tabContents(id,t);if(!wc){sleepingTabs.delete(id);closed.push(id);continue}
  if(t.pinned||t.dirty||t.mediaActive||wc.isCurrentlyAudible()||downloads?.activeFor(wc.id)||wc.isLoading()||t.pending){skipped.push(id);continue}
  const done=await new Promise(resolve=>{
   let finished=false,timer;const finish=value=>{if(finished)return;finished=true;clearTimeout(timer);wc.removeListener('destroyed',destroyed);wc.removeListener('will-prevent-unload',prevented);resolve(value)};
   const destroyed=()=>finish(true),prevented=()=>{t.dirty=true;finish(false)};
   wc.once('destroyed',destroyed);wc.once('will-prevent-unload',prevented);timer=setTimeout(()=>finish(false),2000);try{wc.close({waitForBeforeUnload:true})}catch{finish(false)}
  });
  if(done){closeTab(id);closed.push(id)}else skipped.push(id)
 }
 return {cancelled:false,closed,skipped}
}
// Explicit user tools, restricted to an existing website renderer.
function siteContents(id){const t=views.get(id),wc=tabContents(id,t);return wc&&validURL(wc.getURL())?wc:null}
function fileLabel(title){return String(title||'Jelajah page').replace(/[^a-zA-Z0-9._ -]+/g,' ').trim().replace(/^[. ]+|[. ]+$/g,'').slice(0,80)||'Jelajah page'}
function message(message,ok=false){return {ok,message}}
async function openExternalBrowser(value){
 const url=validURL(value);if(!url)return message('Only HTTP and HTTPS addresses can open externally.');
 const proto=new URL(url).protocol.slice(0,-1);
 try{if(app.isDefaultProtocolClient(proto))return message('Jelajah is your default browser. Set another default browser first.');await osShell.openExternal(url);return message('Opened with your system default browser.',true)}catch{return message('No external browser could be opened.')}
}
async function saveWebsiteFile(id,kind){
 const wc=siteContents(id);if(!wc||id!==activeId||!views.get(id)?.view.getVisible())return message('Select a visible website pane first.');
 const url=wc.getURL(),ext=kind==='pdf'?'pdf':'png',name=fileLabel(wc.getTitle())+'.'+ext;
 try{
  const pick=await dialog.showSaveDialog(win,{title:kind==='pdf'?'Save page as PDF':'Capture active pane',defaultPath:path.join(app.getPath('downloads'),name),filters:[{name:kind==='pdf'?'PDF document':'PNG image',extensions:[ext]}]});
  if(pick.canceled||!pick.filePath)return message('Save cancelled.');
  if(siteContents(id)!==wc||wc.getURL()!==url||id!==activeId)return message('The active page changed. Please try again.');
  const data=kind==='pdf'?await wc.printToPDF({printBackground:true,preferCSSPageSize:true}):(await wc.capturePage()).toPNG();
  if(!data?.length)return message('Could not capture this page.');
  await fs.promises.writeFile(pick.filePath,data);return message((kind==='pdf'?'PDF':'Screenshot')+' saved.',true)
 }catch{return message('Could not save the '+(kind==='pdf'?'PDF.':'screenshot.'))}
}
async function printWebsite(id){const wc=siteContents(id);if(!wc||id!==activeId)return message('Select a website pane first.');return new Promise(resolve=>{try{wc.print({silent:false,printBackground:true},(success,reason)=>resolve(message(success?'Print job submitted.':reason==='Print job canceled'?'Print cancelled.':'Printing unavailable or cancelled.',success)))}catch{resolve(message('Printing unavailable.'))}})}
async function readerWebsite(id){const wc=siteContents(id);if(!wc||id!==activeId)return null;try{const a=await wc.executeJavaScript(readerTools.expression);return siteContents(id)===wc?readerTools.cleanArticle(a):null}catch{return null}}
async function pictureInPicture(id){
 const wc=siteContents(id);if(!wc||id!==activeId)return message('Select a video website first.');
 try{const value=await wc.executeJavaScript(`(async()=>{if(document.pictureInPictureElement){await document.exitPictureInPicture();return 'exited'}if(!document.pictureInPictureEnabled)return 'unsupported';const videos=[...document.querySelectorAll('video')].filter(v=>v.readyState>=1&&!v.disablePictureInPicture);const video=videos.find(v=>!v.paused)||videos[0];if(!video)return 'missing';await video.requestPictureInPicture();return document.pictureInPictureElement===video?'entered':'unsupported'})()`,true);
 return message(value==='entered'?'Picture-in-Picture opened.':value==='exited'?'Picture-in-Picture closed.':value==='missing'?'No eligible video in this page.':'Picture-in-Picture is unsupported here.',value==='entered'||value==='exited')
 }catch{return message('Picture-in-Picture is unavailable for this site or platform.')}
}
const extensionIconCache=new Map();
function extensionIcon(e){try{if(extensionIconCache.has(e.key))return extensionIconCache.get(e.key);const root=fs.realpathSync(safeExtPath(e));const manifest=readJSON(path.join(root,'manifest.json'),{});const paths=Object.entries(manifest.icons||{}).filter(([size,name])=>/^\d+$/.test(size)&&typeof name==='string'&&/\.png$/i.test(name)).sort((a,b)=>Math.abs(Number(a[0])-48)-Math.abs(Number(b[0])-48));let value=null;for(const [,name] of paths){const file=fs.realpathSync(path.resolve(root,name));if(!file.startsWith(root+path.sep)||!fs.statSync(file).isFile()||fs.statSync(file).size>512*1024)continue;const buf=fs.readFileSync(file);if(buf.length<24||buf.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||buf.toString('ascii',12,16)!=='IHDR'||buf.readUInt32BE(16)>512||buf.readUInt32BE(20)>512||!buf.readUInt32BE(16)||!buf.readUInt32BE(20))continue;const img=nativeImage.createFromBuffer(buf);if(img.isEmpty())continue;value=img.resize({width:32,height:32}).toDataURL();break}extensionIconCache.set(e.key,value);return value}catch{return null}}
function extensionList(){return registry.map(e=>({id:e.id,name:e.name,version:e.version,enabled:e.enabled,favicon:extensionIcon(e),error:e.error||'',popup:e.popup||'',permissions:e.permissions||[],source:e.source||'folder',warning:e.source==='store'?((e.permissions||[]).some(p=>p.startsWith('declarativeNetRequest'))?'Electron does not support declarativeNetRequest; this extension’s blocking functionality is unverified.':'Chrome compatibility is partial; some features may not work.'):(e.warning||'')}))}
function copyTree(src,dst,stats){let st=fs.lstatSync(src);if(st.isSymbolicLink())throw Error('Symlinks are not allowed in extensions');if(st.isDirectory()){fs.mkdirSync(dst,{recursive:true});for(const name of fs.readdirSync(src))copyTree(path.join(src,name),path.join(dst,name),stats)}else if(st.isFile()){stats.count++;stats.bytes+=st.size;if(stats.count>30000||stats.bytes>150*1024*1024)throw Error('Extension package is too large');fs.copyFileSync(src,dst)}else throw Error('Unsupported extension file')}
async function installExtension(){let pick=await dialog.showOpenDialog(win,{title:'Choose a Manifest V3 extension folder',properties:['openDirectory']});if(pick.canceled)return extensionList();let folder=fs.realpathSync(pick.filePaths[0]);let manifest=readJSON(path.join(folder,'manifest.json'),null);if(!manifest||manifest.manifest_version!==3)throw Error('Choose an unpacked folder with manifest_version 3.');let permissions=[...(Array.isArray(manifest.permissions)?manifest.permissions:[]),...(Array.isArray(manifest.host_permissions)?manifest.host_permissions:[])].filter(x=>typeof x==='string').slice(0,35);let conf=await dialog.showMessageBox(win,{type:'warning',title:'Install extension',message:'Install the extension from the selected folder?',detail:String(manifest.name).slice(0,120)+'\n\nRequested permissions: '+(permissions.join(', ')||'None')+'\n\nInstall only trusted extensions. Chrome API support is limited; uBO Lite is not compatible.',buttons:['Cancel','Install'],defaultId:0,cancelId:0});if(conf.response!==1)return extensionList();return installFromFolder(folder,manifest,permissions)}
async function installFromFolder(folder,manifest,permissions){let key=crypto.randomUUID(),dest=path.join(extRoot,key);try{copyTree(folder,dest,{count:0,bytes:0});let ex=await ses.extensions.loadExtension(dest,{allowFileAccess:false});registry.push({id:ex.id,key,name:ex.name||String(manifest.name),version:ex.version||String(manifest.version),enabled:true,permissions,popup:manifest.action?.default_popup||'',error:''});persist();return extensionList()}catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e}}
function safeExtPath(e){if(!/^[0-9a-f-]{36}$/.test(e.key))throw Error('Invalid extension path');return path.join(extRoot,e.key)}
async function toggleExtension(id){let e=registry.find(x=>x.id===id);if(!e)throw Error('Extension not found');if(e.enabled){ses.extensions.removeExtension(e.id);e.enabled=false}else{try{let ex=await ses.extensions.loadExtension(safeExtPath(e),{allowFileAccess:false});e.id=ex.id;e.enabled=true;e.error=''}catch(err){e.error=String(err.message||err).slice(0,200);e.enabled=false}}persist();return extensionList()}
async function removeExtension(id){let e=registry.find(x=>x.id===id);if(!e)return extensionList();let conf=await dialog.showMessageBox(win,{type:'question',message:'Remove '+e.name+'?',detail:'The copy in Jelajah will be removed. The original folder will not change.',buttons:['Cancel','Remove'],defaultId:0,cancelId:0});if(conf.response!==1)return extensionList();if(e.enabled)ses.extensions.removeExtension(e.id);fs.rmSync(safeExtPath(e),{recursive:true,force:true});extensionIconCache.delete(e.key);registry=registry.filter(x=>x!==e);persist();return extensionList()}
function openPopup(id){let e=registry.find(x=>x.id===id&&x.enabled);if(!e||!e.popup)throw Error('Extension has no popup');let u=validURL('chrome-extension://'+e.id+'/'+String(e.popup).replace(/^\/+/,''),true);if(!u)throw Error('Invalid popup URL');let popup=new BrowserWindow({width:420,height:520,title:e.name,parent:win,autoHideMenuBar:true,webPreferences:{session:ses,nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});popup.webContents.setWindowOpenHandler(()=>({action:'deny'}));popup.loadURL(u).catch(()=>{});return true}
function blockerInfo(){return {webPush:pushStatus(),filterUpdatedAt,filterUpdating,enabled:!!prefs.blocker,available:!!engine,count:blockedCount,aggressive:!!prefs.aggressive,spotifyDesktop:!!prefs.spotifyDesktop,whatsappDesktop:!!prefs.whatsappDesktop,youtubeBlocked:youtubeBlockedCount,guardErrors:[...views.values()].filter(t=>t.youtubeGuardError).length,allowSites:prefs.allowSites||[],implementation:'EasyList / EasyPrivacy network filtering; optional site-scoped YouTube protection. Not uBlock Origin Lite.'}}
function hostOf(url){try{return new URL(url).hostname.toLowerCase()}catch{return ''}}
function parseFilters(filters){return require('@ghostery/adblocker').FiltersEngine.parse(filters,{loadCosmeticFilters:false,loadNetworkFilters:true})}
async function updateFilters(){if(filterUpdating)return blockerInfo();filterUpdating=true;try{const b=await filterTools.fetchBundle();const updated=parseFilters(b.lists.join('\n'));atomic(filterCacheFile,b);engine=updated;filterUpdatedAt=b.updatedAt;return {...blockerInfo(),filterUpdating:false,message:'Filter lists updated.'}}catch{return {...blockerInfo(),filterUpdating:false,message:'Filter update failed. Existing lists kept.'}}finally{filterUpdating=false}}
async function setupBlocker(){try{const {Request}=require('@ghostery/adblocker');const saved=filterTools.read(filterCacheFile);if(saved){try{engine=parseFilters(saved.lists.join('\n'));filterUpdatedAt=saved.updatedAt}catch{engine=null}}if(!engine){let filters=fs.readFileSync(path.join(__dirname,'filters/easylist.txt'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'filters/easyprivacy.txt'),'utf8');engine=parseFilters(filters);filterUpdatedAt=null}ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(d,cb)=>{if(!prefs.blocker||d.resourceType==='mainFrame')return cb({});let origin=d.referrer||'';try{if(d.webContentsId){const wc=webContents.fromId(d.webContentsId),t=tabForContents(wc);if((prefs.allowSites||[]).includes(hostOf(t?.requested||wc?.getURL()||'')))return cb({})}}catch{}try{if(!origin&&d.webContentsId)origin=webContents.fromId(d.webContentsId)?.getURL()||''}catch{}if((prefs.allowSites||[]).includes(hostOf(origin)))return cb({});
 let top='';try{if(d.webContentsId){let wc=webContents.fromId(d.webContentsId);top=wc?.getURL()||'';if(!youtube.isYouTube(top)){const t=[...views.values()].find(t=>t.view.webContents.id===d.webContentsId);if(t?.requested&&youtube.isYouTube(t.requested))top=t.requested}}}catch{}
 if(prefs.aggressive&&youtube.isYouTube(top)&&!(prefs.allowSites||[]).includes(hostOf(top))&&youtube.isYouTubeAdRequest(top,d.url)){blockedCount++;youtubeBlockedCount++;return cb({cancel:true})}
 try{let type=d.resourceType||'other';if(type==='xhr')type='xmlhttprequest';const req=Request.fromRawDetails({url:d.url,sourceUrl:origin,type,requestId:String(d.id)});let m=engine.match(req);if(m.match){blockedCount++;return cb({cancel:true})}}catch{}cb({})});}catch(e){console.error('Adblock init failed',e);engine=null}}
function memoryInfo(){return {enabled:!!prefs.memorySaver,idle:prefs.memoryIdle||15,sleeping:[...sleepingTabs]}}
function scheduleMemory(){clearInterval(memoryTimer);memoryTimer=null;if(!shuttingDown&&prefs.memorySaver){memoryTimer=setInterval(()=>sweepMemory(false).catch(()=>{}),60000);memoryTimer.unref()}}
function memoryEligible(id,t,force){const wc=tabContents(id,t);if(!wc||t.localView)return false;return memorySaver.eligible({visible:t.view.getVisible(),active:id===activeId||visibleTiles?.includes(id),pinned:t.pinned,media:t.mediaSeen||t.mediaActive,audible:wc.isCurrentlyAudible(),downloading:downloads?.activeFor(wc.id),dirty:t.dirty,loading:wc.isLoading()||t.pending,suspending:t.suspending,lastActive:t.lastActive||Date.now()},Date.now(),(prefs.memoryIdle||15)*60000,force)}
async function sweepMemory(force=false,onlyId=null){
 if(shuttingDown||!prefs.memorySaver&&!onlyId||memoryBusy||!win||win.isDestroyed())return memoryInfo();memoryBusy=true;
 try{for(const [id,t] of [...views]){
  if(onlyId&&id!==onlyId)continue;if(!memoryEligible(id,t,force))continue;const wc=t.view.webContents,url=wc.getURL();let timer,safe=false;
  try{safe=await Promise.race([wc.executeJavaScriptInIsolatedWorld(1010,[{code:memorySaver.source}],false),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),800)})])}catch{}finally{clearTimeout(timer)}
  if(!safe||views.get(id)!==t||wc.isDestroyed()||url!==wc.getURL()||!memoryEligible(id,t,force))continue;
  t.suspending=true;wc.once('will-prevent-unload',()=>{t.suspending=false;t.dirty=true});
  wc.once('destroyed',()=>{t.faviconAbort?.abort();if(shuttingDown||views.get(id)!==t)return;try{win?.contentView.removeChildView(t.view)}catch{}views.delete(id);if(activeId===id){const fresh=createView(id,false,t.zoom);fresh.pinned=t.pinned;navigateContent(id,fresh,url);updateBounds()}else{sleepingTabs.add(id);notify('tab-suspended',{id})}notify('memory-status',memoryInfo())});
  try{wc.close({waitForBeforeUnload:true})}catch{t.suspending=false;t.dirty=true}
  setTimeout(()=>{if(views.get(id)===t&&t.suspending){t.suspending=false;t.dirty=true}},1500).unref();
 }}finally{memoryBusy=false}
 return memoryInfo()
}
function taskInfo(){
 const metrics=new Map(app.getAppMetrics().map(m=>[m.pid,m])),rows=[];
 for(const [id,t] of views){const wc=tabContents(id,t);if(!wc)continue;const pid=wc.getOSProcessId(),m=metrics.get(pid);
  rows.push({id,pid,ramKB:Number.isFinite(m?.memory?.workingSetSize)?m.memory.workingSetSize:null,visible:t.view.getVisible(),dirty:t.dirty===true,playing:!!(t.mediaActive||wc.isCurrentlyAudible()),pinned:t.pinned===true,failed:!!t.failed,canSuspend:memoryEligible(id,t,true)})
 }
 for(const id of sleepingTabs)if(!rows.some(r=>r.id===id))rows.push({id,sleeping:true,pid:null,ramKB:null,canSuspend:false});
 return {rows,processes:metrics.size,totalKB:[...metrics.values()].reduce((sum,m)=>sum+(m.memory?.workingSetSize||0),0)}
}
async function taskSuspend(id){
 if(!validId(id)||!views.has(id)||!memoryEligible(id,views.get(id),true))return {ok:false,message:'This tab is currently protected or already inactive.'};
 await sweepMemory(true,id);for(let i=0;i<15&&!sleepingTabs.has(id)&&views.get(id)?.suspending;i++)await new Promise(r=>setTimeout(r,100));return {ok:sleepingTabs.has(id),message:sleepingTabs.has(id)?'Renderer suspended. Select the tab to reload.':'Renderer kept active or protection prevented suspension.'}
}
async function chooseDownloadDirectory(){
 try{const r=await dialog.showOpenDialog(win,{title:'Choose download folder',defaultPath:downloads.snapshot().directory,properties:['openDirectory','createDirectory']});if(r.canceled||!r.filePaths[0])return downloads.snapshot();return downloads.setDirectory(r.filePaths[0])}catch{return {...downloads.snapshot(),message:'Could not choose download folder.'}}
}
function requestingSite(wc,requested,details={}){
 const origin=sitePermissions.originOf(requested||details.requestingUrl||details.securityOrigin||'');
 if(!origin)return null;
 if(!wc||wc.isDestroyed())return null;
 if(!tabForContents(wc)||sitePermissions.originOf(wc.getURL())!==origin||details.isMainFrame===false)return null;
 return origin
}
function siteInfo(id){const t=views.get(id);if(!t||activeId!==id||t.view.webContents.isDestroyed())return null;const wc=t.view.webContents,url=wc.getURL();if(!validURL(url))return null;const u=new URL(url),origin=sitePermissions.originOf(url);return {id,origin:u.origin,https:!!origin,permissions:sitePermissions.status(prefs.sitePermissions,origin),blocking:!!prefs.blocker&&!(prefs.allowSites||[]).includes(u.hostname.toLowerCase()),globalBlocking:!!prefs.blocker}}
async function clearSiteData(id,origin){
 const info=siteInfo(id);if(!info||info.origin!==origin)return {ok:false,message:'Select the website first.'};
 if(typeof ses.clearData!=='function')return {ok:false,message:'Origin-scoped clearing is unavailable in this runtime.'};
 const choice=await dialog.showMessageBox(win,{type:'warning',title:'Clear site data',message:'Clear stored data for '+origin+'?',detail:'You may be signed out. Cookies can be shared across the same registrable domain, including related subdomains. Local site storage and cache for this origin will also be cleared. History, bookmarks and downloaded files are kept.',buttons:['Cancel','Clear site data'],defaultId:0,cancelId:0});
 if(choice.response!==1)return {ok:false,message:'Clear cancelled.'};
 const current=siteInfo(id);if(!current||current.origin!==origin)return {ok:false,message:'The active website changed.'};
 try{await webPush?.revokeOrigin(origin);await ses.clearData({origins:[origin],originMatchingMode:'origin-in-all-contexts',dataTypes:['cookies','localStorage','indexedDB','serviceWorkers','fileSystems','webSQL','cache']});return {ok:true,message:'Site data cleared. Reload the website to sign in again.'}}catch{return {ok:false,message:'Could not clear all selected site data.'}}
}
function siteChange(id,origin,key,value){const info=siteInfo(id);if(!info||!info.https||info.origin!==origin)return info;if(key==='reset'){delete prefs.sitePermissions[origin];persist();webPush?.revokeOrigin(origin).catch(()=>{});return siteInfo(id)}if(sitePermissions.set(prefs.sitePermissions,origin,key,value)){persist();if(key==='notifications'&&value!=='allow')webPush?.revokeOrigin(origin).catch(()=>{});return siteInfo(id)}return info}
// Linux Electron 45 does not display persistent notifications, even when a
// page's ServiceWorkerRegistration.showNotification resolves. The page-side
// compatibility bridge sends only text with the already granted site policy.
// It cannot emulate server push, service-worker events, actions or persistence.
const siteNotices=new Map(),siteNoticeRates=new Map(),directNotices=new Map();let noticeSeq=0,noticeBurst=[];
function notificationPermission(e){
 const t=tabForContents(e.sender);if(!t||e.senderFrame!==e.sender.mainFrame)return 'denied';
 const origin=sitePermissions.originOf(e.sender.getURL());if(!origin)return 'denied';
 const decision=sitePermissions.decision(prefs.sitePermissions,origin,['notifications']);
 return decision==='allow'?'granted':decision==='ask'?'default':'denied'
}
async function pageNotification(e,raw){
 const t=tabForContents(e.sender);if(!t||e.senderFrame!==e.sender.mainFrame||process.platform!=='linux'||!process.versions.electron.startsWith('45.')||!linuxNotice.supported(Notification))return {ok:false};
 const origin=sitePermissions.originOf(e.sender.getURL());
 if(!origin||sitePermissions.decision(prefs.sitePermissions,origin,['notifications'])!=='allow'||typeof raw?.title!=='string'||typeof raw?.body!=='string'||typeof raw?.tag!=='string')return {ok:false};
 const now=Date.now();noticeBurst=noticeBurst.filter(x=>now-x<10000);for(const [o,a] of siteNoticeRates){if(!a.some(x=>now-x<10000))siteNoticeRates.delete(o)}
 const rate=(siteNoticeRates.get(origin)||[]).filter(x=>now-x<10000);if(rate.length>=6||noticeBurst.length>=20)return {ok:false};siteNoticeRates.set(origin,[...rate,now]);noticeBurst.push(now);
 const key=origin+'|'+(raw.tag?'tag:'+raw.tag.slice(0,100):'id:'+ ++noticeSeq);
 siteNotices.get(key)?.close();if(siteNotices.size>=20){const [oldKey,old]=siteNotices.entries().next().value;siteNotices.delete(oldKey);old.close()}
 const title=raw.title.slice(0,180),body=raw.body.slice(0,1200),n=linuxNotice.createNotice({title:new URL(origin).hostname+' · '+title,body,silent:raw.silent===true},Notification);
 siteNotices.set(key,n);
 const wc=e.sender,frame=e.senderFrame,directId=typeof raw.directId==='string'&&/^[0-9a-f-]{36}$/.test(raw.directId)?raw.directId:null,directKey=directId?wc.id+'|'+directId:null;
 if(directKey)directNotices.set(directKey,{notice:n,origin,frame});
 const directEvent=type=>{try{if(directKey&&!wc.isDestroyed()&&wc.mainFrame===frame&&sitePermissions.originOf(frame.url)===origin)frame.send('jelajah:direct-notice-event',{id:directId,type})}catch{}};
 const remove=()=>{if(siteNotices.get(key)===n)siteNotices.delete(key);if(directKey&&directNotices.get(directKey)?.notice===n)directNotices.delete(directKey)};
 n.on('close',()=>{directEvent('close');remove()});n.on('click',()=>{if(shuttingDown||!liveContents(win)||sitePermissions.originOf(liveContents(t.view)?.getURL())!==origin)return;directEvent('click');const entry=[...views].find(([,v])=>v===t);if(entry){if(win.isMinimized())win.restore();win.show();win.focus();notify('notification-source',{id:entry[0]})}});
 return new Promise(resolve=>{let completed=false;const finish=ok=>{if(completed)return;completed=true;clearTimeout(timer);resolve({ok});if(!ok)remove()};const timer=setTimeout(()=>{finish(false);n.close()},5500);n.once('show',()=>finish(true));n.once('failed',()=>finish(false));try{n.show()}catch{finish(false)}});
}
function closePageNotification(e,id){
 const origin=sitePermissions.originOf(e.senderFrame?.url);if(!origin||!tabForContents(e.sender)||e.senderFrame!==e.sender.mainFrame||sitePermissions.originOf(e.sender.getURL())!==origin||typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))return false;
 const row=directNotices.get(e.sender.id+'|'+id);if(!row||row.origin!==origin||row.frame!==e.senderFrame)return false;row.notice.close();return true
}
function pushStatus(){return webPush?.status()||{available:false,enabled:false,subscriptions:0}}
async function setWebPush(value){
 if(!webPush||typeof value!=='boolean')return blockerInfo();
 try{if(value)await webPush.enable();else await webPush.disable();prefs.webPush=webPush.enabled;persist();return blockerInfo()}
 catch{prefs.webPush=webPush.enabled;persist();return {...blockerInfo(),pushMessage:'Web Push could not be changed. Check the OS keyring.'}}
}
function pushRequestOrigin(e){
 const wc=e.sender,frame=e.senderFrame;
 if(privateMode||shuttingDown||!wc||wc.isDestroyed()||!frame||frame!==wc.mainFrame||!tabForContents(wc))return null;
 const origin=sitePermissions.originOf(frame.url);
 return origin&&origin===sitePermissions.originOf(wc.getURL())?origin:null
}
async function pushRequest(e,raw){
 const origin=pushRequestOrigin(e);
 if(!webPush?.enabled||!origin||!raw||scopeOrigin(raw.scope)!==origin||!['get','subscribe','unsubscribe'].includes(raw.op))return {ok:false,message:'Web Push unavailable'};
 const wc=e.sender,authorize=()=>pushRequestOrigin(e)===origin&&sitePermissions.decision(prefs.sitePermissions,origin,['notifications'])==='allow'&&(raw.op!=='subscribe'||tabForContents(wc)===views.get(activeId));
 try{return {ok:true,value:await webPush.operation({...raw,authorize})}}catch{return {ok:false,message:'Web Push unavailable, blocked, or subscription invalid.'}}
}
function workerNotice(worker,scope,raw){
 const origin=scopeOrigin(scope);
 if(!webPush?.workerAllowed(scope))return {handled:false};
 if(shuttingDown||(worker&&(worker.isDestroyed()||worker.scope!==scope))||!linuxNotice.supported(Notification)||typeof raw?.title!=='string'||typeof raw?.body!=='string'||typeof raw?.tag!=='string')return {handled:true,ok:false};
 const now=Date.now();noticeBurst=noticeBurst.filter(x=>now-x<10000);for(const [o,a] of siteNoticeRates)if(!a.some(x=>now-x<10000))siteNoticeRates.delete(o);
 const rate=(siteNoticeRates.get(origin)||[]).filter(x=>now-x<10000);if(rate.length>=6||noticeBurst.length>=20)return {handled:true,ok:false};siteNoticeRates.set(origin,[...rate,now]);noticeBurst.push(now);
 const key=origin+'|'+(raw.tag?'tag:'+raw.tag.slice(0,100):'id:'+ ++noticeSeq);
 siteNotices.get(key)?.close();if(siteNotices.size>=20){const [oldKey,old]=siteNotices.entries().next().value;siteNotices.delete(oldKey);old.close()}
 const n=linuxNotice.createNotice({title:new URL(origin).hostname+' · '+raw.title.slice(0,180),body:raw.body.slice(0,1200),silent:raw.silent===true},Notification);
 siteNotices.set(key,n);const remove=()=>{if(siteNotices.get(key)===n)siteNotices.delete(key)};
 n.on('close',remove);n.on('click',()=>{if(shuttingDown||!liveContents(win)||!webPush?.workerAllowed(scope))return;const entry=[...views].find(([,v])=>sitePermissions.originOf(liveContents(v.view)?.getURL())===origin);if(win.isMinimized())win.restore();win.show();win.focus();if(entry)notify('notification-source',{id:entry[0]});else notify('new-tab',{url:origin+'/'})});
 return new Promise(resolve=>{let done=false;const finish=ok=>{if(done)return;done=true;clearTimeout(timer);if(!ok)remove();else webPush?.visible(scope);resolve({handled:true,ok})};const timer=setTimeout(()=>{finish(false);n.close()},5500);n.once('show',()=>finish(true));n.once('failed',()=>finish(false));try{n.show()}catch{finish(false)}})
}
function setupWebPush(){
 if(privateMode||process.platform!=='linux')return;
 try{
  const store=new PushStore(path.join(app.getPath('userData'),'web-push.encrypted'),safeStorageAdapter(safeStorage));
  webPush=new PushService({store,session:ses,WebContentsView,allowed:origin=>sitePermissions.decision(prefs.sitePermissions,origin,['notifications'])==='allow',active:()=>!!win&&!win.isDestroyed()&&!shuttingDown,notify:scope=>workerNotice(null,scope,{title:'New notification',body:'A website sent a push notification.',tag:'',silent:false})});
  ses.registerPreloadScript({type:'frame',filePath:path.join(__dirname,'web-push-page.cjs')});
  ses.registerPreloadScript({type:'service-worker',filePath:path.join(__dirname,'web-push-worker.cjs')});
  ipcMain.on('jelajah:web-push-enabled',e=>{e.returnValue=!!webPush?.enabled&&!!tabForContents(e.sender)&&e.senderFrame===e.sender.mainFrame});
  ipcMain.handle('jelajah:web-push-request',pushRequest);
  const registered=new WeakSet();
  ses.serviceWorkers.on('running-status-changed',details=>{
   try{if(details.runningStatus!=='running')return;const worker=ses.serviceWorkers.getWorkerFromVersionID(details.versionId),scope=worker?.scope;if(!worker||registered.has(worker)||!scopeOrigin(scope))return;registered.add(worker);worker.ipc.handle('jelajah:push-worker-notice',(_e,raw)=>workerNotice(worker,scope,raw))}catch{}
  });
  if(prefs.webPush)webPush.enable().catch(()=>{webPush.close();prefs.webPush=false;persist()})
 }catch{webPush?.close();webPush=null}
}
function setSessionPolicies(){
 const share=require('./screen-share.cjs').createScreenShare({getActive:()=>liveContents(views.get(activeId)?.view),getWindow:()=>win,getSources:options=>desktopCapturer.getSources(options),showDialog:(parent,options)=>dialog.showMessageBox(parent,options)});
 ses.setDisplayMediaRequestHandler((request,callback)=>{share.select(request).then(result=>{try{callback(result)}catch{}}).catch(()=>{try{callback(null)}catch{}})});
 ses.setPermissionCheckHandler((wc,permission,origin,details)=>{
  if(permission==='mediaKeySystem')return spotifyPermission(wc,permission,origin,details);
  if(!wc&&permission==='notifications')return sitePermissions.decision(prefs.sitePermissions,sitePermissions.originOf(origin),['notifications'])==='allow';
  const exact=requestingSite(wc,origin,details);
  if(permission==='fullscreen')return !!exact;
  if(permission==='display-capture')return false; // always require an explicit per-request prompt
  if(!exact)return false;
  return sitePermissions.decision(prefs.sitePermissions,exact,sitePermissions.keysFor(permission,details,false))==='allow'
 });
 ses.setPermissionRequestHandler((wc,permission,cb,details)=>{
  if(permission==='mediaKeySystem'){cb(spotifyPermission(wc,permission,details.requestingUrl||details.securityOrigin,details));return}
  const origin=requestingSite(wc,details.requestingUrl||details.securityOrigin||'',details);
  if(!origin||!win||win.isDestroyed()){cb(false);return}
  if(permission==='fullscreen'){cb(true);return}
  if(permission==='display-capture'){share.permission(wc,origin,details).then(ok=>{try{cb(ok)}catch{}},()=>{try{cb(false)}catch{}});return}
  const keys=sitePermissions.keysFor(permission,details,true),decision=sitePermissions.decision(prefs.sitePermissions,origin,keys);
  if(decision==='allow'){cb(true);return}if(decision==='block'||tabForContents(wc)!==views.get(activeId)||!win.isFocused()){cb(false);return}
  dialog.showMessageBox(win,{type:'question',message:'Allow '+keys.join(' and ')+'?',detail:origin,buttons:['Block','Allow','Not now'],defaultId:2,cancelId:2,noLink:true}).then(r=>{
   if(wc.isDestroyed()||requestingSite(wc,origin,details)!==origin||tabForContents(wc)!==views.get(activeId)){cb(false);return}
   if(r.response===0||r.response===1){for(const k of keys)sitePermissions.set(prefs.sitePermissions,origin,k,r.response===1?'allow':'block');persist();if(r.response===0&&keys.includes('notifications'))webPush?.revokeOrigin(origin).catch(()=>{})}
   cb(r.response===1)
  }).catch(()=>cb(false))
 });

}
// Inspect declared icon links in an isolated guest world; no page data is
// sent to a favicon service. Chromium updates are still the primary source.
async function discoverFavicon(id,t,wc){
 if(!tabContents(id,t)||t.localView)return;
 const generation=t.faviconDocument,url=wc.getURL();
 if(!/^https?:/.test(url))return;
 const links=await wc.executeJavaScriptInIsolatedWorld(1001,[{code:`Array.from(document.querySelectorAll('link[rel]')).filter(e=>e.rel.toLowerCase().split(/\\s+/).some(r=>r==='icon'||r==='apple-touch-icon'||r==='apple-touch-icon-precomposed')).slice(0,12).map(e=>e.href).filter(x=>x.length<=280000)`}]);
 if(tabContents(id,t)&&wc.getURL()===url&&!t.favicon&&generation===t.faviconDocument)await refreshFavicon(id,t,wc,links)
}
async function refreshFavicon(id,t,wc,urls){
 if(!tabContents(id,t)||t.localView)return;
 const url=wc.getURL(),origin=(()=>{try{return new URL(url).origin}catch{return ''}})();
 if(!/^https?:/.test(url))return;
 // New candidates win over the fallback; cancel the superseded request.
 const declared=[...(Array.isArray(urls)?urls:[]),...(t.faviconCandidates||[])];
 const candidates=faviconTools.candidates(url,declared);
 if(!candidates.length)return;
 if(t.favicon&&candidates.every(x=>t.faviconCandidates?.includes(x)))return;
 t.faviconCandidates=candidates;t.faviconAbort?.abort();
 const abort=new AbortController();t.faviconAbort=abort;const seq=++t.faviconGeneration;
 const alive=()=>{try{return tabContents(id,t)&&seq===t.faviconGeneration&&new URL(wc.getURL()).origin===origin&&!abort.signal.aborted}catch{return false}};
 for(const raw of candidates){
  if(!alive())return;
  try{
   const data=await faviconTools.fetchIcon(raw,url,(u,o)=>wc.session.fetch(u,o),AbortSignal.any([abort.signal,AbortSignal.timeout(3500)]));
   if(!data||!alive())continue;
   // Decode in the trusted, sandboxed Chromium shell as an image (never
   // insert raw SVG markup). It has a data-only image CSP and no network.
   const shell=win?.webContents;if(!shell||shell.isDestroyed()||shell.getURL()!==trustedURL)return;
   const png=await shell.executeJavaScript(`(async()=>{const i=new Image();i.src=${JSON.stringify(data)};try{await i.decode()}catch{return null}if(!i.naturalWidth||!i.naturalHeight||i.naturalWidth>4096||i.naturalHeight>4096)return null;const c=document.createElement('canvas');c.width=c.height=24;const scale=24/Math.max(i.naturalWidth,i.naturalHeight),w=i.naturalWidth*scale,h=i.naturalHeight*scale;c.getContext('2d').drawImage(i,(24-w)/2,(24-h)/2,w,h);return c.toDataURL('image/png')})()`);
   if(!alive())return;
   if(typeof png==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(png)&&png.length<50000){t.favicon=png;stateEvent(id,'favicon');return}
  }catch{}
 }
}
function destroyOverlay(){
 sidebarDragActive=false;destroyHoverPreview();
 clearTimeout(overlayIdle);clearInterval(overlayTimer);overlayEpoch++;if(!overlayView)return;
 try{if(win&&!win.isDestroyed())win.contentView.removeChildView(overlayView);if(!overlayView.webContents.isDestroyed())overlayView.webContents.close()}catch{}
 overlayView=null;overlayReady=null;overlayModeActive=null;overlayShown=false;
}
function ensureOverlay(){
 if(overlayView)return overlayReady;
 overlayView=new WebContentsView({webPreferences:{...(privateMode?{partition:'jelajah-private-chrome'}:{}),preload:path.join(__dirname,'overlay-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false,backgroundThrottling:false}});
 let v=overlayView;v.setVisible(false);v.webContents.on('before-input-event',routeWindowShortcut);
 // A passive autocomplete view must not become the keyboard recipient.
 v.webContents.on('before-mouse-event',(_e,mouse)=>{if(overlayModeActive==='suggestions'){
  if(mouse.type==='mouseDown')suggestionMouseDown=true;
  if(mouse.type==='mouseUp')suggestionMouseDown=false;
 }});
 v.webContents.on('focus',()=>{if(overlayModeActive==='suggestions'&&!suggestionMouseDown&&chromeWindowFocused())win.webContents.focus()});
 try{v.setBackgroundColor('#00000000');v.setBorderRadius(11)}catch{}
 win.contentView.addChildView(v);v.webContents.setWindowOpenHandler(()=>({action:'deny'}));v.webContents.on('will-navigate',(e,u)=>{if(u!==overlayURL)e.preventDefault()});
 overlayReady=v.webContents.loadFile(overlayPath);return overlayReady;
}
function chromeWindowFocused(){return !!win&&!win.isDestroyed()&&win.isFocused()}
async function showOverlay(spec){
 if(!spec||!['sidebar','suggestions','menu','drop-preview','toolbar','command','find','mru'].includes(spec.mode)||typeof spec.html!=='string'||spec.html.length>1024*1024)return false;
 clearTimeout(overlayIdle);clearInterval(overlayTimer);let epoch=++overlayEpoch;
 const keepShellFocus=spec.mode==='suggestions'&&chromeWindowFocused(),priorFocused=webContents.getFocusedWebContents();
 if(keepShellFocus){suggestionFocusGuardUntil=Date.now()+600;suggestionMouseDown=false}
 const ready=ensureOverlay();if(keepShellFocus&&chromeWindowFocused())win.webContents.focus();
 await ready;if(epoch!==overlayEpoch||!overlayView||!win||win.isDestroyed())return false;
 let [w,h]=win.getContentSize(),x=limit(spec.x,0,w),y=limit(spec.y,frameTools.inset(clientFrame,win.isFullScreen(),h),h),width=limit(spec.width,1,w-x),height=limit(spec.height,1,h-y);
 let view=overlayView,wasSame=overlayModeActive===spec.mode,alreadyShown=overlayShown;
 // The single warm overlay is already topmost; createView/raiseChromeLayers keep its z-order. Re-adding a View can move native focus.
 overlayModeActive=spec.mode;sidebarLeaving=false;if(spec.mode!=='sidebar'&&sidebarDragActive){sidebarDragActive=false;destroyHoverPreview()}
 try{view.setBorderRadius(spec.mode==='sidebar'||spec.mode==='toolbar'||spec.mode==='command'?0:11)}catch{}
 // Wait for the trusted renderer to mount before revealing a fresh view.
 let mounted=!alreadyShown?new Promise(resolve=>{
  let done=false,timer;const finish=()=>{if(done)return;done=true;clearTimeout(timer);ipcMain.removeListener('jelajah-overlay:paint-ready',ready);resolve()};
  const ready=(e,n)=>{if(e.sender===view.webContents&&e.senderFrame===view.webContents.mainFrame&&e.senderFrame.url===overlayURL&&n===epoch)finish()};
  ipcMain.on('jelajah-overlay:paint-ready',ready);timer=setTimeout(finish,400);
 }):null;
 view.webContents.send('jelajah-overlay:render',{serial:epoch,mode:spec.mode,html:spec.html,theme:spec.theme==='dark'?'dark':'light',wash:['plain','lavender','mist','forest','sunset','ocean','apricot'].includes(spec.wash)?spec.wash:'lavender',width,height,canvasWidth:w,canvasHeight:h-frameTools.inset(clientFrame,win.isFullScreen(),h),scrollTop:limit(spec.scrollTop,0,100000),railScrollMax:limit(spec.railScrollMax,0,100000),focusAddress:spec.focusAddress===true,focusPinned:spec.focusPinned===true,focusCommand:spec.focusCommand===true,focusFind:spec.focusFind===true,uiScale:[1,1.1,1.25,1.5].includes(spec.uiScale)?spec.uiScale:1,completionHosts:Array.isArray(spec.completionHosts)?spec.completionHosts.filter(x=>typeof x==='string').slice(0,150):[],fresh:!wasSame});
 const previous=view.getBounds(),z=[1,1.1,1.25,1.5].includes(spec.uiScale)?spec.uiScale:1,from=spec.animate&&spec.mode==='sidebar'?(previous.width>0&&previous.x===x?Math.min(previous.width,width):Math.round(54*z)):width,fromX=spec.mode==='command'&&spec.animate?(!wasSame||!alreadyShown?w:Math.max(x,Math.min(w,previous.x))):x;
 if(previous.x!==fromX||previous.y!==y||previous.width!==Math.max(1,from)||previous.height!==height)view.setBounds({x:fromX,y,width:Math.max(1,from),height});if(mounted){await mounted;if(epoch!==overlayEpoch||!overlayView)return false}if(!overlayShown){view.setVisible(true);overlayShown=true;}
 if((spec.mode==='menu'&&spec.html.includes('id="rename-tab-input"')||spec.mode==='toolbar'&&spec.focusAddress===true||spec.mode==='sidebar'&&spec.focusPinned===true||spec.mode==='command'&&spec.focusCommand===true||spec.mode==='find'&&spec.focusFind===true||spec.mode==='mru')&&chromeWindowFocused()){view.webContents.focus()}
 else if(spec.mode==='toolbar'&&!wasSame&&priorFocused&&!priorFocused.isDestroyed()&&chromeWindowFocused())priorFocused.focus();

 if(keepShellFocus&&chromeWindowFocused()&&overlayModeActive==='suggestions'){
  win.webContents.focus();
  setImmediate(()=>{if(epoch===overlayEpoch&&overlayModeActive==='suggestions'&&!suggestionMouseDown&&chromeWindowFocused())win.webContents.focus()})
 }
 if(fromX!==x){let start=Date.now();overlayTimer=setInterval(()=>{if(epoch!==overlayEpoch||!overlayView){clearInterval(overlayTimer);return}const p=Math.min(1,(Date.now()-start)/180),f=1-Math.pow(1-p,3);view.setBounds({x:Math.round(fromX+(x-fromX)*f),y,width,height});if(p===1)clearInterval(overlayTimer)},16)}else if(from!==width){let start=Date.now();overlayTimer=setInterval(()=>{if(epoch!==overlayEpoch||!overlayView){clearInterval(overlayTimer);return}let p=Math.min(1,(Date.now()-start)/165),f=1-Math.pow(1-p,3);view.setBounds({x,y,width:Math.round(from+(width-from)*f),height});if(p===1)clearInterval(overlayTimer)},16)}
 return true;
}
function hideOverlay(animated=false){
 if(sidebarDragActive){sidebarDragActive=false;destroyHoverPreview()}
 clearTimeout(overlayIdle);clearInterval(overlayTimer);let epoch=++overlayEpoch;if(!overlayView)return true;
 let v=overlayView,b=v.getBounds(),closingMode=overlayModeActive;overlayModeActive=null;let finish=()=>{if(epoch!==overlayEpoch||!overlayView)return;const focused=webContents.getFocusedWebContents()===liveContents(v);v.setVisible(false);overlayShown=false;v.setBounds({x:0,y:0,width:0,height:0});if(focused&&chromeWindowFocused())win.webContents.focus();// Keep the passive overlay warm until window close; recreating a renderer during typing can steal native focus.
 };
 if(animated&&closingMode==='command'){const start=Date.now(),right=win.getContentSize()[0];overlayTimer=setInterval(()=>{if(epoch!==overlayEpoch){clearInterval(overlayTimer);return}const p=Math.min(1,(Date.now()-start)/145),f=p*p;v.setBounds({...b,x:Math.round(b.x+(right-b.x)*f)});if(p===1){clearInterval(overlayTimer);finish()}},16)}else if(animated&&closingMode==='toolbar'&&b.height>1){let s=Date.now();overlayTimer=setInterval(()=>{if(epoch!==overlayEpoch){clearInterval(overlayTimer);return}let p=Math.min(1,(Date.now()-s)/120);v.setBounds({...b,height:Math.max(1,Math.round(b.height*(1-p)*(1-p)))});if(p===1){clearInterval(overlayTimer);finish()}},16)}
 else if(animated&&b.width>54){const rail=Math.round(54*(bounds.uiScale||1));let s=Date.now();overlayTimer=setInterval(()=>{if(epoch!==overlayEpoch){clearInterval(overlayTimer);return}let p=Math.min(1,(Date.now()-s)/120);v.setBounds({...b,width:Math.round(rail+(b.width-rail)*(1-p)*(1-p))});if(p===1){clearInterval(overlayTimer);finish()}},16)}else finish();return true;
}
function handleExternalToolbarPointer(view,mouse){if(bounds.zen)return;
 if(overlayModeActive==='toolbar'){
  if(mouse.type==='mouseDown')notify('overlay-event',{kind:'toolbar-dismiss',data:{}})
  else notify('toolbar-leave');
  return;
 }
 if(!bounds.toolbarAutoHide||overlayModeActive||mouse.type==='mouseDown'||Date.now()<toolbarRevealAt)return;
 const r=view.getBounds();if(r.y===bounds.y&&Number.isFinite(mouse.y)&&mouse.y>=0&&mouse.y<=8){
  toolbarRevealAt=Date.now()+250;notify('toolbar-reveal')
 }
}
function dismissSidebarFromExternalPointer(){
 if(sidebarDragActive||overlayModeActive!=='sidebar'||sidebarLeaving)return;
 sidebarLeaving=true;notify('overlay-event',{kind:'leave',data:{}})
}
function dismissSidebarFromShellPointer(mouse){
 if(sidebarDragActive&&relaySidebarDragMouse(mouse,{x:0,y:0}))return;
 if(overlayModeActive==='mru'&&mouse.type==='mouseDown')notify('shortcut',{key:'mru-cancel'});if(overlayModeActive==='command'&&overlayView&&mouse.type==='mouseDown'){const r=overlayView.getBounds();if(mouse.x<r.x||mouse.x>=r.x+r.width)notify('overlay-event',{kind:'command-dismiss',data:{}})}
 if(overlayModeActive==='toolbar'&&overlayView&&['mouseMove','mouseEnter','mouseDown'].includes(mouse.type)){
  const r=overlayView.getBounds();if(Number.isFinite(mouse.x)&&Number.isFinite(mouse.y)&&(mouse.x<r.x||mouse.y<r.y||mouse.x>=r.x+r.width||mouse.y>=r.y+r.height)){if(mouse.type==='mouseDown')notify('overlay-event',{kind:'toolbar-dismiss',data:{}});else notify('toolbar-leave')}
 }
 if(overlayModeActive!=='sidebar'||!overlayView||!['mouseMove','mouseEnter','mouseDown'].includes(mouse.type))return;
 const r=overlayView.getBounds();
 if(Number.isFinite(mouse.x)&&Number.isFinite(mouse.y)&&(mouse.x<r.x||mouse.y<r.y||mouse.x>=r.x+r.width||mouse.y>=r.y+r.height))dismissSidebarFromExternalPointer();
}
function dismissContextMenuFromExternalPointer(){if(overlayModeActive==='menu'){hideOverlay(false);notify('overlay-event',{kind:'menu-dismiss',data:{}})}}
function dismissSuggestions(){if(overlayModeActive==='suggestions'){hideOverlay(false);notify('dismiss-suggestions')}}
function checkSuggestionFocus(){setTimeout(()=>{if(overlayModeActive!=='suggestions'||Date.now()<suggestionFocusGuardUntil)return;let focused=webContents.getFocusedWebContents();if(focused!==win?.webContents&&focused!==overlayView?.webContents)dismissSuggestions()},90)}
ipcMain.on('jelajah-overlay:event',(e,msg)=>{if(!overlayView||e.sender!==overlayView.webContents||e.senderFrame!==overlayView.webContents.mainFrame||e.senderFrame.url!==overlayURL||!msg||typeof msg!=='object')return;
 let clean={kind:String(msg.kind||'').slice(0,40),data:{},value:typeof msg.value==='string'?msg.value.slice(0,3000):'',key:typeof msg.key==='string'?msg.key.slice(0,24):'',rect:msg.rect};
 for(let k of ['action','tab','closeTab','tabMenu','space','local','suggestion','form','historyIndex','bookmarkIndex','splitTab','unpinTab','commandIndex','mediaAction','mediaId','audioTab','downloadAction','downloadId','siteKey','siteValue','moveTab','moveSpace','reorderTab','reorderSide','tabModifier','selectionSpace','navIndex'])if(typeof msg.data?.[k]==='string')clean.data[k]=msg.data[k].slice(0,3000);
 if(clean.kind==='nav-history-context'&&['sidebar','toolbar'].includes(overlayModeActive)&&Number.isFinite(clean.rect?.x)&&Number.isFinite(clean.rect?.y)){const b=overlayView.getBounds();clean.rect={...clean.rect,x:clean.rect.x+b.x,y:clean.rect.y+b.y}}
 if(overlayModeActive==='sidebar'&&clean.kind.startsWith('hover-drag-')&&Number.isFinite(clean.rect?.x)&&Number.isFinite(clean.rect?.y)){const b=overlayView.getBounds();clean.rect={...clean.rect,x:clean.rect.x+b.x,y:clean.rect.y+b.y}}
 if(clean.kind==='hover-drag-arm'&&overlayModeActive==='sidebar'&&validId(clean.data.tab))sidebarDragActive=true;
 if(['hover-drag-end','hover-drag-cancel','hover-drag-disarm'].includes(clean.kind)){sidebarDragActive=false;destroyHoverPreview()}
 notify('overlay-event',clean);
});
function displayName(m,folder){
 let n=String(m.name||'Extension');let match=n.match(/^__MSG_(.+)__$/);if(match){for(let locale of ['en',m.default_locale].filter(Boolean)){if(!/^[a-zA-Z0-9_@-]+$/.test(locale))continue;let messages=readJSON(path.join(folder,'_locales',locale,'messages.json'),{});let val=Object.entries(messages).find(([k])=>k.toLowerCase()===match[1].toLowerCase())?.[1]?.message;if(typeof val==='string')return val.slice(0,120)}}return n.slice(0,120)
}
async function installFromStore(value){
 if(storeBusy)throw Error('An extension download is in progress.');
 storeBusy=true;let temp=path.join(extRoot,'store-'+crypto.randomUUID());
 try{
  let id=store.storeID(value);if(registry.some(e=>e.id===id))throw Error('This extension is already installed.');
  // Node's Fetch returns the manual 30x response; Electron net.fetch cancels it
  // before exposing Location on some Chromium builds. Every hop remains checked.
  let {manifest:m}=await store.prepareStore(id,temp);
  let name=displayName(m,temp);let permissions=[...new Set([...(m.permissions||[]),...(m.host_permissions||[]),...(m.optional_permissions||[]),...(m.optional_host_permissions||[]),...(Array.isArray(m.content_scripts)?m.content_scripts.flatMap(c=>c.matches||[]):[])].filter(x=>typeof x==='string'))];
  let dnr=permissions.some(p=>p.startsWith('declarativeNetRequest')),warning=dnr?'Electron does not support declarativeNetRequest; this extension’s blocking functionality is unverified.':'Chrome compatibility is partial; some features may not work.';
  let conf=await dialog.showMessageBox(win,{type:'warning',title:'Install from Chrome Web Store',message:'Install '+name+'?',detail:'CRX3 package and publisher proof verified.\nVersion: '+String(m.version).slice(0,40)+'\n\nPermissions and site access: '+(permissions.join(', ').slice(0,6000)||'None')+'\n\n'+warning+'\nInstall only trusted extensions. Automatic updates are not available.',buttons:['Cancel','Install'],defaultId:0,cancelId:0});
  if(conf.response!==1)return extensionList();
  let key=crypto.randomUUID(),dest=path.join(extRoot,key);await fs.promises.rename(temp,dest);
  try{let ex=await ses.extensions.loadExtension(dest,{allowFileAccess:false});if(ex.id!==id){ses.extensions.removeExtension(ex.id);throw Error('Extension ID mismatch after import.')}
   registry.push({id,key,name,version:ex.version||String(m.version),enabled:true,permissions,popup:m.action?.default_popup||'',error:'',source:'store',warning});persist();return extensionList()
  }catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e}
 }finally{fs.rmSync(temp,{recursive:true,force:true});storeBusy=false}
}
function beginShutdown(){if(shuttingDown)return;shuttingDown=true;webPush?.close();sidebarDragActive=false;destroyHoverPreview();clearInterval(memoryTimer);memoryTimer=null;clearTimeout(mediaTimer);mediaTimer=null;clearTimeout(overlayIdle);clearInterval(overlayTimer);overlayEpoch++;mpris?.stop()}
function finishShutdown(){beginShutdown();destroyDownloadToast();for(const n of siteNotices.values())try{n.close()}catch{}siteNotices.clear();siteNoticeRates.clear();directNotices.clear();const tabs=[...views.values()];views.clear();activeId=null;visibleTiles=null;sleepingTabs.clear();previewRequested=false;const masks=cornerMasks;cornerMasks=[];downloads?.close();destroyOverlay();for(const t of tabs)try{liveContents(t.view)?.close()}catch{}for(const c of masks)try{liveContents(c.view)?.close()}catch{}win=null}
async function startup(){sessionBackup=privateMode?null:sessionTools.createSessionStore(app.getPath('userData'));filterCacheFile=path.join(app.getPath('userData'),'filter-cache.json');nativeThemeFile=path.join(app.getPath('userData'),'native-theme.json');nativeStartupTheme=privateMode?'dark':readJSON(nativeThemeFile,{}).theme==='dark'?'dark':'light';nativeTheme.themeSource=nativeStartupTheme;persistFile=path.join(app.getPath('userData'),'jelajah-settings.json');extRoot=path.join(app.getPath('userData'),'managed-extensions');fs.mkdirSync(extRoot,{recursive:true,mode:0o700});let saved=privateMode?{}:readJSON(persistFile,{});registry=Array.isArray(saved.registry)?saved.registry.filter(e=>e&&typeof e.key==='string'&&/^[0-9a-f-]{36}$/.test(e.key)):[];prefs={blocker:saved.prefs?.blocker!==false,aggressive:saved.prefs?.aggressive!==false,spotifyDesktop:saved.prefs?.spotifyDesktop!==false,whatsappDesktop:saved.prefs?.whatsappDesktop!==false,allowSites:Array.isArray(saved.prefs?.allowSites)?saved.prefs.allowSites.filter(x=>typeof x==='string'):[],passwordSave:saved.prefs?.passwordSave===true,passwordNever:Array.isArray(saved.prefs?.passwordNever)?saved.prefs.passwordNever.filter(x=>typeof x==='string').slice(0,500):[],sitePermissions:sitePermissions.sanitize(saved.prefs?.sitePermissions),webPush:saved.prefs?.webPush===true,memorySaver:saved.prefs?.memorySaver===true,memoryIdle:[10,15,30,60].includes(saved.prefs?.memoryIdle)?saved.prefs.memoryIdle:15};ses=session.fromPartition(privateMode?'jelajah-private-web':'persist:jelajah-web',{cache:!privateMode});
 fileSession=session.fromPartition('jelajah-local-files',{cache:false});fileSession.protocol.handle('jelajah-local',request=>localFiles.respond(request));
 fileSession.setPermissionRequestHandler((_wc,_permission,cb)=>cb(false));fileSession.setPermissionCheckHandler(()=>false);
 fileSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','file://*/*']},(_d,cb)=>cb({cancel:true}));
downloads=downloadManager.createDownloads({onStart:row=>showDownloadToast(row),onDone:row=>{if(shuttingDown||row.state!=='completed')return;notify('download-complete-sound');try{if(!privateMode&&Notification.isSupported()){const n=new Notification({title:'Download complete',body:row.name,silent:true});n.on('click',()=>{if(win&&!win.isDestroyed()){win.show();win.focus();notify('shortcut',{key:'j'})}});n.show();return}}catch{}notify('toast',{text:'Download complete.'})},file:privateMode?null:path.join(app.getPath('userData'),'downloads.json'),directory:app.getPath('downloads'),session:ses,send:data=>notify('download-update',data),osShell,getWin:()=>win,dialog});registerYoutubePreloadIPC();ipcMain.handle('jelajah:page-notification',pageNotification);ipcMain.handle('jelajah:page-notification-close',closePageNotification);ipcMain.on('jelajah:direct-notice-enabled',e=>{e.returnValue=!!tabForContents(e.sender)&&e.senderFrame===e.sender.mainFrame&&linuxNotice.available()});ipcMain.on('jelajah:notification-permission',e=>{e.returnValue=notificationPermission(e)});setSessionPolicies();setupWebPush();configureCompatibilityHeaders();await setupBlocker();for(let e of registry){if(!e.enabled)continue;try{let ex=await ses.extensions.loadExtension(safeExtPath(e),{allowFileAccess:false});e.id=ex.id;e.error=''}catch(err){e.enabled=false;e.error=String(err.message||err).slice(0,200)}}persist();
 win=new BrowserWindow({width:1320,height:820,minWidth:760,minHeight:540,title:privateMode?'Jelajah — Private':'Jelajah',...(clientFrame?{titleBarStyle:'hidden',titleBarOverlay:frameTools.overlayStyle(nativeStartupTheme)}:{}),backgroundColor:privateMode?'#1c1c1e':'#f2f3f4',autoHideMenuBar:true,webPreferences:{...(privateMode?{partition:'jelajah-private-chrome'}:{}),autoplayPolicy:'no-user-gesture-required',preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,webviewTag:false}});installWindowShortcuts();themeBridge.x11Variant(win,nativeStartupTheme).then(v=>nativeFrameHint=v);win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',(e,url)=>{if(url!==trustedURL)e.preventDefault()});win.on('resize',updateBounds);win.on('enter-full-screen',()=>{updateBounds();notify('fullscreen',{fullscreen:true})});win.on('leave-full-screen',()=>{updateBounds();notify('fullscreen',{fullscreen:false})});win.on('blur',()=>{notify('shortcut',{key:'mru-cancel'});dismissSuggestions();if(sidebarDragActive){sidebarDragActive=false;destroyHoverPreview();notify('overlay-event',{kind:'hover-drag-cancel',data:{}})}});win.webContents.on('blur',checkSuggestionFocus);win.webContents.on('before-mouse-event',(_event,mouse)=>dismissSidebarFromShellPointer(mouse));win.on('closed',finishShutdown);
 ipcMain.on('jelajah:client-frame',e=>{e.returnValue=trusted(e)&&clientFrame});handle('close-window',()=>{if(!win||win.isDestroyed())return false;setImmediate(()=>{if(win&&!win.isDestroyed())win.close()});return true});
 handle('show',showTab);handle('show-local',showLocal);handle('fullscreen',toggleFullscreen);handle('fullscreen-info',()=>!!win&&!win.isDestroyed()&&win.isFullScreen());handle('devtools',toggleDevTools);handle('devtools-info',id=>!!tabContents(id,views.get(id))?.isDevToolsOpened());handle('show-tiles',showTiles);handle('split-preview',previewSplit);handle('focus-pane',id=>{if(!visibleTiles||!visibleTiles.includes(id)||!views.has(id))return false;activatePane(id);views.get(id).view.webContents.focus();return true});handle('bounds',rect=>{if(!rect||typeof rect!=='object')return false;const clean=r=>{const x=limit(r.x,0,10000),y=limit(r.y,0,10000),right=limit(Number(r.x)+Number(r.width),x,10000),bottom=limit(Number(r.y)+Number(r.height),y,10000);return {x,y,width:right-x,height:bottom-y}};bounds=clean(rect);bounds.roundTop=rect.roundTop!==false;bounds.zen=rect.zen===true;bounds.focusTile=rect.focusTile===true;bounds.toolbarAutoHide=rect.toolbarAutoHide===true;bounds.uiScale=[1,1.1,1.25,1.5].includes(rect.uiScale)?rect.uiScale:1;bounds.theme=rect.theme==='dark'?'dark':'light';bounds.wash=['plain','lavender','mist','forest','sunset','ocean','apricot'].includes(rect.wash)?rect.wash:'plain';if(Array.isArray(rect.tiles)&&rect.tiles.length<=6)bounds.tiles=rect.tiles.filter(x=>validId(x.id)&&x.rect).map(x=>({id:x.id,rect:clean(x.rect)}));updateBounds();return true});handle('close',closeTab);handle('bulk-close',bulkCloseTabs);handle('reader',readerWebsite);handle('external-browser',openExternalBrowser);handle('save-pdf',id=>saveWebsiteFile(id,'pdf'));handle('capture-pane',id=>saveWebsiteFile(id,'png'));handle('print-page',printWebsite);handle('pip',pictureInPicture);handle('reload',(id,ignoreCache=false)=>{const wc=tabContents(id,views.get(id));if(!wc)return false;if(ignoreCache===true)wc.reloadIgnoringCache();else wc.reload();return true});
 handle('zoom',(id,factor)=>{if(!validId(id)||!views.has(id))return false;if(validatedZoom(factor,null)===null)return false;if(!applyTabZoom(id,views.get(id),factor))return false;stateEvent(id);return true});
 mpris=privateMode?null:mprisBridge.createMpris(msg=>{if(shuttingDown)return;const t=views.get(msg.id);if(msg.action==='raise'){if(win&&!win.isDestroyed()){win.show();win.focus();if(t)notify('media-source',{id:msg.id})}return}if(!t||!t.mediaInfo)return;
 if(msg.action==='toggle'||msg.action==='play'&&!t.mediaInfo.playing||msg.action==='pause'&&t.mediaInfo.playing)probeMedia(msg.id,'toggle').catch(()=>{});else if(['previous','next'].includes(msg.action)&&t.mediaInfo[msg.action])probeMedia(msg.id,msg.action).catch(()=>{})
 });
 ipcMain.on('jelajah:dirty-page',e=>{const t=tabForContents(e.sender);if(t&&e.senderFrame===e.sender.mainFrame)t.dirty=true});scheduleMemory();
 passwordManager=privateMode?null:passwordService.createService({path:path.join(app.getPath('userData'),'password-vault.enc'),safeStorage,dialog,Menu,ipcMain,getWin:()=>win,getTab:tabForContents,getActive:()=>views.get(activeId),prefs,persist,notify});if(prefs.passwordSave)passwordManager?.status();
 ipcMain.on('jelajah:file-drop',(e,paths)=>{if(!trusted(e)||!Array.isArray(paths))return;for(const file of paths.slice(0,10)){const item=localFiles.add(file);if(item)notify('local-file',{entry:item});else notify('toast',{text:'Unsupported local file. Choose HTML, PDF or an image under 128 MiB.'})}});
 ipcMain.on('jelajah:mode',e=>{e.returnValue=trusted(e)&&privateMode});handle('private-window',privateWindow);ipcMain.on('jelajah:session-read',e=>{e.returnValue=trusted(e)&&sessionBackup?sessionBackup.initial():null});ipcMain.on('jelajah:session-write',(e,value)=>{if(trusted(e)&&sessionBackup)sessionBackup.write(value)});ipcMain.on('jelajah:session-commit',(e,value)=>{e.returnValue=!!(trusted(e)&&sessionBackup&&sessionBackup.write(value,true))});handle('history-confirm-clear',async()=>{if(privateMode)return false;const r=await dialog.showMessageBox(win,{type:'warning',title:'Clear browsing history',message:'Clear all browsing history?',detail:'Open tabs, their navigation history, bookmarks, downloads and recently closed tabs are kept.',buttons:['Cancel','Clear history'],defaultId:0,cancelId:0,noLink:true});return r.response===1});
 handle('workspace-export',async value=>{if(privateMode)return {message:'Workspace export is disabled in private browsing.'};try{const state=JSON.parse(value);const data=sessionTools.exportWorkspaces(state);const pick=await dialog.showSaveDialog(win,{title:'Export local workspaces — file contains website URLs',defaultPath:path.join(app.getPath('downloads'),'Jelajah-Workspaces.json'),filters:[{name:'Jelajah workspace',extensions:['json']}]});if(pick.canceled||!pick.filePath)return {message:'Export cancelled.'};atomic(pick.filePath,data);return {message:'Workspaces exported locally.'}}catch{return {message:'Workspace export failed.'}}});
 handle('workspace-import',async(currentSpaces,currentTabs)=>{
  if(privateMode)return {message:'Workspace import is disabled in private browsing.'};
  const policy=require('./workspace-policy.js');
  try{
   if(!Number.isInteger(currentSpaces)||!Number.isInteger(currentTabs)||currentSpaces<1||currentTabs<1)return {message:'Invalid current workspace state.'};
   const pick=await dialog.showOpenDialog(win,{title:'Import workspaces',properties:['openFile'],filters:[{name:'Jelajah workspace',extensions:['json']}]});if(pick.canceled)return null;
   const f=pick.filePaths[0],fd=fs.openSync(f,'r');let data;
   try{const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.size>policy.MAX_BYTES)throw Error('File too large');const raw=Buffer.alloc(stat.size+1);let count=0,n;while(count<raw.length&&(n=fs.readSync(fd,raw,count,raw.length-count,null))>0)count+=n;if(count!==stat.size)throw Error('File changed');data=sessionTools.importWorkspaces(JSON.parse(raw.subarray(0,count).toString('utf8')))}finally{fs.closeSync(fd)}
   const fits=currentSpaces+data.spaces.length<=policy.MAX_SPACES&&currentTabs+data.total<=policy.MAX_TABS;
   const buttons=fits?['Cancel','Add workspaces','Replace workspaces']:['Cancel','Replace workspaces'];
   const choice=await dialog.showMessageBox(win,{type:'question',title:'Import workspaces?',message:'Import '+data.spaces.length+' workspace(s) with '+data.total+' tab(s)?',detail:fits?'Add separate workspaces or replace your existing workspace layout. History, bookmarks, cookies and vault are not imported.':'Adding the backup would exceed the 40-workspace or 300-tab limit. Replace existing workspaces to restore the complete backup, or cancel.',buttons,defaultId:0,cancelId:0,noLink:true});
   if(choice.response===0)return null;
   if(fits&&choice.response===1)return {...data,mode:'merge'};
   const confirmation=await dialog.showMessageBox(win,{type:'warning',title:'Replace workspaces?',message:'Replace all current workspaces and open tabs?',detail:'This also clears the recently closed tab list. Unsaved page changes may be lost. Export your current workspaces first if you want to keep them. History, bookmarks, site data, downloads and passwords are kept.',buttons:['Cancel','Replace workspaces'],defaultId:0,cancelId:0,noLink:true});
   return confirmation.response===1?{...data,mode:'replace'}:null
  }catch{return {message:'Invalid or oversized workspace file.'}}
 });
 handle('filter-update',()=>privateMode?blockerInfo():updateFilters());
 handle('memory-info',memoryInfo);handle('memory-enable',value=>{if(typeof value==='boolean'){prefs.memorySaver=value;persist();scheduleMemory()}return memoryInfo()});handle('memory-idle',value=>{if([10,15,30,60].includes(value)){prefs.memoryIdle=value;persist()}return memoryInfo()});handle('memory-sweep',()=>sweepMemory(true));handle('tab-pin',(id,pinned)=>{const t=views.get(id);if(t&&typeof pinned==='boolean')t.pinned=pinned;return true});
 handle('site-info',siteInfo);handle('site-change',siteChange);handle('site-clear-data',clearSiteData);handle('task-info',taskInfo);handle('task-suspend',taskSuspend);
 handle('downloads',()=>downloads.snapshot());handle('download-action',(id,action)=>downloads.act(id,action));handle('download-ask',value=>downloads.setAsk(value));handle('download-folder',()=>downloads.openFolder());handle('download-directory',chooseDownloadDirectory);handle('find',findInTab);handle('find-stop',stopFinding);handle('tab-mute',muteTab);
 handle('password-status',startup=>passwordManager?.status(startup===true)||{available:false,enabled:false,rows:[],message:'Password vault is unavailable in private browsing.'});handle('password-enable',v=>passwordManager?.enable(v)||{available:false,rows:[],message:'Password vault is unavailable in private browsing.'});handle('password-import',()=>passwordManager?.importCSV()||{available:false,rows:[],message:'Password vault is unavailable in private browsing.'});handle('password-save',row=>passwordManager?.save(row)||{available:false,rows:[],message:'Password vault is unavailable in private browsing.'});handle('password-edit',(id,name,pass)=>passwordManager?.edit(id,name,pass)||{available:false,rows:[],message:'Password vault is unavailable in private browsing.'});handle('password-remove',id=>passwordManager?.remove(id)||{available:false,rows:[],message:'Password vault is unavailable in private browsing.'});handle('password-fill',()=>passwordManager?.fillActive()||false);
 handle('native-theme',syncNativeTheme);handle('native-theme-restart',async value=>{if(privateMode||!['light','dark'].includes(value))return false;await syncNativeTheme(value);app.relaunch(packagedExecutable()===process.execPath?{}:{execPath:packagedExecutable(),args:process.argv.slice(1).filter(x=>x!=='--disable-setuid-sandbox')});app.quit();return true});handle('media-seek',(id,position)=>validId(id)&&Number.isFinite(position)&&position>=0&&position<=86400?probeMedia(id,{kind:'seek',position}):false);handle('media-action',async(id,action)=>{if(!validId(id)||!['toggle','previous','next'].includes(action))return false;return probeMedia(id,action)});handle('focus-page',()=>{const t=views.get(activeId);if(t&&!t.view.webContents.isDestroyed()&&win.isFocused())t.view.webContents.focus();else if(win.isFocused())win.webContents.focus();return true});
 handle('focus-chrome',()=>{if(chromeWindowFocused())win.webContents.focus();return true});handle('overlay',showOverlay);handle('overlay-hide',hideOverlay);handle('overlay-focus-check',checkSuggestionFocus);handle('install-store',value=>privateMode?[]:installFromStore(value));
 handle('info',()=>({app:app.getVersion(),electron:process.versions.electron,chromium:process.versions.chrome}));handle('extensions',()=>privateMode?[]:extensionList());handle('install-extension',()=>privateMode?[]:installExtension());handle('toggle-extension',id=>privateMode?[]:toggleExtension(id));handle('remove-extension',id=>privateMode?[]:removeExtension(id));handle('popup',id=>privateMode?false:openPopup(id));
 handle('blocker',blockerInfo);handle('web-push-enable',setWebPush);handle('spotify-status',spotifyStatus);handle('toggle-spotify',()=>{prefs.spotifyDesktop=!prefs.spotifyDesktop;persist();for(const t of views.values())setPageUserAgent(t,t.view.webContents.getURL());return blockerInfo()});handle('toggle-whatsapp',()=>{prefs.whatsappDesktop=!prefs.whatsappDesktop;persist();for(const t of views.values())setPageUserAgent(t,t.view.webContents.getURL());return blockerInfo()});handle('toggle-blocker',async()=>{prefs.blocker=!prefs.blocker;persist();await refreshYouTubeGuards();return blockerInfo()});handle('toggle-aggressive',async()=>{prefs.aggressive=!prefs.aggressive;persist();await refreshYouTubeGuards();return blockerInfo()});handle('toggle-site',async url=>{let host=hostOf(url);if(host){prefs.allowSites=prefs.allowSites.includes(host)?prefs.allowSites.filter(x=>x!==host):[...prefs.allowSites,host];persist();await refreshYouTubeGuards()}return blockerInfo()});handle('clipboard-read-text',async()=>String(await clipboard.readText()||'').slice(0,12000));handle('copy',async text=>{if(typeof text==='string'&&text.length<12000)await clipboard.writeText(text);return true});
 // Preload the passive native overlay before interactive chrome starts.
 await ensureOverlay();
 await win.loadFile(chromePath);
}
function launchURLs(args){return args.filter(x=>typeof x==='string'&&x.length<12000&&/^https?:\/\//i.test(x)).map(x=>validURL(x)).filter(Boolean).slice(0,25)}
let pendingLaunch=launchURLs(process.argv.slice(1)),shellReady=false;
function flushLaunch(){if(!shellReady||!win||win.isDestroyed())return;for(const url of pendingLaunch.splice(0))notify('new-tab',{url})}
// Native test profiles run in a Linux sandbox that prohibits AF_UNIX sockets.
const isolatedTest=process.argv.includes('--jelajah-isolated-test')&&process.argv.some(x=>x.startsWith('--remote-debugging-port='));
const ownsInstance=privateMode||isolatedTest||app.requestSingleInstanceLock();
if(!ownsInstance){app.quit()}else{
 app.on('second-instance',(_event,argv)=>{pendingLaunch.push(...launchURLs(argv));if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.show();win.focus()}flushLaunch()});
 app.whenReady().then(startup).then(()=>{shellReady=true;setTimeout(flushLaunch,180)}).catch(err=>{console.error(err);app.exit(1)});
}
app.on('will-quit',()=>{beginShutdown();sessionBackup?.clean();cleanPrivateAfterExit()});app.on('quit',()=>{if(privateRoot)try{fs.rmSync(privateRoot,{recursive:true,force:true})}catch{}});app.on('window-all-closed',()=>app.quit());
