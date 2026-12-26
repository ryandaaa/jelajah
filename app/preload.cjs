'use strict';
const {contextBridge,ipcRenderer,webUtils}=require('electron');
const invoke=(name,...args)=>ipcRenderer.invoke('jelajah:'+name,...args);
contextBridge.exposeInMainWorld('nativeJelajah',{
 clientFrame:()=>ipcRenderer.sendSync('jelajah:client-frame'),closeWindow:()=>invoke('close-window'),
 showLocal:(id,token,zoom=1)=>invoke('show-local',id,token,zoom),fullscreen:()=>invoke('fullscreen'),fullscreenInfo:()=>invoke('fullscreen-info'),devTools:id=>invoke('devtools',id),devToolsInfo:id=>invoke('devtools-info',id),mediaSeek:(id,position)=>invoke('media-seek',id,position),
 show:(id,url,dir=0,muted=false,pinned=false,zoom=1)=>invoke('show',id,url,dir,muted,pinned,zoom),showTiles:spec=>invoke('show-tiles',spec),splitPreview:rect=>invoke('split-preview',rect),focusPane:id=>invoke('focus-pane',id), bounds:(rect)=>invoke('bounds',rect), close:(id)=>invoke('close',id),bulkClose:(ids,mode)=>invoke('bulk-close',ids,mode),reader:id=>invoke('reader',id),externalBrowser:url=>invoke('external-browser',url),savePDF:id=>invoke('save-pdf',id),capturePane:id=>invoke('capture-pane',id),printPage:id=>invoke('print-page',id),pictureInPicture:id=>invoke('pip',id), reload:(id,ignoreCache=false)=>invoke('reload',id,ignoreCache===true),
 zoom:(id,factor)=>invoke('zoom',id,factor), overlay:spec=>invoke('overlay',spec), hideOverlay:(animate=false)=>invoke('overlay-hide',animate), checkOverlayFocus:()=>invoke('overlay-focus-check'), installStore:value=>invoke('install-store',value),
 info:()=>invoke('info'),extensions:()=>invoke('extensions'), installExtension:()=>invoke('install-extension'), toggleExtension:(id)=>invoke('toggle-extension',id), removeExtension:(id)=>invoke('remove-extension',id), popup:(id)=>invoke('popup',id),
 blocker:()=>invoke('blocker'),webPushEnable:v=>invoke('web-push-enable',v), toggleBlocker:()=>invoke('toggle-blocker'),toggleAggressive:()=>invoke('toggle-aggressive'),toggleSpotify:()=>invoke('toggle-spotify'), toggleWhatsApp:()=>invoke('toggle-whatsapp'),spotifyStatus:()=>invoke('spotify-status'), toggleSite:(url)=>invoke('toggle-site',url), copy:(text)=>invoke('copy',text),
 privateMode:()=>ipcRenderer.sendSync('jelajah:mode'),newPrivateWindow:()=>invoke('private-window'),sessionRead:()=>ipcRenderer.sendSync('jelajah:session-read'),sessionWrite:value=>ipcRenderer.send('jelajah:session-write',value),sessionCommit:value=>ipcRenderer.sendSync('jelajah:session-commit',value),confirmClearHistory:()=>invoke('history-confirm-clear'),workspaceExport:value=>invoke('workspace-export',value),workspaceImport:(spaces,tabs)=>invoke('workspace-import',spaces,tabs),filterUpdate:()=>invoke('filter-update'),
 memoryInfo:()=>invoke('memory-info'),memoryEnable:v=>invoke('memory-enable',v),memoryIdle:v=>invoke('memory-idle',v),memorySweep:()=>invoke('memory-sweep'),tabPin:(id,pinned)=>invoke('tab-pin',id,pinned),
 readClipboard:()=>invoke('clipboard-read-text'),siteInfo:id=>invoke('site-info',id),siteChange:(id,origin,key,value)=>invoke('site-change',id,origin,key,value),clearSiteData:(id,origin)=>invoke('site-clear-data',id,origin),taskInfo:()=>invoke('task-info'),taskSuspend:id=>invoke('task-suspend',id),
 downloads:()=>invoke('downloads'),downloadAction:(id,action)=>invoke('download-action',id,action),downloadAsk:v=>invoke('download-ask',v),downloadFolder:()=>invoke('download-folder'),downloadDirectory:()=>invoke('download-directory'),find:(id,text,token,forward,repeat)=>invoke('find',id,text,token,forward,repeat),findStop:id=>invoke('find-stop',id),tabMute:(id,value)=>invoke('tab-mute',id,value),
 passwordStatus:(startup=false)=>invoke('password-status',startup),passwordEnable:v=>invoke('password-enable',v),passwordImport:()=>invoke('password-import'),passwordSave:row=>invoke('password-save',row),passwordEdit:(id,name,pass)=>invoke('password-edit',id,name,pass),passwordRemove:id=>invoke('password-remove',id),passwordFill:()=>invoke('password-fill'),
 nativeTheme:value=>invoke('native-theme',value),restartTheme:value=>invoke('native-theme-restart',value),mediaAction:(id,action)=>invoke('media-action',id,action),focusPage:()=>invoke('focus-page'),
 focusChrome:()=>invoke('focus-chrome'),
 onEvent:(callback)=>{ipcRenderer.on('jelajah:event',(_,data)=>callback(data))}
});

// Only trusted OS file drops on browser chrome (sidebar, toolbar, New Tab).
// Website upload zones inside independent WebContentsViews are never hijacked.
function supportedDrop(e){return e.isTrusted&&[...(e.dataTransfer?.items||[])].some(x=>x.kind==='file')}
window.addEventListener('dragover',e=>{if(supportedDrop(e)){e.preventDefault();e.dataTransfer.dropEffect='copy'}},true);
window.addEventListener('drop',e=>{if(!e.isTrusted||!e.dataTransfer?.files?.length)return;e.preventDefault();const paths=[...e.dataTransfer.files].slice(0,10).map(f=>{try{return webUtils.getPathForFile(f)}catch{return ''}}).filter(Boolean);if(paths.length)ipcRenderer.send('jelajah:file-drop',paths)},true);
