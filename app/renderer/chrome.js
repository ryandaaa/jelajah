
const paths=JelajahLucide.paths;
const I=JelajahLucide.icon;
const E=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const privateMode=window.nativeJelajah.privateMode();
const local={
 tasks:{url:'jelajah://tasks',title:'Task manager',icon:'settings',desc:'Browser processes'},
 downloads:{url:'jelajah://downloads',title:'Downloads',icon:'download',desc:'Download manager'},
 passwords:{url:'jelajah://passwords',title:'Passwords',icon:'key',desc:'Local password vault'},
 extensions:{url:'jelajah://extensions',title:'Extensions',icon:'puzzle',desc:'Extension manager'},
 home:{url:'jelajah://home',title:'New tab',icon:'home',desc:'Home'},
 journal:{url:'jelajah://journal',title:'Notes from the north',icon:'image',desc:'Travel journal'},
 guide:{url:'jelajah://guide',title:'About Jelajah',icon:'book',desc:'About and keyboard shortcuts'},
 library:{url:'jelajah://bookmarks',title:'Bookmarks',icon:'bookmark',desc:'Saved pages'},
 history:{url:'jelajah://history',title:'History',icon:'history',desc:'Browsing history'},
 settings:{url:'jelajah://settings',title:'Settings',icon:'settings',desc:'Browser preferences'},
 mountain:{url:'jelajah://mountain',title:'Among the mountains',icon:'image',desc:'Travel journal'},
 search:{url:'jelajah://search',title:'Search results',icon:'search',desc:'Local search'}
};
function pageRef(kind,query=''){let x=local[kind]||local.home;return {...x,kind,query,...(kind==='search'?{url:'jelajah://search?q='+encodeURIComponent(query),title:'Search: '+query}: {})}}
function makeTab(space,entry=pageRef('home'),pinned=false){return {id:uid(),space,entries:[entry],pos:0,pinned,scroll:{},zoom:null}}
const seed={version:1,theme:'light',spaces:['Personal','Work'],space:'Personal',width:258,collapsed:false,bookmarks:[],history:[],tabs:[],activeBySpace:{}};
seed.tabs=[{...makeTab('Personal',pageRef('home')),id:'home'},{...makeTab('Work',pageRef('home')),id:'work-home'}];seed.activeBySpace={Personal:'home',Work:'work-home'};if(privateMode){seed.theme='dark';seed.wash='plain';seed.spaces=['Private'];seed.space='Private';seed.tabs=[{...makeTab('Private',pageRef('home')),id:'home'}];seed.activeBySpace={Private:'home'}}
let state=structuredClone(seed),restoredSession=false,uncleanSession=false,sessionAuthority=false;
if(!privateMode)try{
 const b=window.nativeJelajah.sessionRead();uncleanSession=!!b?.unclean;sessionAuthority=!!b?.authoritative;if(sessionAuthority)try{localStorage.removeItem('jelajah.native.v1')}catch{}
 // Migrate the legacy renderer copy once; after that it can never override
 // the authoritative disk recovery copies (including after a crash).
 if(!sessionAuthority){const saved=JSON.parse(localStorage.getItem('jelajah.native.v1')||'null');if(saved?.version===1&&Array.isArray(saved.tabs)&&saved.tabs.length){state=saved;restoredSession=true}}
 if(b?.state?.version===1&&Array.isArray(b.state.tabs)&&b.state.tabs.length&&(sessionAuthority||!restoredSession||(b.state.savedAt||0)>=(state.savedAt||0))){state=b.state;restoredSession=true}
}catch{}
state.toolbarAutoHide=state.toolbarAutoHide===true;
const pageZoomSteps=[.5,.67,.8,.9,1,1.1,1.25,1.5,1.75,2,2.5];
if(!pageZoomSteps.includes(state.defaultPageZoom)){state.defaultPageZoom=1;for(const t of [...state.tabs,...(Array.isArray(state.closedTabs)?state.closedTabs:[]).map(r=>r?.tab).filter(Boolean)])if(t.zoom===1)t.zoom=null}
function defaultZoom(t){return current(t)?.kind==='external'?state.defaultPageZoom:1}
function setDefaultPageZoom(n){if(!pageZoomSteps.includes(n))return;state.defaultPageZoom=n;save();for(const t of state.tabs)if(current(t)?.kind==='external'&&t.zoom==null)window.nativeJelajah.zoom(t.id,n).catch(()=>{});if(current().kind==='settings')renderPage(true)}
function pageZoomChoice(){return '<label class="setting-row"><span>Default page zoom</span><select data-default-page-zoom aria-label="Default page zoom">'+pageZoomSteps.map(n=>'<option value="'+n+'" '+(n===state.defaultPageZoom?'selected':'')+'>'+Math.round(n*100)+'%</option>').join('')+'</select></label>'}

const Nav=JelajahNavigation;
state.searchEngines=Nav.engines(state.searchEngines);if(!state.searchEngines.some(x=>x.alias===state.defaultSearchEngine))state.defaultSearchEngine=state.searchEngines[0].alias;
state.homepage=Nav.safeHttp(state.homepage)||'';state.newTabHomepage=state.newTabHomepage===true;
let historyFrom='',historyTo='',readerSessions=new Map(),engineEdit=null;
let zenMode=false,fullscreenMode=false,mediaSeekBusy=false,mediaSeekTimer=null,downloadSoundAudio=null;
state.downloadSound=state.downloadSound===true;
function toolbarHidden(){return zenMode||state.toolbarAutoHide}
function toggleZen(){closeMenus();zenMode=!zenMode;render(false);toast(zenMode?'Zen mode · Ctrl+Shift+F11 to exit':'Zen mode off.')}
function toggleFullscreen(){window.nativeJelajah.fullscreen().then(v=>{if(v?.ok){fullscreenMode=v.fullscreen;toast(v.fullscreen?'Fullscreen · F11 to exit':'Fullscreen off.')}}).catch(()=>toast('Fullscreen unavailable.'))}
function devTools(){if(!['external','local-file'].includes(current().kind)){toast('Open a website or local file first.');return}closeMenus();window.nativeJelajah.devTools(active().id).then(v=>{if(!v)toast('Developer tools unavailable.')}).catch(()=>toast('Developer tools unavailable.'))}
function addLocalFile(value){if(!canAddTab())return;if(!value||typeof value.token!=='string'||typeof value.url!=='string'||typeof value.title!=='string')return;remember();const t=makeTab(state.space,{kind:'local-file',url:value.url,title:value.title,icon:downloadIcon(value.title),token:value.token});state.tabs.push(t);state.activeBySpace[state.space]=t.id;save();closeMenus();render(true)}
function stateForDisk(){
 if(!state.tabs.some(t=>t.entries.some(e=>e.kind==='local-file'))&&!state.closedTabs.some(r=>r.tab.entries.some(e=>e.kind==='local-file')))return state;
 const copy=structuredClone(state);
 for(const t of copy.tabs){if(t.entries.some(e=>e.kind==='local-file')){t.entries=t.entries.map(e=>e.kind==='local-file'?pageRef('home'):e);delete t.customTitle}}
 copy.closedTabs=copy.closedTabs.filter(r=>!r.tab.entries.some(e=>e.kind==='local-file'));return copy
}
function addressValue(e=current()){return e.kind==='home'?'':e.kind==='local-file'?'File: '+e.title:e.url}
function playDownloadSound(){if(!state.downloadSound)return Promise.resolve(false);try{downloadSoundAudio=downloadSoundAudio||new Audio('assets/audio/download-complete.wav');downloadSoundAudio.currentTime=0;return downloadSoundAudio.play().then(()=>true,()=>false)}catch{return Promise.resolve(false)}}
function mediaSeek(id,position){clearTimeout(mediaSeekTimer);mediaSeekBusy=false;window.nativeJelajah.mediaSeek(id,Number(position)).then(ok=>{if(!ok)toast('This position cannot be sought.');refreshMedia()}).catch(()=>toast('Seek unavailable.'))}
function seekStart(){mediaSeekBusy=true;clearTimeout(mediaSeekTimer);mediaSeekTimer=setTimeout(()=>{mediaSeekBusy=false;refreshMedia()},3000)}
function mediaTime(v){const n=Math.floor(Math.max(0,Number(v)||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')}
let failedTabs=new Map(),taskState={rows:[],processes:0,totalKB:0},downloadQuery='';
function errorCard(id){const t=state.tabs.find(t=>t.id===id),r=failedTabs.get(id),d=String(r?.description||'Load failed'),crashed=d.startsWith('Renderer stopped:'),offline=/ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED/.test(d),title=crashed?'Well, that was embarrassing.':offline?'The internet left the chat.':d.includes('ERR_NAME_NOT_RESOLVED')?'Who?':"That page didn't make it.";
 return '<div class="native-error-card" role="status"><h2>'+E(title)+'</h2><p>'+E(crashed?'The website renderer stopped.':offline?'You appear to be offline.':'This website could not be loaded.')+'</p><small>'+E(d)+'</small><button class="primary" data-retry-tab="'+E(id)+'">'+I('reload')+' '+(crashed?'Reload':'Retry')+'</button></div>'
}
function retryError(id=active().id){const t=state.tabs.find(t=>t.id===id);if(!t||!failedTabs.has(id))return;failedTabs.delete(id);clearReader(id);state.space=t.space;state.activeBySpace[t.space]=id;save();render(true)}
function tasksMarkup(){
 const live=new Map(taskState.rows.map(r=>[r.id,r])),counts=new Map();
 for(const r of taskState.rows)if(r.pid)counts.set(r.pid,(counts.get(r.pid)||0)+1);
 const rows=state.tabs.filter(t=>['external','local-file'].includes(current(t).kind)).map(t=>{
  const r=live.get(t.id),status=r?.sleeping?'Suspended':r?.failed?'Crashed':r?.playing?'Playing':r?.dirty?'Edited':r?.visible?'Visible':r?'Background':'Not loaded',shared=r?.pid&&counts.get(r.pid)>1;
  const ram=r&&Number.isFinite(r.ramKB)?Math.round(r.ramKB/1024)+' MiB'+(shared?' shared':''):'—';
  return '<div class="task-row"><button class="task-open" data-tab="'+E(t.id)+'">'+iconFor(current(t))+'<span><strong>'+E(tabTitle(t))+'</strong><small>'+E(t.space)+' · '+E(status)+'</small></span></button><span class="task-memory">'+E(ram)+'</span><span class="task-actions"><button class="secondary" data-task-suspend="'+E(t.id)+'" '+(r?.canSuspend?'':'disabled')+'>Suspend</button><button class="ico" data-task-close="'+E(t.id)+'" '+(t.pinned?'disabled':'')+' aria-label="Close '+E(tabTitle(t))+'" title="Close tab">'+I('close')+'</button></span></div>'
 }).join('')||'<p class="empty">No website renderers.</p>';
 return '<section class="content-page bento-page utility-page tasks-page"><h1>Task manager</h1><div class="task-summary"><span>'+taskState.processes+' processes · '+Math.round(taskState.totalKB/1024)+' MiB working set (approx.)</span><button class="secondary" data-action="task-refresh">'+I('reload')+' Refresh</button></div><div class="bento-card task-list">'+rows+'</div><p class="blocker-detail">Working set is not PSS. Shared renderer memory is shown for each member, not a per-tab allocation. Suspend reloads the website later; protected tabs are kept. Close terminates the tab gracefully.</p></section>'
}
function loadTasks(){window.nativeJelajah.taskInfo().then(v=>{if(v&&Array.isArray(v.rows))taskState=v;if(current().kind==='tasks')$('page').innerHTML=tasksMarkup()}).catch(()=>toast('Task information unavailable.'))}
function suspendTask(id){window.nativeJelajah.taskSuspend(id).then(v=>{toast(v.message);loadTasks()}).catch(()=>toast('Renderer kept active.'))}
async function closeTask(id){const t=state.tabs.find(t=>t.id===id);if(!t||t.pinned)return;try{const r=await window.nativeJelajah.bulkClose([id],'selected');if(r.cancelled)return;for(const key of r.closed||[])closeTab(key,false,false);save();render(true);loadTasks();toast(r.closed?.length?'Tab closed.':'Protected tab kept.')}catch{toast('Could not close tab.')}}

const readerFor=()=>readerSessions.get(active().id);
function searchEntry(value){const e=Nav.search(value,state.searchEngines,state.defaultSearchEngine);return {kind:'external',url:e.url,title:'Search '+e.query,icon:'search',desc:e.name}}
function openHome(){navigate(state.homepage?normalize(state.homepage):pageRef('home'))}
function newPrivateWindow(){closeMenus();window.nativeJelajah.newPrivateWindow().then(v=>toast(v.message)).catch(()=>toast('Could not start private window.'))}
function newBrowserTab(){addTab(state.newTabHomepage&&state.homepage?normalize(state.homepage):pageRef('home'))}
function searchSettings(){
 const options=state.searchEngines.map(x=>'<option value="'+E(x.alias)+'" '+(state.defaultSearchEngine===x.alias?'selected':'')+'>'+E(x.name)+'</option>').join('');
 const rows=state.searchEngines.map(x=>'<div class="search-engine-row"><span><strong>'+E(x.name)+'</strong><small>'+E(x.alias)+' · '+E(x.template)+'</small></span><button class="ico" data-engine-edit="'+E(x.alias)+'" title="Edit search engine" aria-label="Edit '+E(x.name)+'">'+I('edit')+'</button><button class="ico" data-engine-remove="'+E(x.alias)+'" '+(state.searchEngines.length<2?'disabled':'')+' title="Remove search engine" aria-label="Remove '+E(x.name)+'">'+I('trash')+'</button></div>').join('');
 const selected=engineEdit&&state.searchEngines.find(x=>x.alias===engineEdit);
 const form=engineEdit?'<form class="engine-form" data-form="search-engine"><input name="name" maxlength="40" required placeholder="Search engine name" aria-label="Name" value="'+E(selected?.name||'')+'"><input name="alias" maxlength="16" required placeholder="Shortcut, e.g. gh" aria-label="Search shortcut" value="'+E(selected?.alias||'')+'"><input name="template" maxlength="1000" required placeholder="https://example.com/search?q=%s" aria-label="Search URL template" value="'+E(selected?.template||'')+'"><div class="controls"><button type="button" class="secondary" data-action="engine-cancel">Cancel</button><button type="submit" class="primary">Save</button></div></form>':'';
 return bento('Search','<label class="setting-row"><span>Default search engine</span><select data-default-engine aria-label="Default search engine">'+options+'</select></label>'+rows+'<button class="text-link" data-action="engine-add">'+I('plus')+' Add search engine</button>'+form+'<p class="blocker-detail">Type a shortcut followed by a space and your search. Use %s once in a custom HTTPS template.</p>')+bento('Homepage','<form class="engine-form" data-form="homepage"><label for="homepage-url">Homepage URL</label><input type="url" name="homepage" id="homepage-url" value="'+E(state.homepage)+'" placeholder="https://example.com"><div class="controls"><button type="submit" class="primary">Save</button></div></form><button class="setting-row" role="switch" data-action="homepage-newtab" aria-checked="'+state.newTabHomepage+'"><span>Open homepage in new tabs</span><span class="spacer"></span><span class="switch-track"></span></button><p class="blocker-detail">New Tab stays unchanged unless this option is on. Open homepage from the command palette.</p>')
}
function refreshSearchSettings(){if(current().kind==='settings')$('page').innerHTML=settings()}
function saveEngine(form){const e=Nav.engine({name:form.elements.name.value,alias:form.elements.alias.value,template:form.elements.template.value});if(!e||state.searchEngines.some(x=>x.alias===e.alias&&x.alias!==engineEdit)){toast('Use a unique shortcut and one %s in an HTTPS URL.');return}const old=engineEdit,idx=state.searchEngines.findIndex(x=>x.alias===old);if(idx<0)state.searchEngines.push(e);else state.searchEngines[idx]=e;if(state.defaultSearchEngine===old)state.defaultSearchEngine=e.alias;engineEdit=null;save();refreshSearchSettings()}
function removeEngine(alias){if(state.searchEngines.length<2)return;state.searchEngines=state.searchEngines.filter(x=>x.alias!==alias);if(state.defaultSearchEngine===alias)state.defaultSearchEngine=state.searchEngines[0].alias;engineEdit=null;save();refreshSearchSettings()}
function saveHomepage(value){const v=value.trim(),u=Nav.safeHttp(v);if(v&&!u){toast('Use an HTTP or HTTPS URL.');return}state.homepage=u||'';save();refreshSearchSettings();toast('Homepage saved.')}
function clearReader(id=active().id){readerSessions.delete(id)}
function readerMarkup(r){return '<article class="reader-content"><div class="reader-toolbar"><button class="text-link" data-action="reader-exit">'+I('back')+' Original page</button><span>'+E(siteDomain(current()))+'</span></div><h1>'+E(r.title)+'</h1>'+r.blocks.map(b=>{if(b.kind==='h1'&&b.text===r.title)return '';const tag=b.kind==='li'?'p':b.kind;return '<'+tag+'>'+E(b.text)+'</'+tag+'>'}).join('')+'</article>'}
async function openReader(){
 if(current().kind!=='external'){toast('Reader mode requires a website.');return}
 if(readerFor()){clearReader();render(true);return}
 const id=active().id,url=current().url;closeMenus();try{const r=await window.nativeJelajah.reader(id);if(active().id!==id||current().url!==url)return;if(!r){toast('No readable article found on this page.');return}readerSessions.set(id,{...r,url});render(true)}catch{toast('Reader mode unavailable.')}
}
function siteTool(action,id=active().id){const tab=state.tabs.find(t=>t.id===id);const entry=tab&&current(tab);if(!entry||entry.kind!=='external'){toast('Open a website first.');return}closeMenus();
 if(action==='clean-url'){const value=Nav.cleanURL(entry.url);if(value)window.nativeJelajah.copy(value).then(()=>toast(value===entry.url?'Address copied. No known trackers removed.':'Clean address copied.'));return}
 if(action==='external-browser'){window.nativeJelajah.externalBrowser(entry.url).then(r=>toast(r.message)).catch(()=>toast('Could not open the external browser.'));return}
 if(readerFor()){toast('Return to the original website first.');return}
 const fn={print:'printPage',pdf:'savePDF',screenshot:'capturePane',pip:'pictureInPicture'}[action];if(fn)window.nativeJelajah[fn](id).then(r=>toast(r.message)).catch(()=>toast('This action could not be completed.'))
}
function browserAction(a){
 if(a==='zen'){toggleZen();return true}if(a==='fullscreen'){toggleFullscreen();return true}if(a==='devtools'){devTools();return true}if(a==='download-sound'){state.downloadSound=!state.downloadSound;save();if(state.downloadSound)playDownloadSound();if(current().kind==='downloads')$('page').innerHTML=downloadsPage();return true}
 if(a==='private-window'){newPrivateWindow();return true}
 if(a==='task-refresh'){loadTasks();return true}
 if(a==='download-directory'){window.nativeJelajah.downloadDirectory().then(updateDownloads).catch(()=>toast('Could not choose folder.'));return true}
 if(['clean-url','external-browser','print','pdf','screenshot','pip'].includes(a)){siteTool(a);return true}
 if(a==='reader'){openReader();return true}
 if(a==='reader-exit'){clearReader();render(true);return true}
 if(a==='homepage'){openHome();return true}
 if(a==='engine-add'){engineEdit='new';refreshSearchSettings();return true}
 if(a==='engine-cancel'){engineEdit=null;refreshSearchSettings();return true}
 if(a==='history-clear-all'){window.nativeJelajah.confirmClearHistory().then(ok=>{if(ok)eraseHistory(state.history.map((_,i)=>i))}).catch(()=>toast('Could not clear history.'));return true}
 if(a==='history-clear-dates'){historyFrom=historyTo='';renderPage(true);return true}
 if(a==='homepage-newtab'){state.newTabHomepage=!state.newTabHomepage;save();refreshSearchSettings();return true}
 return false
}
const uiScales=[1,1.1,1.25,1.5];
if(!uiScales.includes(state.uiScale))state.uiScale=1;
function uiScale(){return state.uiScale||1}
function applyScale(){document.documentElement.style.zoom=String(uiScale());document.documentElement.style.setProperty('--interface-scale',String(uiScale()))}
function setUiScale(n){if(!uiScales.includes(n))return;closeMenus();state.uiScale=n;save();applyScale();render(true)}
function scaleChoices(){return '<div class="canvas-label">Interface scale</div><div class="interface-scales" role="group" aria-label="Interface scale">'+uiScales.map(n=>'<button data-ui-scale="'+n+'" aria-pressed="'+(uiScale()===n)+'">'+Math.round(n*100)+'%</button>').join('')+'</div>'}
if(!state.mru||typeof state.mru!=='object'||Array.isArray(state.mru))state.mru={};
state.closedTabs=Array.isArray(state.closedTabs)?state.closedTabs.filter(x=>x&&x.tab&&Array.isArray(x.tab.entries)&&x.tab.entries.length&&typeof x.tab.id==='string').slice(0,30):[];
if(!state.splits||typeof state.splits!=='object'||Array.isArray(state.splits))state.splits={};
// Migrate only built-in labels; preserve browser history, profile, and user-defined spaces.
if(Array.isArray(state.spaces)&&state.spaces.includes('Kerja')&&!state.spaces.includes('Work')){
 state.spaces=state.spaces.map(x=>x==='Kerja'?'Work':x);
 if(state.space==='Kerja')state.space='Work';
 for(const t of state.tabs)if(t.space==='Kerja')t.space='Work';
 if(state.splits?.Kerja){state.splits.Work=state.splits.Kerja;delete state.splits.Kerja}
 if(state.activeBySpace?.Kerja){state.activeBySpace.Work=state.activeBySpace.Kerja;delete state.activeBySpace.Kerja}
}
// A fresh process has no live renderers; sleeping markers belong to the previous process.
for(const t of state.tabs)delete t.sleeping;
for(const entries of [state.history||[],state.bookmarks||[],...state.tabs.map(t=>t.entries||[])]){
 for(let i=0;i<entries.length;i++){let old=entries[i];if(old&&old.kind!=='external'&&local[old.kind])entries[i]={...old,...pageRef(old.kind,old.query||'')}}
}
if(!Array.isArray(state.spaces)||!state.spaces.length)state.spaces=[...new Set(['Personal','Work',...state.tabs.map(t=>t.space)])]; if(!state.spaces.includes(state.space))state.space=state.spaces[0];let workspaceUI={open:false,mode:null,error:''};let shownKey='',menuFor=null,overlayMode=null,nativeDirection=0,nativeMeta=new Map(),extensionRows=[],blockerState={enabled:true,available:false,count:0,aggressive:true,spotifyDesktop:true,whatsappDesktop:true,youtubeBlocked:0,guardErrors:0,allowSites:[]};
const washes=[["plain","Plain",["#f2f3f4","#f2f3f4"],["#1c1c1e","#1c1c1e"],"#2563eb","#60a5fa"],["lavender","Lavender",["#ece6f6","#f2eaf3","#f6efea","#f5f0dc"],["#1d1426","#211320","#22170f"],"#7c5cd6","#a993ff"],["mist","Mist",["#e4ebf6","#ebf0f6","#f1f3f4","#f3f2ed"],["#0e1729","#0f1a28","#121c24"],"#3b6cf6","#6b93ff"],["forest","Forest",["#e4efe6","#ecf2e8","#f3f2e4","#f4f0d9"],["#0b1c10","#121d0e","#1b1c0d"],"#2f8a57","#5cc98a"],["sunset","Sunset",["#e8dcf2","#f0dfec","#f6e5de","#f6e8d2"],["#1b112c","#261125","#2b160d"],"#c2457a","#ec7aa8"],["ocean","Ocean",["#dcecef","#e4eff1","#ecf3ef","#f1f2e9"],["#021c22","#031e20","#0c1e1b"],"#0e8a9a","#4fc8d6"],["apricot","Apricot",["#f4e2d7","#f7e8dd","#f7eee0","#f5f0dc"],["#29130a","#28160a","#24190c"],"#d0642a","#f29a63"]];
if(!washes.some(w=>w[0]===state.wash))state.wash="lavender";
let historyQuery="",historyHost="",bookmarkQuery="";
let loadingTabs=new Map(),loadPhraseTimer,loadingVisibleId=null;
const omniboxFocus=JelajahOmniboxFocus.install(document);let lastAddressPointer=0;
document.addEventListener('pointerdown',e=>{if(e.target.matches?.('[data-omnibox]'))lastAddressPointer=Date.now()},true);
let pinnedOpen=false,pinnedQuery='',autoToolbarOpen=false,toolbarEditing=false;
let hoverOpen=false,hoverTimer,hoverReentryBlocked=false,hoverMenu='',overlayKind='',menuCloseTimer,nativeSuggestTimer=0,nativeSuggestShown=false,suggest={input:null,query:'',items:[],selected:-1},storeInstalling=false;
function save(immediate=false){
 if(privateMode)return true;
 state.savedAt=Math.max(Date.now(),(Number(state.savedAt)||0)+1);
 const json=JSON.stringify(stateForDisk());
 try{
  if(immediate||!sessionAuthority){
   if(!window.nativeJelajah.sessionCommit(json))return false;
   sessionAuthority=true;
   try{localStorage.removeItem('jelajah.native.v1')}catch{}
  }else window.nativeJelajah.sessionWrite(json);
  return true
 }catch{return false}
}
function eraseHistory(indices){
 const drop=new Set(indices),old=state.history;state.history=old.filter((_,i)=>!drop.has(i));
 if(!save(true)){toast('History could not be fully cleared. Please retry.');render(true);return false}
 render(true);toast('History removed.');return true
}

const tabs=()=>state.tabs.filter(t=>t.space===state.space);
function active(){let t=state.tabs.find(t=>t.id===state.activeBySpace[state.space]&&t.space===state.space);if(!t){t=tabs()[0]||makeTab(state.space);if(!state.tabs.includes(t))state.tabs.push(t);state.activeBySpace[state.space]=t.id}return t}
function current(t=active()){return t.entries[t.pos]}
const Tiles=JelajahTiling,TabActions=JelajahTabs;
let focusedTile=null,selectedTabs=new Set(),selectionAnchor=null;
const tabTitle=t=>TabActions.displayTitle(t);
function clearTabSelection(){selectedTabs.clear();selectionAnchor=null}
function selectTabGesture(id,modifier=''){
 if(!modifier){clearTabSelection();selectTab(id);return}
 const ordered=tabs().filter(t=>!t.pinned).map(t=>t.id);
 if(!ordered.includes(id)){clearTabSelection();selectTab(id);return}
 selectedTabs=new Set(TabActions.nextSelection(ordered,[...selectedTabs],selectionAnchor||active().id,id,modifier==='range'));
 if(modifier!=='range')selectionAnchor=id;
 renderChrome();if(hoverOpen)refreshHover(false);
}
function reorderTab(id,target,side){
 const next=TabActions.reorder(state.tabs,id,target,side);if(next===state.tabs)return false;
 state.tabs=next;save();renderChrome();if(hoverOpen)refreshHover(false);return true
}
function focusTile(id=active().id){
 const tree=storedSplit();if(!tree||!Tiles.ids(tree).includes(id))return;
 const restore=focusedTile?.space===state.space&&focusedTile.id===id;
 focusedTile=restore?null:{space:state.space,id};state.activeBySpace[state.space]=id;
 save();closeMenus();render(true);window.nativeJelajah.focusPage().catch(()=>{});
}
function openRenameTab(id){
 const t=state.tabs.find(t=>t.id===id);if(!t)return;closeMenus();menuFor='rename:'+id;
 const html='<form data-form="rename-tab" class="rename-tab-form"><label for="rename-tab-input">Rename tab</label><input id="rename-tab-input" maxlength="120" autocomplete="off" value="'+E(t.customTitle||tabTitle(t))+'" placeholder="Tab title"><div class="controls"><button type="button" class="secondary" data-action="reset-tab-title">Reset</button><button type="submit" class="primary">Save</button></div></form>';
 showContextMenu(html,Math.min((state.width+12)*uiScale(),innerWidth-300*uiScale()),84*uiScale(),310)
}
function applyRename(value,reset=false){const id=menuFor?.startsWith('rename:')?menuFor.slice(7):null;const t=state.tabs.find(x=>x.id===id);closeMenus();if(!t)return;const name=String(value||'').trim().slice(0,120);if(reset||!name)delete t.customTitle;else t.customTitle=name;save();renderChrome()}
async function bulkClose(mode,id=menuFor){
 const t=state.tabs.find(x=>x.id===id&&x.space===state.space)||active();
 const ids=TabActions.closeCandidates(tabs(),t.id,mode,[...selectedTabs]);closeMenus();
 if(!ids.length){toast('No matching unpinned tabs.');return}
 try{const result=await window.nativeJelajah.bulkClose(ids,mode);if(result.cancelled)return;
  for(const key of result.closed||[])closeTab(key,false,false);
  clearTabSelection();save();render(true);
  toast((result.closed?.length||0)+' tabs closed.'+(result.skipped?.length?' '+result.skipped.length+' protected tabs kept.':''));
 }catch{toast('Could not close the selected tabs.')}
}
function moveSelection(space){const ids=[...selectedTabs].filter(id=>tabs().some(t=>t.id===id&&!t.pinned));clearTabSelection();for(const id of ids)moveTabTo(id,space);renderChrome()}
function selectionMenu(){return '<div class="split-menu-label">'+selectedTabs.size+' selected</div>'+menuRow('close','Close selected tabs','bulk-selected')+menuRow('check','Clear selection','clear-tab-selection')+(state.spaces.length>1?'<div class="divider"></div><div class="split-menu-label">Move selected to</div>'+state.spaces.filter(x=>x!==state.space).map(name=>'<button class="menu-row" data-selection-space="'+E(name)+'">'+I('forward')+'<span>'+E(name)+'</span></button>').join(''):'')}
function tabAction(a){
 const id=menuFor;
 if(a==='rename-tab'){openRenameTab(id);return true}
 if(a==='reset-tab-title'){applyRename('',true);return true}
 if(a==='focus-tile'){focusTile(id||active().id);return true}
 if(a==='clear-tab-selection'){clearTabSelection();closeMenus();renderChrome();return true}
 if(['bulk-others','bulk-below','bulk-duplicates','bulk-selected'].includes(a)){bulkClose(a.slice(5),id);return true}
 return false
}
function storedSplit(space=state.space){if(!Object.hasOwn(state.splits,space))return null;let tree=Tiles.migrate(state.splits[space]);if(!Tiles.valid(tree,state.tabs.filter(t=>t.space===space).map(t=>t.id))){delete state.splits[space];return null}state.splits[space]=tree;return tree}
function liveSplit(){const tree=storedSplit(),ids=Tiles.ids(tree);if(readerFor()?.url===current().url)return null;if(focusedTile?.space===state.space&&focusedTile.id===active().id&&ids.includes(focusedTile.id))return null;return tree&&ids.includes(active().id)&&ids.every(id=>current(state.tabs.find(t=>t.id===id))?.kind==='external')?tree:null}
function splitRatio(value,width,axis='x'){return Tiles.ratio(value,width,axis)}
function setSplit(leftId,rightId){focusedTile=null;const l=state.tabs.find(t=>t.id===leftId&&t.space===state.space),r=state.tabs.find(t=>t.id===rightId&&t.space===state.space);if(!l||!r||l.id===r.id||current(l)?.kind!=='external'||current(r)?.kind!=='external'){toast('Split view needs two website tabs.');return}state.splits[state.space]=Tiles.split('x',.5,Tiles.leaf(l.id),Tiles.leaf(r.id));state.activeBySpace[state.space]=l.id;save();closeMenus();render(true)}
function tileInsert(dragged,target,edge){if(dragged===target)return;const d=state.tabs.find(t=>t.id===dragged&&t.space===state.space),t=state.tabs.find(t=>t.id===target&&t.space===state.space);if(!d||!t||current(d)?.kind!=='external'||current(t)?.kind!=='external'){toast('Tiling requires website tabs.');return}
 let tree=liveSplit()||(focusedTile?.space===state.space?storedSplit():null);focusedTile=null;if(!tree||!Tiles.ids(tree).includes(target))tree=Tiles.leaf(target);const next=Tiles.insert(tree,target,dragged,edge);if(!next){toast('Up to six website panes per layout.');return}state.splits[state.space]=next;state.activeBySpace[state.space]=dragged;save();closeMenus();render(true)}
function endSplit(){focusedTile=null;if(!storedSplit())return;delete state.splits[state.space];save();closeMenus();render(true)}
function detachPane(id){focusedTile=null;let tree=storedSplit();if(!tree||!Tiles.ids(tree).includes(id))return;let next=Tiles.remove(tree,id);if(Tiles.ids(next).length<2)delete state.splits[state.space];else state.splits[state.space]=next;save();closeMenus();render(true)}
function focusOtherPane(from=active().id){const currentTree=liveSplit(),tree=currentTree||storedSplit();focusedTile=null;if(!tree)return;const ids=Tiles.ids(tree);if(!ids.includes(from)||!ids.every(id=>current(state.tabs.find(t=>t.id===id))?.kind==='external'))return;const id=ids[(ids.indexOf(from)+1)%ids.length];state.activeBySpace[state.space]=id;save();closeMenus();if(currentTree){renderChrome();shownKey=pageKey()}else render(true);window.nativeJelajah.focusPane(id).catch(()=>{})}
function swapSplit(){const tree=storedSplit(),id=menuFor||active().id;if(!tree||!Tiles.swapSibling(tree,id))return;save();closeMenus();render(true)}
function pickSplit(other){const selected=menuFor;const t=state.tabs.find(x=>x.id===selected);if(!t)return;closeMenus();const tree=storedSplit(),ids=Tiles.ids(tree);if(ids.includes(selected)&&ids.every(id=>current(state.tabs.find(t=>t.id===id))?.kind==='external')){state.activeBySpace[state.space]=selected;tileInsert(other,selected,'right')}else if(ids.includes(other)&&ids.every(id=>current(state.tabs.find(t=>t.id===id))?.kind==='external')){state.activeBySpace[state.space]=other;tileInsert(selected,other,'right')}else setSplit(selected,other)}
function remember(){let t=active();t.scroll[t.pos]=$('page').scrollTop}
function normalize(value){
 let text=value.trim();if(!text)return pageRef('home');
 if(text.startsWith('jelajah://')){let k=text.slice(10).split('?')[0],found=Object.keys(local).find(k1=>local[k1].url==='jelajah://'+k);if(found){if(privateMode&&['passwords','extensions'].includes(found))return pageRef('home');let query=new URLSearchParams(text.split('?')[1]||'').get('q')||'';return pageRef(found,query)}}
 let u=null;try{if(/^https?:\/\//i.test(text))u=new URL(text);else if(/^[^\s]+\.[^\s]+/.test(text))u=new URL('https://'+text)}catch{}
 if(u&&['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)return {kind:'external',url:u.href,title:u.hostname,icon:'globe',desc:u.hostname};
 return searchEntry(text)
}
function rememberHistory(entry,visit=true){if(privateMode||entry.kind!=='external')return;let existing=state.history.find(v=>v.url===entry.url);let item={...existing,...entry};if(visit)item.visitedAt=Date.now();else if(existing?.visitedAt)item.visitedAt=existing.visitedAt;else delete item.visitedAt;
 if(!visit&&!existing)return;if(visit)state.history=[item,...state.history.filter(v=>v.url!==entry.url)].slice(0,80);else state.history=state.history.map(v=>v.url===entry.url?item:v)}
function headlineFor(t=active()){if(typeof t.headline!=='string'||!t.headline||t.headline.length>100){t.headline=JelajahPersonality.select(new Date(),state.tabs.length);save()}return t.headline}
function hydrateEntry(entry){if(entry.kind!=='external')return entry;let known=state.history.find(x=>x.url===entry.url)||state.bookmarks.find(x=>x.url===entry.url);return known?{...entry,title:known.title||entry.title,...(safeFavicon(known)?{favicon:known.favicon}:{})}:entry}
function navigate(entry){clearReader();failedTabs.delete(active().id);entry=hydrateEntry(entry);remember();let t=active();if(current(t).url!==entry.url){t.entries=t.entries.slice(0,t.pos+1);t.entries.push(entry);t.pos=t.entries.length-1;t.scroll[t.pos]=0}rememberHistory(entry);save();closeMenus();render(true)}
function canAddTab(){if(state.tabs.length<JelajahWorkspacePolicy.MAX_TABS)return true;toast('Tab limit reached (300). Close a tab first.');return false}
function addTab(entry=pageRef('home'),space=state.space){if(!canAddTab())return;entry=hydrateEntry(entry);remember();rememberHistory(entry);let t=makeTab(space,entry);state.tabs.push(t);if(entry.kind==='home')headlineFor(t);state.space=space;state.activeBySpace[space]=t.id;save();closeMenus();render(true);if(entry.kind==='home')focusAddress()}
function openInternal(kind){if(privateMode&&['passwords','extensions'].includes(kind)){toast('Unavailable in private browsing.');return}let entry=pageRef(kind);if(['external','local-file'].includes(current().kind)){let existing=tabs().find(t=>current(t).url===entry.url);if(existing)selectTab(existing.id);else addTab(entry)}else navigate(entry)}
function openSaved(entry){if(!entry)return;if(entry.kind==='external')addTab(entry);else openInternal(entry.kind)}
function restoreClosedTab(recordId=null){if(!canAddTab())return;
 while(state.closedTabs.length){
  const index=recordId?state.closedTabs.findIndex(r=>r.tab.id===recordId):0;if(index<0)break;const record=state.closedTabs.splice(index,1)[0],t=record.tab;if(!state.spaces.includes(t.space)||state.tabs.some(x=>x.id===t.id))continue;
  state.tabs.splice(Math.max(0,Math.min(state.tabs.length,record.index||0)),0,t);
  const tree=record.tree,expected=Tiles.remove(tree,t.id),existing=storedSplit(t.space),same=Tiles.ids(expected).length<2?!existing:existing&&JSON.stringify(existing)===JSON.stringify(expected);
  if(tree&&same&&Tiles.valid(tree,state.tabs.filter(x=>x.space===t.space).map(x=>x.id))&&Tiles.ids(tree).every(id=>current(state.tabs.find(x=>x.id===id))?.kind==='external'))state.splits[t.space]=tree;
  state.space=t.space;state.activeBySpace[t.space]=t.id;save();closeMenus();render(true);return
 }save();toast('No recently closed tabs.')
}
function currentZoom(t=active()){let z=Number(t.zoom);return z>=.5&&z<=2.5?z:defaultZoom(t)}
function recordMRU(id){const list=Array.isArray(state.mru[state.space])?state.mru[state.space]:[];if(list[0]===id)return;state.mru[state.space]=[id,...list.filter(x=>x!==id&&state.tabs.some(t=>t.id===x&&t.space===state.space))].slice(0,100);save()}
function endMRU(commit=true,chosen=null){
 const cycle=mruCycle;if(!cycle)return;clearTimeout(mruTimer);mruTimer=null;mruCycle=null;
 if(overlayKind==='mru'){overlayKind='';window.nativeJelajah.hideOverlay(false).catch(()=>{})}
 const id=chosen||cycle.ordered[cycle.index];
 if(commit&&cycle.space===state.space&&tabs().some(t=>t.id===id)){mruCycling=true;try{selectTab(id)}finally{mruCycling=false};requestAnimationFrame(()=>window.nativeJelajah.focusPage().catch(()=>{}))}
}
function refreshMRU(){
 const cycle=mruCycle;if(!cycle)return;const z=uiScale(),cols=innerWidth/z<660?2:3,per=cols*2,offset=Math.floor(cycle.index/per)*per;
 const visible=cycle.ordered.slice(offset,offset+per).map(id=>state.tabs.find(t=>t.id===id)).filter(Boolean),rows=Math.ceil(visible.length/cols);
 const width=Math.min(630*z,innerWidth-32*z),height=(50+rows*92+38)*z,top=browserRect($('shell')).y,y=Math.max(top+8*z,top+(innerHeight-top-height)/2);
 const markup='<section class="mru-panel" role="dialog" aria-label="Recent tabs"><header><strong>Recent tabs</strong><span>'+E(cycle.index+1)+' / '+E(cycle.ordered.length)+'</span></header><div class="mru-grid" style="--mru-cols:'+cols+'">'+visible.map(t=>{const e=current(t),selected=t.id===cycle.ordered[cycle.index];return '<button class="mru-item'+(selected?' selected':'')+'" data-action="mru-select" data-tab="'+E(t.id)+'" aria-pressed="'+selected+'"><span class="mru-icon">'+iconFor(e)+'</span><strong>'+E(tabTitle(t))+'</strong><small>'+E(e.kind==='external'?(e.desc||'Website'):'Jelajah')+'</small></button>'}).join('')+'</div><footer><span><kbd>Ctrl</kbd> <kbd>Tab</kbd> to switch</span><span>Release Ctrl or wait to open</span></footer></section>';
 overlayKind='mru';window.nativeJelajah.overlay({mode:'mru',html:markup,theme:state.theme,wash:state.wash,uiScale:z,x:(innerWidth-width)/2,y,width,height}).catch(()=>{endMRU(false)})
}
function cycleMRU(direction=1){
 const ids=tabs().map(t=>t.id);if(ids.length<2)return;
 if(!mruCycle||mruCycle.space!==state.space){closeMenus();const ordered=[...new Set([active().id,...(Array.isArray(state.mru[state.space])?state.mru[state.space]:[]),...ids])].filter(x=>ids.includes(x));mruCycle={space:state.space,ordered,index:0}}
 mruCycle.index=(mruCycle.index+direction+mruCycle.ordered.length)%mruCycle.ordered.length;refreshMRU();clearTimeout(mruTimer);mruTimer=setTimeout(()=>endMRU(true),1500)
}
function moveTabTo(id,space){const t=state.tabs.find(x=>x.id===id);if(!t||space===t.space||!state.spaces.includes(space))return;const from=t.space;if(state.tabs.filter(x=>x.space===from).length===1&&!canAddTab())return;const tree=storedSplit(from);if(tree&&Tiles.ids(tree).includes(id)){const next=Tiles.remove(tree,id);if(Tiles.ids(next).length>=2)state.splits[from]=next;else delete state.splits[from]}
 t.space=space;if(state.activeBySpace[from]===id){let replacement=state.tabs.find(x=>x.space===from);if(!replacement){replacement=makeTab(from);state.tabs.push(replacement)}state.activeBySpace[from]=replacement.id}
 if(!state.activeBySpace[space])state.activeBySpace[space]=id;state.mru[from]=(state.mru[from]||[]).filter(x=>x!==id);state.mru[space]=[id,...(state.mru[space]||[]).filter(x=>x!==id)];save();closeMenus();render(true);toast('Moved to '+space+'.')
}
function openLinkInSplit(id,url){if(!canAddTab())return;const src=state.tabs.find(t=>t.id===id&&t.space===state.space);if(!src||current(src)?.kind!=='external')return;const entry=normalize(url);if(entry.kind!=='external')return;
 const tree=storedSplit(),member=tree&&Tiles.ids(tree).includes(id)&&Tiles.ids(tree).every(k=>current(state.tabs.find(t=>t.id===k))?.kind==='external');
 if(member&&Tiles.ids(tree).length>=Tiles.MAX){toast('Up to six panes per layout.');return}
 const t=makeTab(src.space,hydrateEntry(entry));state.tabs.push(t);rememberHistory(entry);state.splits[src.space]=member?Tiles.insert(tree,id,t.id,'right'):Tiles.split('x',.5,Tiles.leaf(id),Tiles.leaf(t.id));state.activeBySpace[src.space]=t.id;save();closeMenus();render(true)
}
function pasteGo(){closeMenus();window.nativeJelajah.readClipboard().then(value=>{if(typeof value==='string'&&value.trim())navigate(normalize(value.trim()))}).catch(()=>{})}
function addressContextMarkup(){return menuRow('copy','Paste & Go / Search','paste-go')+menuRow('copy','Copy address','copy-address-context')+menuRow('copy','Copy clean URL','clean-url')+menuRow('globe','Open in default browser','external-browser')+menuRow('search','Focus address','focus-address')}
function changeZoom(delta,reset=false,t=active()){let steps=pageZoomSteps,z=currentZoom(t);t.zoom=reset?null:delta>0?(steps.find(v=>v>z+.001)||2.5):([...steps].reverse().find(v=>v<z-.001)||.5);const factor=currentZoom(t);save();if(['external','local-file'].includes(current(t).kind))window.nativeJelajah.zoom(t.id,factor).catch(()=>{});else if(t.id===active().id)$('page').style.zoom=String(factor);renderChrome();if(hoverOpen)refreshHover();toast('Zoom '+Math.round(factor*100)+'%')}
function zoomControls(t=active()){let z=Math.round(currentZoom(t)*100)+'%';return '<div class="zoom-row">'+ico('minus','Zoom out','zoom-out')+'<span>'+z+'</span>'+ico('plus','Zoom in','zoom-in')+'<button class="ico" data-action="zoom-reset" title="Reset zoom" aria-label="Reset zoom">'+I('reload')+'</button></div>'}
function safeFavicon(e){return typeof e?.favicon==='string'&&/^data:image\/(png|x-icon);base64,[A-Za-z0-9+/=]+$/.test(e.favicon)&&e.favicon.length<50000?e.favicon:null}
function iconFor(e){let f=safeFavicon(e);return f?'<img alt="" draggable="false" src="'+f+'">':I(paths[e?.icon]?e.icon:'globe')}
function storeId(value){try{let u=new URL(value);if(u.protocol!=='https:'||!['chromewebstore.google.com','chrome.google.com'].includes(u.hostname)||u.username||u.password)return null;return u.pathname.match(/^(?:\/webstore)?\/detail\/(?:[^/]+\/)?([a-p]{32})\/?$/)?.[1]||null}catch{return null}}
function installStore(value){if(storeInstalling)return;storeInstalling=true;toast('Downloading from the Chrome Web Store…');window.nativeJelajah.installStore(value).then(rows=>{extensionRows=rows;if(current().kind==='extensions')$('page').innerHTML=extensionsPage();else toast('Check Extensions for the result.')}).catch(e=>toast(e.message||'Installation failed.')).finally(()=>{storeInstalling=false})}
let mruCycle=null,mruCycling=false,mruTimer=null;
function selectTab(id){if(!mruCycling)endMRU(false);if(focusedTile?.id!==id)focusedTile=null;clearTabSelection();let t=state.tabs.find(t=>t.id===id);if(!t)return;remember();state.space=t.space;state.activeBySpace[t.space]=id;save();closeMenus();render(true)}
function closeTab(id,closeNative=true,renderNow=true){clearReader(id);failedTabs.delete(id);loadingTabs.delete(id);if(closeNative)window.nativeJelajah.close(id).catch(()=>{});selectedTabs.delete(id);if(focusedTile?.id===id)focusedTile=null;let t=state.tabs.find(t=>t.id===id);if(!t)return;let old=tabs(),idx=old.findIndex(x=>x.id===id);if(active().id===id)remember();let pair=storedSplit(t.space);state.closedTabs.unshift({tab:structuredClone(t),index:state.tabs.indexOf(t),tree:pair?structuredClone(pair):null});state.closedTabs=state.closedTabs.slice(0,30);nativeMeta.delete(id);audioMeta.delete(id);let members=Tiles.ids(pair),partner=members.includes(id)?members.find(x=>x!==id):null;if(partner){let next=Tiles.remove(pair,id);if(Tiles.ids(next).length<2)delete state.splits[t.space];else state.splits[t.space]=next;}state.tabs=state.tabs.filter(x=>x.id!==id);if(state.activeBySpace[t.space]===id){let left=state.tabs.filter(x=>x.space===t.space),n=left.find(x=>x.id===partner)||left[Math.max(0,Math.min(idx,left.length-1))]||makeTab(t.space);if(!state.tabs.includes(n))state.tabs.push(n);state.activeBySpace[t.space]=n.id}if(renderNow){save();render(true);if(overlayMode==='tabs')renderOverlay()}}
function changeSpace(s){if(!state.spaces.includes(s)||s===state.space)return;clearTabSelection();focusedTile=null;remember();state.space=s;workspaceUI={open:false,mode:null,error:''};active();save();render(true);if(overlayMode==='tabs')renderOverlay()}
function back(n){clearReader();hideSuggestions();let t=active();if(t.pos+n<0||t.pos+n>=t.entries.length)return;remember();t.pos+=n;nativeDirection=n;save();render(true)}
function togglePin(id){let t=state.tabs.find(x=>x.id===id);if(t){t.pinned=!t.pinned;window.nativeJelajah.tabPin(id,t.pinned).catch(()=>{});save();render(false);if(overlayMode==='tabs')renderOverlay()}}
function isBook(entry=current()){return state.bookmarks.some(x=>x.url===entry.url)}
function toggleBookmark(){if(privateMode){toast('Bookmarks are not saved in private browsing.');return}let e=current();if(e.kind==='home'||e.kind==='local-file')return;let saved=isBook(e);state.bookmarks=saved?state.bookmarks.filter(x=>x.url!==e.url):[e,...state.bookmarks];save();render(false);toast(saved?'We never liked it anyway.':'Future you will ignore this.')}
const ico=(i,label,action,disabled=false)=>'<button type="button" class="ico" data-action="'+action+'" aria-label="'+label+'" title="'+label+'" '+(action==='bookmark'?'aria-pressed="'+isBook()+'" ':'')+(disabled?'disabled':'')+'>'+I(i)+'</button>';
const addr=(id)=>'<form class="address" data-form="address">'+(current().kind==='external'?'<button type="button" class="address-icon site-trigger" data-action="site-controls" aria-label="Site controls" title="Site controls">'+iconFor(current())+'</button>':'<span class="address-icon">'+iconFor(current())+'</span>')+'<input id="'+id+'" data-omnibox="true" aria-label="Address or search" aria-autocomplete="both" aria-expanded="false" type="text" inputmode="url" autocomplete="off" spellcheck="false" value="'+E(addressValue())+'" placeholder="Search or enter a URL">'+(storeId(current().url)?'<button type="button" class="store-install" data-action="install-store-current" title="Install from Chrome Web Store">Install</button>':'')+ico('reload','Reload','reload')+'</form>';
const audioMeta=new Map();
function hasAudio(t){return !!(t.muted||audioMeta.get(t.id)?.audible)}
function audioButton(t){return hasAudio(t)?'<button class="tab-audio" data-audio-tab="'+E(t.id)+'" aria-label="'+(t.muted?'Unmute tab':'Mute tab')+'" title="'+(t.muted?'Unmute tab':'Mute tab')+'">'+I(t.muted?'muted':'volume')+'</button>':''}
function patchAudio(t){
 for(const btn of document.querySelectorAll('.tab-row [data-tab]'))if(btn.dataset.tab===t.id){const row=btn.closest('.tab-row');row.classList.toggle('has-audio',hasAudio(t));const old=row.querySelector('.tab-audio'),html=audioButton(t);if(old){if(html)old.outerHTML=html;else old.remove()}else if(html)row.insertAdjacentHTML('beforeend',html)}
 if(pinnedOpen)refreshPinned(false);if(hoverOpen&&!findOpen&&!commandOpen)refreshHover()
}
function toggleTabMute(id){const t=state.tabs.find(x=>x.id===id);if(!t)return;t.muted=!t.muted;save();patchAudio(t);window.nativeJelajah.tabMute(id,t.muted).catch(()=>{})}
function tabRow(t){let e=current(t),p=storedSplit(),title=tabTitle(t);return '<div class="tab-row '+(t.id===active().id?'active':'')+(p&&Tiles.ids(p).includes(t.id)?' split-member':'')+(hasAudio(t)?' has-audio':'')+(t.sleeping?' sleeping':'')+(selectedTabs.has(t.id)?' multi-selected':'')+'"><button class="tab-select" data-tab="'+t.id+'" aria-pressed="'+selectedTabs.has(t.id)+'" aria-current="'+(t.id===active().id?'page':'false')+'" title="'+E(title)+'"><span class="tab-icon">'+iconFor(e)+'</span><strong>'+E(title)+'</strong></button><button class="row-action" data-tab-menu="'+t.id+'" aria-label="Options for '+E(title)+'" title="Tab options">'+I('more')+'</button><button class="row-action" data-close-tab="'+t.id+'" aria-label="Close '+E(title)+'" title="Close tab">'+I('close')+'</button>'+audioButton(t)+'</div>'}
function tabList(includeNew=true){const rest=tabs().filter(t=>!t.pinned);return rest.map(tabRow).join('')+(includeNew?'<button class="newtab" data-action="new">'+I('plus')+'<span>New tab</span></button>':'')}
function pinnedResults(){
 const q=pinnedQuery.trim().toLowerCase(),list=tabs().filter(t=>t.pinned&&(!q||[tabTitle(t),current(t).title,current(t).url].some(v=>String(v||'').toLowerCase().includes(q))));
 return list.length?list.map(t=>{const e=current(t);return '<div class="pinned-row '+(t.id===active().id?'active':'')+'"><button class="tab-select" data-tab="'+E(t.id)+'" title="'+E(tabTitle(t))+'"><span class="tab-icon">'+iconFor(e)+'</span><strong>'+E(tabTitle(t))+'</strong></button>'+audioButton(t).replace('class="tab-audio"','class="ico pinned-audio"')+'<button class="row-action" data-unpin-tab="'+E(t.id)+'" aria-label="Unpin '+E(tabTitle(t))+'" title="Unpin">'+I('pin')+'</button><button class="row-action" data-close-tab="'+E(t.id)+'" aria-label="Close '+E(tabTitle(t))+'" title="Close tab">'+I('close')+'</button></div>'}).join(''):'<div class="pinned-empty">'+(q?'No pinned tabs match.':'No pinned tabs yet.')+'</div>';
}
function pinnedPopover(){return '<div class="pinned-popover" role="dialog" aria-label="Pinned tabs"><div class="pinned-search">'+I('search')+'<input id="pinned-query" data-pinned-filter aria-label="Search pinned tabs" autocomplete="off" spellcheck="false" value="'+E(pinnedQuery)+'" placeholder="Search pinned tabs"></div><div class="pinned-results">'+pinnedResults()+'</div></div>'}
function pinnedRegion(expanded){return '<div class="pinned-region"><button class="pinned-trigger '+(active().pinned?'active':'')+'" data-action="pinned-popover" aria-label="Pinned tabs" aria-expanded="'+(pinnedOpen&&expanded)+'" title="Pinned tabs"><span class="tab-icon">'+I('pin')+'</span><strong>Pinned</strong>'+I('forward')+'</button>'+(pinnedOpen&&expanded?pinnedPopover():'')+'</div>'}
function refreshPinned(focus=false){
 if(state.collapsed){if(pinnedOpen&&!hoverOpen){closeAutoToolbar();hideSuggestions();closeMenu();hoverOpen=true;hoverReentryBlocked=false;hoverMenu=''} if(hoverOpen)refreshHover(focus,focus);return}
 const region=$('sidebar').querySelector('.pinned-region');if(!region)return;
 region.querySelector('[data-action=pinned-popover]').setAttribute('aria-expanded',String(pinnedOpen));
 region.querySelector('.pinned-popover')?.remove();
 if(pinnedOpen){region.insertAdjacentHTML('beforeend',pinnedPopover());if(focus)region.querySelector('input')?.focus()}
}
function togglePinnedPopover(){pinnedOpen=!pinnedOpen;pinnedQuery='';refreshPinned(pinnedOpen)}
function closePinned(){if(!pinnedOpen)return;pinnedOpen=false;pinnedQuery='';$('sidebar').querySelector('.pinned-popover')?.remove();$('sidebar').querySelector('[data-action=pinned-popover]')?.setAttribute('aria-expanded','false')}
function unpinFromPopover(id){let t=state.tabs.find(x=>x.id===id);if(!t||!t.pinned)return;t.pinned=false;window.nativeJelajah.tabPin(id,false).catch(()=>{});save();render(false);if(hoverOpen)refreshHover(false)}
function spaces(){
 let dots=state.spaces.map(name=>'<button class="space-dot '+(state.space===name?'active':'')+'" data-space="'+E(name)+'" aria-label="Space '+E(name)+'" aria-pressed="'+(name===state.space)+'" title="'+E(name)+'"></button>').join('');
 let manager=workspaceUI.open?'<div class="space-manager">'+(workspaceUI.mode?spaceForm():state.spaces.map(name=>'<button class="name-row '+(state.space===name?'active':'')+'" data-space="'+E(name)+'"><span>'+E(name)+'</span>'+(state.space===name?I('check'):'')+'</button>').join('')+'<div class="divider"></div>'+menuRow('plus','Add space','space-add')+menuRow('edit','Rename space','space-rename')+(state.spaces.length>1?menuRow('trash','Delete space','space-delete'):'') )+'</div>':'';
 return '<div class="space-control">'+manager+'<button class="space-title" data-action="space-menu" aria-expanded="'+workspaceUI.open+'" aria-label="Manage space '+E(state.space)+'"><span>'+E(state.space)+'</span>'+I('forward')+'</button><div class="space-dots" aria-label="Switch spaces">'+dots+'</div></div>'
}
function spaceForm(){
 let mode=workspaceUI.mode;
 if(mode==='delete')return '<div class="space-form"><strong>Delete space '+E(state.space)+'?</strong><p>'+tabs().length+' tabs in this space will close. Global bookmarks and history will be kept.</p><div class="controls"><button class="secondary" data-action="space-cancel">Cancel</button><button class="secondary space-danger" data-action="space-confirm-delete">Remove</button></div></div>';
 return '<form class="space-form" data-form="space"><label for="space-name-'+(overlayMode==='tabs'?'mobile':'desktop')+'">'+(mode==='add'?'New space name':'Rename space')+'</label><input name="space-name" maxlength="32" required aria-label="Space name" value="'+(mode==='rename'?E(state.space):'')+'" placeholder="e.g. Study"><p class="space-error" role="status">'+E(workspaceUI.error)+'</p><div class="controls"><button class="secondary" data-action="space-cancel" type="button">Cancel</button><button class="primary" type="submit">Save</button></div></form>'
}
function refreshSpaces(focus=false){render(false);if(overlayMode==='tabs')renderOverlay();if(focus){let r=overlayMode==='tabs'?$('overlay'):$('sidebar');r.querySelector('.space-form input')?.focus();r.querySelector('.space-form input')?.select()}}
function validName(name){return name.length>0&&name.length<=32&&JelajahWorkspacePolicy.safeName(name)&&!state.spaces.some(x=>x.toLowerCase()===name.toLowerCase()&&!(workspaceUI.mode==='rename'&&x===state.space))}
function saveSpace(name){let mode=workspaceUI.mode;name=name.trim();if(!validName(name)){workspaceUI.error='Use a unique name of up to 32 characters.';refreshSpaces(true);return}remember();if(mode==='add'){if(state.spaces.length>=JelajahWorkspacePolicy.MAX_SPACES||!canAddTab()){workspaceUI.error='Workspace or tab limit reached (40 workspaces, 300 tabs).';refreshSpaces(true);return}state.spaces.push(name);state.space=name;active()}else if(mode==='rename'){let old=state.space;state.spaces[state.spaces.indexOf(old)]=name;for(let t of state.tabs)if(t.space===old)t.space=name;if(name!==old){state.activeBySpace[name]=state.activeBySpace[old];delete state.activeBySpace[old];if(Object.hasOwn(state.splits,old)){state.splits[name]=state.splits[old];delete state.splits[old]}}state.space=name}workspaceUI={open:false,mode:null,error:''};save();render(true);if(overlayMode==='tabs')renderOverlay()}
function deleteSpace(){if(state.spaces.length<=1)return;let old=state.space,i=state.spaces.indexOf(old);for(let tab of state.tabs.filter(t=>t.space===old))window.nativeJelajah.close(tab.id).catch(()=>{});state.tabs=state.tabs.filter(t=>t.space!==old);state.spaces.splice(i,1);delete state.activeBySpace[old];delete state.splits[old];state.space=state.spaces[Math.min(i,state.spaces.length-1)];active();workspaceUI={open:false,mode:null,error:''};save();render(true);if(overlayMode==='tabs')renderOverlay();toast('Space deleted.')}
function stepSpace(direction){let i=state.spaces.indexOf(state.space),next=state.spaces[i+direction];if(next)changeSpace(next)}
function wireSpacePager(root){for(let dots of root.querySelectorAll('.space-dots')){let x=0,y=0;dots.addEventListener('touchstart',e=>{x=e.touches[0].clientX;y=e.touches[0].clientY},{passive:true});dots.addEventListener('touchend',e=>{let dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y;if(Math.abs(dx)>36&&Math.abs(dx)>Math.abs(dy)*1.3){e.preventDefault();stepSpace(dx<0?1:-1)}},{passive:false});dots.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();stepSpace(e.key==='ArrowLeft'?-1:1)}});let a=dots.querySelector('.active');if(a&&dots.scrollWidth>dots.clientWidth)dots.scrollLeft=a.offsetLeft-dots.offsetLeft-dots.clientWidth/2+a.clientWidth/2}}
let pwStatus={available:false,enabled:false,rows:[],message:'Checking OS keyring…'},pwQuery='',pwEdit=null;
function currentOrigin(){try{const u=new URL(current().url);return u.protocol==='https:'?u.origin:null}catch{return null}}
function passwordButton(){return pwStatus.available&&pwStatus.rows.some(r=>r.origin===currentOrigin())?ico('key','Fill saved login (Ctrl+Shift+L)','password-fill'):''}
function patchPasswordButton(){const n=document.querySelector('#webtoolbar .password-slot');if(n)n.innerHTML=passwordButton()}
function updatePasswords(value){if(value&&Array.isArray(value.rows))pwStatus=value;patchPasswordButton();if(current().kind==='passwords'&&!pwEdit)$('page').innerHTML=passwordPage()}
function loadPasswords(startup=false){window.nativeJelajah.passwordStatus(startup).then(updatePasswords).catch(()=>updatePasswords({available:false,enabled:false,rows:[],message:'OS keyring is unavailable.'}))}
function passwordResults(){if(!pwStatus.available)return '<p class="empty">Connect an unlocked OS keyring to access saved logins.</p>';const q=pwQuery.trim().toLowerCase(),rows=pwStatus.rows.filter(x=>!q||x.origin.toLowerCase().includes(q)||x.username.toLowerCase().includes(q));return rows.length?rows.map(row=>'<div class="password-row"><span class="tab-icon">'+I('key')+'</span><span class="password-account"><strong>'+E(row.origin)+'</strong><small>'+E(row.username||'(No username)')+'</small></span><button class="ico" data-password-edit="'+E(row.id)+'" aria-label="Edit login" title="Edit login">'+I('edit')+'</button><button class="ico" data-password-remove="'+E(row.id)+'" aria-label="Delete login" title="Delete login">'+I('trash')+'</button></div>').join(''):'<p class="empty">'+(q?'No matching logins.':'No saved passwords.')+'</p>'}
function passwordEditMarkup(){if(!pwEdit)return '';const x=pwEdit==='new'?null:pwStatus.rows.find(r=>r.id===pwEdit);return '<form class="password-edit-form" data-form="password-edit"><h2>'+(x?'Edit login':'Add login')+'</h2><label>Website<input name="origin" type="url" placeholder="https://example.com" value="'+E(x?.origin||'')+'" '+(x?'readonly':'required')+' autocomplete="off"></label><label>Username<input name="username" value="'+E(x?.username||'')+'" autocomplete="off"></label><label>Password<input name="password" type="password" autocomplete="new-password" placeholder="'+(x?'Leave blank to keep existing password':'Password')+'" '+(x?'':'required')+'></label><div class="password-form-actions"><button class="secondary" type="button" data-action="password-cancel">Cancel</button><button class="primary" type="submit">Save</button></div></form>'}
function passwordPage(){const ok=pwStatus.available;return '<section class="content-page bento-page utility-page passwords-page"><div class="page-heading"><h1>Passwords</h1><label class="page-search">'+I('search')+'<input data-password-query placeholder="Search passwords" aria-label="Search passwords" value="'+E(pwQuery)+'" autocomplete="off"></label></div><div class="password-layout"><section class="bento-card"><h2>Saved logins</h2><div class="password-tools"><button class="secondary" data-action="password-import" '+(ok?'':'disabled')+'>Import CSV</button><button class="primary" data-action="password-new" '+(ok?'':'disabled')+'>Add login</button></div><div class="password-status" aria-live="polite">'+E(pwStatus.message||'Encrypted on this device.')+'</div><div id="password-edit-area">'+passwordEditMarkup()+'</div><div id="password-results">'+passwordResults()+'</div></section><section class="bento-card password-options"><h2>Privacy</h2><button class="setting-row" role="switch" aria-label="Offer to save passwords" aria-checked="'+pwStatus.enabled+'" data-action="password-enable" '+(ok?'':'disabled')+'><span>Offer to save passwords</span><span class="spacer"></span><span class="switch-track"></span></button><p>Optional. Reload login pages after enabling. Fill accounts explicitly with Ctrl+Shift+L or the key icon when a saved login matches the exact HTTPS origin.</p><button class="secondary" data-action="password-check">Check OS keyring</button><p>CSV files contain plaintext passwords. Import locally, then remove the export yourself if you no longer need it.</p></section></div></section>'}
function passwordOperation(promise){promise.then(v=>{pwEdit=null;updatePasswords(v);if(current().kind==='passwords')$('page').innerHTML=passwordPage()}).catch(()=>toast('Password operation failed.'))}
let downloadState={ask:true,rows:[]},findOpen=false,findTabId=null,findQuery='',findToken=0,findMatches=0,findOrdinal=0,hoverContext=null;
function formatBytes(v){if(!v)return '0 B';const k=Math.min(3,Math.floor(Math.log(v)/Math.log(1024)));return (v/1024**k).toFixed(k?1:0)+' '+['B','KB','MB','GB'][k]}
function downloadButton(){return downloadState.rows.some(r=>['progressing','paused'].includes(r.state))?ico('download','Downloads (Ctrl+J)','downloads'):''}
function patchDownloadButton(){const n=document.querySelector('#webtoolbar .download-slot');if(n)n.innerHTML=downloadButton()}
function downloadIcon(name){const n=String(name||'').toLowerCase(),e=n.split('.').pop();if(['png','jpg','jpeg','gif','webp','svg','avif','bmp','ico','tif','tiff','heic'].includes(e))return 'image';if(['mp3','wav','flac','ogg','opus','m4a','aac','wma'].includes(e))return 'music';if(['mp4','webm','mkv','mov','avi','m4v'].includes(e))return 'fileVideo';if(e==='pdf')return 'filePdf';if(['zip','tar','gz','bz2','xz','7z','rar','zst','tgz'].includes(e))return 'fileArchive';if(['deb','rpm','appimage','apk','msi','exe','flatpak','snap','dmg'].includes(e))return 'filePackage';if(['csv','xls','xlsx','ods','tsv'].includes(e))return 'fileTable';if(['js','ts','jsx','tsx','html','css','json','xml','yaml','yml','py','go','rs','c','cpp','sh'].includes(e))return 'fileCode';if(['txt','md','doc','docx','odt','rtf','ppt','pptx'].includes(e))return 'fileText';return 'file'}
function downloadSpeed(r){return r.state==='progressing'?(Number.isFinite(r.speedMbps)?' · '+r.speedMbps.toFixed(r.speedMbps<1?2:1)+' Mbps':' · Measuring…'):''}
function downloadRow(r){
 const running=['progressing','paused'].includes(r.state),p=r.total?Math.min(100,Math.round(r.received/r.total*100)):0,status={progressing:'Downloading',paused:'Paused',completed:'Completed',cancelled:'Cancelled',interrupted:'Interrupted'}[r.state]||'Interrupted';
 const btn=(act,icon,label,enabled=true)=>'<button class="ico" data-download-action="'+act+'" data-download-id="'+E(r.id)+'" aria-label="'+label+'" title="'+label+'" '+(enabled?'':'disabled')+'>'+I(icon)+'</button>';
 return '<div class="download-row" data-download-row="'+E(r.id)+'" data-state="'+E(r.state)+'" data-resume="'+!!r.canResume+'" data-exists="'+!!r.exists+'"><span class="download-file-icon" data-file-icon="'+downloadIcon(r.name)+'">'+I(downloadIcon(r.name))+'</span><span class="download-info"><strong title="'+E(r.name)+'">'+E(r.name)+'</strong><small class="download-meta">'+E(r.host||'Local file')+' · '+status+' · '+formatBytes(r.received)+(running&&r.total?' / '+formatBytes(r.total):'')+downloadSpeed(r)+'</small>'+(running?'<div class="download-progress" role="progressbar" aria-valuenow="'+p+'"><span style="width:'+p+'%"></span></div>':'')+'</span><div class="download-actions">'+(running?(r.state==='paused'?btn('resume','play','Resume'):btn('pause','pause','Pause'))+btn('cancel','close','Cancel'):r.state==='completed'?btn('open','external','Open file',r.exists)+btn('folder','folder','Show in folder',r.exists)+btn('remove','trash','Remove from list'):r.canResume?btn('resume','play','Resume')+btn('cancel','close','Cancel'):btn('remove','trash','Remove from list'))+'</div></div>'
}
function downloadRows(){const q=downloadQuery.trim().toLowerCase();return downloadState.rows.filter(r=>!q||[r.name,r.host].some(v=>String(v||'').toLowerCase().includes(q))).map(downloadRow).join('')||'<p class="empty">'+(q?'No matching downloads.':'Nothing downloaded yet.')+'</p>'}
function downloadsPage(){return '<section class="content-page bento-page utility-page downloads-page"><div class="page-heading"><h1>Downloads</h1><label class="page-search">'+I('search')+'<input data-download-query placeholder="Search downloads" aria-label="Search downloads" value="'+E(downloadQuery)+'"></label></div><div class="downloads-layout"><section class="bento-card"><div class="open-section-head"><h2>Files</h2><button class="secondary" data-action="download-folder">'+I('folder')+'Open folder</button></div><div id="download-results">'+downloadRows()+'</div></section><section class="bento-card"><h2>Preferences</h2><button class="setting-row" data-action="download-directory"><span>Download folder</span><span class="spacer"></span>'+I('folder')+'</button><p class="download-directory" id="download-dir">'+E(downloadState.directory||'Default downloads folder')+'</p><button class="setting-row" role="switch" aria-label="Ask where to save files" aria-checked="'+(downloadState.ask!==false)+'" data-action="download-ask"><span>Ask where to save files</span><span class="spacer"></span><span class="switch-track"></span></button><button class="setting-row" role="switch" aria-label="Download completion sound" aria-checked="'+state.downloadSound+'" data-action="download-sound"><span>Completion sound</span><span class="spacer"></span><span class="switch-track"></span></button><p>Downloads stay on this device. Files are never opened automatically.</p></section></div></section>'}
function updateDownloads(v){if(!v||!Array.isArray(v.rows))return;const old=downloadState;downloadState=v;patchDownloadButton();if(v.message)toast(v.message);if(current().kind!=='downloads')return;
 const box=$('download-results');if(!box)return;const existing=new Map([...box.querySelectorAll('[data-download-row]')].map(n=>[n.dataset.downloadRow,n]));
 if(downloadQuery||v.rows.length!==existing.size||v.rows.some(r=>!existing.has(r.id))){box.innerHTML=downloadRows()}else for(const r of v.rows){const prior=existing.get(r.id);if(prior.dataset.state!==r.state||prior.dataset.resume!==String(!!r.canResume)||prior.dataset.exists!==String(!!r.exists)){prior.outerHTML=downloadRow(r);continue}const template=document.createElement('template');template.innerHTML=downloadRow(r);const fresh=template.content.firstElementChild;const info=prior.querySelector('.download-info'),n=fresh.querySelector('.download-info');if(info.innerHTML!==n.innerHTML)info.innerHTML=n.innerHTML}
 const dir=$('download-dir');if(dir)dir.textContent=v.directory||'Default downloads folder';const sw=document.querySelector('[data-action=download-ask]');if(sw)sw.setAttribute('aria-checked',String(v.ask!==false));
}
function loadDownloads(){window.nativeJelajah.downloads().then(updateDownloads).catch(()=>{})}
function openDownloads(){closeMenus();openInternal('downloads')}
function findMarkup(){return '<div class="find-card">'+I('search')+'<input id="find-query" aria-label="Find in page" placeholder="Find in page" autocomplete="off" value="'+E(findQuery)+'"><span class="find-count" aria-live="polite">'+(findQuery?findOrdinal+' / '+findMatches:'')+'</span>'+ico('up','Previous match','find-prev',!findMatches)+ico('down','Next match','find-next',!findMatches)+ico('close','Close find','find-close')+'</div>'}
function refreshFind(focus=false){if(!findOpen||active().id!==findTabId)return;const z=uiScale(),page=document.querySelector('.tile-slot[data-pane-id="'+findTabId+'"]')||$('page'),b=browserRect(page),width=Math.min(380*z,b.width-16*z);if(width<120)return;overlayKind='find';window.nativeJelajah.overlay({mode:'find',html:findMarkup(),theme:state.theme,wash:state.wash,uiScale:z,x:b.x+b.width-width-8*z,y:b.y+8*z,width,height:46*z,focusFind:focus}).catch(()=>{})}
function openFind(){if(findOpen&&findTabId===active().id){refreshFind(true);return}if(current().kind!=='external'){toast('Find in page is available on website tabs.');return}closeMenus();findOpen=true;findTabId=active().id;findQuery='';findMatches=findOrdinal=0;refreshFind(true)}
function closeFind(focus=false){if(!findOpen)return;const id=findTabId;findOpen=false;findTabId=null;findQuery='';findMatches=findOrdinal=0;findToken++;window.nativeJelajah.findStop(id).catch(()=>{});if(overlayKind==='find'){overlayKind='';window.nativeJelajah.hideOverlay(false).then(()=>{if(focus)window.nativeJelajah.focusPage()}).catch(()=>{})}}
function findSearch(query,forward=true,repeat=false){if(!findOpen)return;findQuery=String(query).slice(0,500);if(!repeat) {findMatches=0;findOrdinal=0}const token=++findToken;window.nativeJelajah.find(findTabId,findQuery,token,forward,repeat).catch(()=>{});refreshFind()}
function findAgain(forward){if(findQuery)findSearch(findQuery,forward,true)}
function navigationControls(placement){
 const t=active();return '<div class="nav-controls '+placement+'-navigation" role="group" aria-label="Navigation">'+ico('back','Back','back',t.pos===0)+ico('forward','Forward','forward',t.pos===t.entries.length-1)+'</div>'
}
function toolbarMarkup(id){
 const t=active(),entry=current(t),on=toolbarHidden();
 return (state.collapsed?navigationControls('toolbar'):'')+addr(id)+'<button class="ico toolbar-auto-toggle" data-action="toolbar-autohide" aria-pressed="'+on+'" title="'+(on?'Keep toolbar visible':'Auto-hide toolbar')+'" aria-label="'+(on?'Keep toolbar visible':'Auto-hide toolbar')+'">'+I('pin')+'</button>'+'<span class="password-slot">'+passwordButton()+'</span><span class="download-slot">'+downloadButton()+'</span>'+(privateMode?'':ico('bookmark',isBook()?'Remove bookmark':'Add bookmark','bookmark',['home','local-file'].includes(entry.kind)))+ico('zoom','Zoom','zoom-menu')
}
let mediaSessions=[],nativeThemeStatus=null,commandOpen=false,commandQuery='',commandSelected=0,commandResults=[];
function completionHosts(){return JelajahCompletion.hosts([...state.history,...state.bookmarks,...state.tabs.map(current)])}
function syncWindowTheme(){window.nativeJelajah.nativeTheme(state.theme).then(v=>{nativeThemeStatus=v;if(current().kind==='settings'){const n=document.querySelector('.native-theme-status');if(n)n.innerHTML=nativeThemeMarkup()}}).catch(()=>{})}
function nativeThemeMarkup(){if(privateMode||!nativeThemeStatus||nativeThemeStatus.startup===state.theme)return '';return '<button class="setting-row native-restart" data-action="restart-theme"><span>Restart to match window theme</span><span class="spacer"></span>'+I('reload')+'</button><p class="blocker-detail">Optional, if the native title bar still differs. Tabs and splits are restored.</p>'}
function mediaRow(){return mediaSessions.find(x=>state.tabs.some(t=>t.id===x.id&&current(t).kind==='external'))||null}
function mediaDock(expanded){
 const m=mediaRow();if(!m)return '';
 const tab=state.tabs.find(t=>t.id===m.id),e=current(tab);
 if(!expanded)return '<button class="ico media-rail" data-action="media-expand" title="Now playing" aria-label="Now playing">'+I('music')+'</button>';
 const album=m.art&&safeFavicon({favicon:m.art})?'<img alt="" src="'+m.art+'">':iconFor(e);
 const button=(action,icon,label,enabled=true)=>'<button class="ico" data-media-action="'+action+'" data-media-id="'+E(m.id)+'" aria-label="'+label+'" title="'+label+'" '+(enabled?'':'disabled')+'>'+I(icon)+'</button>';
 return '<div class="mini-player" data-media-current="'+E(m.id)+'" data-media-key="'+E([m.title,m.artist,m.art,m.playing,m.previous,m.next,m.duration,m.seekable].join('|'))+'"><button class="mini-track" data-media-action="source" data-media-id="'+E(m.id)+'" title="'+E(m.title)+'"><span class="mini-art">'+album+'</span><span class="mini-track-text"><strong>'+E(m.title)+'</strong><small>'+E(m.artist)+'</small></span></button><div class="mini-controls">'+button('previous','previous','Previous track',m.previous)+button('toggle',m.playing?'pause':'play',m.playing?'Pause':'Play')+button('next','next','Next track',m.next)+'</div>'+(m.duration>0?'<div class="mini-progress"><input type="range" min="0" max="'+E(m.duration)+'" step="1" value="'+E(m.position)+'" data-media-seek="'+E(m.id)+'" aria-label="Playback position" '+(m.seekable?'':'disabled')+'><small data-media-time>'+mediaTime(m.position)+' / '+mediaTime(m.duration)+'</small></div>':'')+'</div>'
}
function refreshMedia(){const d=document.querySelector('#sidebar .media-dock'),m=mediaRow(),card=d?.querySelector('.mini-player');
 if(d&&!mediaSeekBusy){const key=m?[m.title,m.artist,m.art,m.playing,m.previous,m.next,m.duration,m.seekable].join('|'):'';
  if(card&&m&&card.dataset.mediaCurrent===m.id&&card.dataset.mediaKey===key){const slider=card.querySelector('[data-media-seek]'),time=card.querySelector('[data-media-time]');if(slider&&slider!==document.activeElement)slider.value=String(m.position);if(time)time.textContent=mediaTime(m.position)+' / '+mediaTime(m.duration)}
  else d.innerHTML=mediaDock(!state.collapsed)
 }
 if(hoverOpen&&!commandOpen&&!mediaSeekBusy)refreshHover()
}
function mediaAction(id,action){if(action==='source'){selectTab(id);return}window.nativeJelajah.mediaAction(id,action).then(ok=>{if(!ok)toast('Media control unavailable.')}).catch(()=>toast('Media control unavailable.'))}
function mediaExpand(){if(state.collapsed){hoverReentryBlocked=false;openHover();if(hoverOpen)refreshHover()}else{const m=mediaRow();if(m)selectTab(m.id)}}
const paletteCommands=[
 ['new','New tab','Ctrl+T','plus'],['private-window','New private window','Ctrl+Shift+N','shield'],['zen','Zen mode','Ctrl+Shift+F11','sidebar'],['fullscreen','Fullscreen','F11','external'],['devtools','Developer tools','Ctrl+Shift+I','settings'],['restore-closed','Reopen closed tab','Ctrl+Shift+T','reload'],['history','History','','history'],['library','Bookmarks','','bookmark'],['settings','Settings','','settings'],['downloads','Downloads','Ctrl+J','download'],['tasks','Task manager','','settings'],['find','Find in page','Ctrl+F','search'],['passwords','Passwords','','key'],['password-fill','Fill saved login','Ctrl+Shift+L','key'],['extensions','Extensions','','puzzle'],['theme','Toggle light / dark mode','','settings'],['collapse','Toggle sidebar','','sidebar'],['toolbar-autohide','Toggle address bar auto-hide','','pin'],['copy','Copy current URL','','copy'],['clean-url','Copy clean URL','','copy'],['homepage','Open homepage','','home'],['external-browser','Open in default browser','','globe'],['reader','Reader mode','','book'],['print','Print page','','book'],['pdf','Save page as PDF','','download'],['screenshot','Capture active pane','','image'],['pip','Picture-in-Picture','','play']
];
function paletteList(value){
 const q=value.trim().toLowerCase(),matches=(...words)=>!q||words.some(w=>String(w||'').toLowerCase().includes(q));
 const result=[],seen=new Set();
 for(const t of state.tabs){const e=current(t);if(matches(tabTitle(t),e.title,e.url,t.space)){result.push({type:'tab',id:t.id,label:tabTitle(t),sub:t.space+' · '+siteDomain(e),entry:e});seen.add(e.url)}}
 for(const [kind,list] of [['bookmark',state.bookmarks],['history',state.history]])for(const e of list){if(seen.has(e.url)||!matches(e.title,e.url))continue;seen.add(e.url);result.push({type:kind,label:e.title||e.url,sub:siteDomain(e),entry:e})}
 for(const r of state.closedTabs){const t=r.tab,e=current(t);if(e&&matches(tabTitle(t),e.url,t.space))result.push({type:'closed',id:t.id,label:tabTitle(t),sub:'Recently closed · '+t.space,entry:e})}
 const commands=paletteCommands.filter(c=>(!privateMode||!['passwords','password-fill','extensions','library','history'].includes(c[0]))&&matches(c[1],c[0])).map(c=>({type:'command',id:c[0],label:c[1],sub:c[2],icon:c[3]}));
 const ordered=q?[...result.slice(0,12),...commands]:[...result.filter(x=>x.type==='tab').slice(0,4),...result.filter(x=>x.type==='closed').slice(0,3),...commands,...result.filter(x=>!['tab','closed'].includes(x.type)).slice(0,5)];
 if(q)ordered.push({type:'search',label:'Search '+value,sub:Nav.search(value,state.searchEngines,state.defaultSearchEngine).name,entry:normalize(value),icon:'search'});
 return ordered.slice(0,22)
}
function paletteRows(){const parts=[];let last='';for(let i=0;i<commandResults.length;i++){const r=commandResults[i];if(last!==r.type){last=r.type;parts.push('<div class="command-heading">'+E(({tab:'Open tabs',bookmark:'Bookmarks',history:'History',closed:'Recently closed',command:'Actions',search:'Search'})[r.type])+'</div>')}parts.push('<button class="command-row '+(i===commandSelected?'selected':'')+'" role="option" aria-selected="'+(i===commandSelected)+'" data-command-index="'+i+'"><span class="tab-icon">'+(r.entry?iconFor(r.entry):I(r.icon||'search'))+'</span><span class="command-copy"><strong>'+E(r.label)+'</strong>'+(r.sub?'<small>'+E(r.sub)+'</small>':'')+'</span></button>')}return parts.join('')||'<div class="empty">Nothing found.</div>'}
function paletteMarkup(){return '<section class="command-card" role="dialog" aria-label="Command palette"><div class="command-top"><div class="command-input-wrap">'+I('search')+'<input id="command-query" placeholder="Find tabs, pages or actions" aria-label="Find tabs, pages or actions" autocomplete="off" spellcheck="false" value="'+E(commandQuery)+'"></div>'+ico('close','Close','command-close')+'</div><div class="command-results" role="listbox">'+paletteRows()+'</div></section>'}
function refreshPalette(focus=false){if(!commandOpen)return;const z=uiScale(),width=Math.min(392*z,innerWidth-64*z)+12*z;overlayKind='command';window.nativeJelajah.overlay({mode:'command',html:paletteMarkup(),theme:state.theme,wash:state.wash,x:innerWidth-width,y:0,width,height:innerHeight,focusCommand:focus,uiScale:uiScale(),animate:!matchMedia('(prefers-reduced-motion:reduce)').matches}).catch(()=>{commandOpen=false;overlayKind=''})}
function openPalette(){if(commandOpen){closePalette(true);return}closeMenus();commandOpen=true;commandQuery='';commandSelected=0;commandResults=paletteList('');refreshPalette(true)}
function closePalette(focus=false){if(!commandOpen)return;commandOpen=false;if(overlayKind==='command'){overlayKind='';window.nativeJelajah.hideOverlay(!matchMedia('(prefers-reduced-motion:reduce)').matches).then(()=>{if(focus)window.nativeJelajah.focusPage()}).catch(()=>{})}}
function pickCommand(i){const r=commandResults[i];if(!r)return;closePalette(false);if(r.type==='tab'){selectTab(r.id);return}if(r.type==='closed'){restoreClosedTab(r.id);return}if(r.type!=='command'){if(r.type==='search')addTab(r.entry);else openSaved(r.entry);return}
 const a=r.id;if(browserAction(a))return;if(a==='new')newBrowserTab();else if(a==='restore-closed')restoreClosedTab();else if(['history','library','settings','extensions','passwords','downloads','tasks'].includes(a))openInternal(a);else if(a==='find')openFind();else if(a==='password-fill')window.nativeJelajah.passwordFill().catch(()=>{});else if(a==='theme'){state.theme=state.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=state.theme;save();syncWindowTheme();render(true)}else if(a==='collapse'){state.collapsed=!state.collapsed;save();render(false)}else if(a==='toolbar-autohide')toggleToolbarAutoHide();else if(a==='copy')copyAddress()
}
function sidebarMarkup(expanded=!state.collapsed,hover=false){
 const t=active();return '<div class="sidebar-top">'+ico('sidebar',expanded&&!hover?'Collapse sidebar':'Expand sidebar','collapse')+(expanded?navigationControls('sidebar'):'')+'</div>'+pinnedRegion(expanded)+'<div class="tabs-scroll">'+tabList()+'</div><div class="media-dock">'+mediaDock(expanded)+'</div>'+spaces()+'<div class="side-footer">'+(privateMode?'':ico('history','History','history')+ico('bookmark','Bookmarks','library'))+'<span class="spacer"></span>'+ico('zoom','Zoom','zoom-menu')+(privateMode?'':ico('puzzle','Extensions','extensions'))+ico('settings','Settings','settings')+'</div>'+(hover?'':'<div class="resize" role="separator" tabindex="0" aria-label="Resize sidebar" aria-valuemin="190" aria-valuemax="350" aria-valuenow="'+state.width+'"></div>')
}
function renderChrome(){document.documentElement.classList.toggle('private-window',privateMode);$('shell').classList.toggle('zen-mode',zenMode);let t=active();recordMRU(t.id);let entry=current(t),side=$('sidebar'),scroll=side.querySelector('.tabs-scroll')?.scrollTop||0; $('shell').style.setProperty('--sidebar-width',state.width+'px');$('shell').classList.toggle('chrome-collapsed',state.collapsed);$('shell').classList.toggle('toolbar-autohide',toolbarHidden());side.innerHTML=sidebarMarkup();side.querySelector('.tabs-scroll').scrollTop=scroll;
 $('webtoolbar').innerHTML=toolbarMarkup('main-address');
 $('mobile').innerHTML='<div class="mobile-bar">'+ico('back','Back','back',t.pos===0)+addr('mobile-address')+'<button class="ico" data-action="tabs" aria-label="Open tabs"><span class="tab-counter">'+tabs().length+'</span></button>'+ico('more','Menu','menu')+'</div>';
 wireResize();wireSpacePager($('sidebar'));let list=$('sidebar').querySelector('.tabs-scroll');list.addEventListener('scroll',()=>{list.classList.add('scrolling');clearTimeout(list.timer);list.timer=setTimeout(()=>list.classList.remove('scrolling'),600)},{passive:true});
 syncLoading();
}
// Website metadata can arrive frequently from background Dwindle panes.
// Patch only the affected chrome, never tear down the live address input.
function patchNativeChrome(t,q){
 for(const btn of document.querySelectorAll('[data-tab]'))if(btn.dataset.tab===t.id){
  const i=btn.querySelector('.tab-icon'),nextIcon=iconFor(q);if(i&&i.innerHTML!==nextIcon)i.innerHTML=nextIcon;
  const label=btn.querySelector('strong'),title=tabTitle(t);if(label&&label.textContent!==title)label.textContent=title;
  btn.title=title;
 }
 if(t.id===active().id){
  const value=addressValue(q),nextIcon=iconFor(q),install=storeId(q.url);
  for(const form of document.querySelectorAll('.address')){
   const input=form.querySelector('[data-omnibox]'),icon=form.querySelector('.address-icon');
   if(icon&&icon.innerHTML!==nextIcon)icon.innerHTML=nextIcon;
   if(input&&input!==document.activeElement&&suggest.input!==input&&input.value!==value)input.value=value;
   const old=form.querySelector('.store-install');
   if(install&&!old){const b=document.createElement('button');b.type='button';b.className='store-install';b.dataset.action='install-store-current';b.title='Install from Chrome Web Store';b.textContent='Install';form.insertBefore(b,form.querySelector('[data-action=reload]'))}
   else if(!install&&old)old.remove();
  }
  for(const b of document.querySelectorAll('#shell [data-action=back]'))b.disabled=t.pos===0;
  for(const b of document.querySelectorAll('#shell [data-action=forward]'))b.disabled=t.pos===t.entries.length-1;
  for(const b of document.querySelectorAll('#shell [data-action=bookmark]')){const label=isBook()?'Remove bookmark':'Add bookmark';b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(isBook()));b.disabled=q.kind==='home'}
 }
 syncLoading();
}
let runtimeInfo={app:'',electron:'',chromium:''},developerNote=JelajahPersonality.developerNotes[Math.floor(Math.random()*JelajahPersonality.developerNotes.length)];
let spotifyProbe='Not checked';
let memoryStatus={enabled:false,idle:15,sleeping:[]};
function syncLoading(){
 let t=active(),entry=current(t),loading=entry.kind==='external'&&loadingTabs.has(t.id),track=$('loading-track');
 track.classList.toggle('is-loading',loading);track.setAttribute('aria-hidden',String(!loading));
 document.title=privateMode?'Jelajah — Private':entry.title==='New tab'?'Jelajah':entry.title+' · Jelajah';
 for(let row of document.querySelectorAll('.tab-row'))row.classList.toggle('is-loading',loadingTabs.has(row.querySelector('[data-tab]')?.dataset.tab));
 if(!loading){clearTimeout(loadPhraseTimer);loadingVisibleId=null;return}
 let start=loadingTabs.get(t.id);
 if(Date.now()-start>=650){document.title=privateMode?'Jelajah — Private':'Hold on, let it cook… · Jelajah';return}
 if(loadingVisibleId!==t.id){clearTimeout(loadPhraseTimer);loadingVisibleId=t.id;loadPhraseTimer=setTimeout(syncLoading,Math.max(10,660-(Date.now()-start)))}
}
function pageKey(){const t=active(),e=current(t),tree=liveSplit();return (readerFor()?'reader|':'')+(failedTabs.has(t.id)?'failed|':'')+(tree?'errors:'+Tiles.ids(tree).filter(id=>failedTabs.has(id)).join(',')+'|':'')+t.id+'|'+t.pos+'|'+e.url+(tree?'|tiles|'+Tiles.signature(tree)+'|'+Tiles.ids(tree).map(id=>current(state.tabs.find(t=>t.id===id)).url).join('|'):'')}
function browserRect(el){const b=el.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height}}
function updateBounds(){const page=$('page'),r=browserRect(page),tree=liveSplit();r.theme=state.theme;r.wash=state.wash;r.toolbarAutoHide=toolbarHidden();r.zen=zenMode;r.uiScale=uiScale();r.roundTop=Math.abs(r.y-browserRect(page.parentElement).y)<1.5;r.focusTile=!!focusedTile&&focusedTile.space===state.space&&focusedTile.id===active().id;if(tree&&page.querySelector('.tile-layout')){
 for(const el of page.querySelectorAll('.tile-node')){const path=el.dataset.tilePath,node=Tiles.at(tree,path);if(!node)continue;const b=el.getBoundingClientRect(),ratio=splitRatio(node.ratio,node.axis==='x'?b.width:b.height,node.axis);el.style.setProperty('--split-ratio',String(ratio));el.querySelector(':scope > .split-divider')?.setAttribute('aria-valuenow',String(Math.round(ratio*100)))}
 r.tiles=[...page.querySelectorAll('.tile-slot')].map(el=>({id:el.dataset.paneId,rect:browserRect(el)}));
 }window.nativeJelajah.bounds(r).catch(()=>{})}
let splitFrame=0;
function scheduleSplitBounds(){if(splitFrame)return;splitFrame=requestAnimationFrame(()=>{splitFrame=0;updateBounds()})}
function tileMarkup(tree,path='r'){if(tree.kind==='leaf')return '<div class="tile-slot" data-pane-id="'+E(tree.id)+'">'+(failedTabs.has(tree.id)?errorCard(tree.id):loadingMarkup())+'</div>';return '<div class="tile-node axis-'+tree.axis+'" data-tile-path="'+path+'">'+tileMarkup(tree.first,path+'0')+'<div class="split-divider" data-divider-path="'+path+'" role="separator" tabindex="0" aria-orientation="'+(tree.axis==='x'?'vertical':'horizontal')+'" aria-label="Resize split" aria-valuemin="20" aria-valuemax="80" aria-valuenow="50" title="Drag to resize · Double-click to reset"><span></span></div>'+tileMarkup(tree.second,path+'1')+'</div>'}
function wireSplitDivider(){const page=$('page');for(const divider of page.querySelectorAll('.split-divider')){let moving=false;
 const getNode=()=>Tiles.at(liveSplit(),divider.dataset.dividerPath);
 function change(value){const n=getNode(),b=divider.parentElement.getBoundingClientRect();if(!n)return;n.ratio=splitRatio(value,n.axis==='x'?b.width:b.height,n.axis);scheduleSplitBounds()}
 divider.onpointerdown=e=>{if(e.button!==0)return;moving=true;divider.setPointerCapture(e.pointerId);e.preventDefault();page.classList.add('split-resizing')};
 divider.onpointermove=e=>{const n=getNode();if(moving&&n){const r=divider.parentElement.getBoundingClientRect();change(n.axis==='x'?(e.clientX-r.x-.5)/Math.max(1,r.width-1):(e.clientY-r.y-.5)/Math.max(1,r.height-1))}};
 const finish=()=>{moving=false;page.classList.remove('split-resizing');save();scheduleSplitBounds()};
 divider.onpointerup=finish;divider.onpointercancel=finish;divider.onlostpointercapture=finish;divider.ondblclick=()=>{change(.5);finish()};
 divider.onkeydown=e=>{const n=getNode();if(!n)return;const keys=n.axis==='x'?['ArrowLeft','ArrowRight']:['ArrowUp','ArrowDown'];if([...keys,'Home','End'].includes(e.key)){e.preventDefault();change(e.key==='Home'?.2:e.key==='End'?.8:(Number(n.ratio)||.5)+(e.key===keys[0]?-.03:.03));save()}};
 }}
let tileDrag=null,hoverTileDrag=null,ignoreTabClickUntil=0;
function dropTarget(x,y,dragged){const t=state.tabs.find(t=>t.id===dragged);if(current().kind!=='external'||current(t)?.kind!=='external')return null;const page=$('page'),tree=liveSplit(),slots=tree?[...page.querySelectorAll('.tile-slot')]:[page];for(const el of slots){const r=browserRect(el),id=tree?el.dataset.paneId:active().id;if(id!==dragged&&x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height){const edge=Tiles.edgeFor(r,x,y);return {id,edge,rect:Tiles.preview(r,edge)}}}return null}
function hoverDropTarget(x,y,id){return x>=(state.width+12)*uiScale()?dropTarget(x,y,id):null}
function clearReorderMark(){for(const n of document.querySelectorAll('.reorder-before,.reorder-after'))n.classList.remove('reorder-before','reorder-after')}
function sidebarReorderHit(x,y,id){clearReorderMark();const rail=$('sidebar').getBoundingClientRect();if(x<rail.left||x>=rail.right)return null;const row=[...$('sidebar').querySelectorAll('.tab-row')].find(r=>{const b=r.getBoundingClientRect();return y>=b.top&&y<b.bottom&&r.querySelector('[data-tab]')?.dataset.tab!==id});if(!row)return null;const rect=row.getBoundingClientRect(),target=row.querySelector('[data-tab]').dataset.tab,side=y<rect.top+rect.height/2?'before':'after';row.classList.add('reorder-'+side);return {id:target,side}}

function updateHoverTileDrag(rect,data={}){const d=hoverTileDrag,x=Number(rect?.x),y=Number(rect?.y);if(!d||!Number.isFinite(x)||!Number.isFinite(y))return;
 if(!d.dragging&&Math.hypot(x-d.x,y-d.y)>7)d.dragging=true;if(!d.dragging)return;
 d.reorder=data.reorderTab?{id:data.reorderTab,side:data.reorderSide}:null;d.target=d.reorder?null:hoverDropTarget(x,y,d.id);const key=d.target?d.target.id+'|'+d.target.edge+'|'+JSON.stringify(d.target.rect):'';
 if(key!==d.previewKey){d.previewKey=key;window.nativeJelajah.splitPreview(d.target?{...d.target.rect,edge:d.target.edge,theme:state.theme,wash:state.wash}:null).catch(()=>{})}
}
function finishHoverTileDrag(rect,cancel=false,data={}){const d=hoverTileDrag;if(!d)return;const x=Number(rect?.x),y=Number(rect?.y);if(Number.isFinite(x)&&Number.isFinite(y)){if(!d.dragging&&Math.hypot(x-d.x,y-d.y)>7)d.dragging=true;if(d.dragging){d.reorder=data.reorderTab?{id:data.reorderTab,side:data.reorderSide}:null;d.target=d.reorder?null:hoverDropTarget(x,y,d.id)}}hoverTileDrag=null;if(!d.dragging)return;ignoreTabClickUntil=Date.now()+300;window.nativeJelajah.splitPreview(null).catch(()=>{});if(!cancel&&d.reorder){reorderTab(d.id,d.reorder.id,d.reorder.side)}else if(!cancel&&d.target){closeHover(false,true);tileInsert(d.id,d.target.id,d.target.edge)}else if(Number.isFinite(x)&&x>=(state.width+12)*uiScale())closeHover(false,true);else refreshHover(false)}
function finishTileDrag(e,cancel=false){if(!tileDrag||e.pointerId!==tileDrag.pointerId)return;const d=tileDrag;tileDrag=null;clearReorderMark();if(d.dragging){ignoreTabClickUntil=Date.now()+300;window.nativeJelajah.splitPreview(null).catch(()=>{});if(!cancel&&d.reorder)reorderTab(d.id,d.reorder.id,d.reorder.side);else if(!cancel&&d.target)tileInsert(d.id,d.target.id,d.target.edge);e.preventDefault()}}
$('sidebar').addEventListener('pointerdown',e=>{const b=e.target.closest('[data-tab]');if(!b||e.button!==0||e.shiftKey||e.ctrlKey||e.metaKey||!b.closest('.tab-row'))return;const t=state.tabs.find(t=>t.id===b.dataset.tab);if(!t||t.pinned)return;tileDrag={id:t.id,pointerId:e.pointerId,x:e.clientX,y:e.clientY,dragging:false,target:null};try{b.setPointerCapture(e.pointerId);b.addEventListener('lostpointercapture',ev=>finishTileDrag(ev,true),{once:true})}catch{}});
document.addEventListener('pointermove',e=>{const d=tileDrag;if(!d||e.pointerId!==d.pointerId)return;if(!d.dragging&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>7){d.dragging=true;clearTimeout(hoverTimer);closeHover(false);closeMenu();hideSuggestions()}if(!d.dragging)return;d.reorder=sidebarReorderHit(e.clientX,e.clientY,d.id);d.target=d.reorder?null:dropTarget(e.clientX,e.clientY,d.id);const key=d.target?d.target.id+'|'+d.target.edge+'|'+JSON.stringify(d.target.rect):'';if(key!==d.previewKey){d.previewKey=key;window.nativeJelajah.splitPreview(d.target?{...d.target.rect,edge:d.target.edge,theme:state.theme,wash:state.wash}:null).catch(()=>{})}e.preventDefault()});
document.addEventListener('pointerup',e=>finishTileDrag(e));document.addEventListener('pointercancel',e=>finishTileDrag(e,true));
document.addEventListener('click',e=>{if(Date.now()<ignoreTabClickUntil&&e.target.closest('[data-tab]')){e.preventDefault();e.stopImmediatePropagation()}},true);
let destroyHomeDots=null,destroyWelcomeTyping=null;
function loadingMarkup(){return '<div class="native-loading" role="status" aria-label="Loading website"><div class="loading-skeleton" aria-hidden="true"><span></span><span></span><span></span><div></div><span></span><span></span></div></div>'}
function renderPage(force=false){const e=current(),key=pageKey(),page=$('page'),tree=liveSplit();if(!force&&key===shownKey)return;if(destroyHomeDots){destroyHomeDots();destroyHomeDots=null}if(destroyWelcomeTyping){destroyWelcomeTyping();destroyWelcomeTyping=null}shownKey=key;page.classList.toggle('external-page',['external','local-file'].includes(e.kind));page.classList.toggle('internal-page',!['external','local-file'].includes(e.kind));page.classList.toggle('split-page',!!tree);
 if(readerFor()&&readerFor().url===e.url){page.classList.remove('external-page','split-page');page.classList.add('internal-page');page.style.zoom='1';window.nativeJelajah.show(null,null).catch(()=>{});page.innerHTML=readerMarkup(readerFor());page.scrollTop=0;return}
 if(e.kind==='local-file'){
  page.style.zoom='1';if(failedTabs.has(active().id)){page.classList.remove('external-page');page.classList.add('internal-page');page.innerHTML=errorCard(active().id);window.nativeJelajah.show(null,null).catch(()=>{});return}
  page.innerHTML=loadingMarkup();updateBounds();const t=active();window.nativeJelajah.showLocal(t.id,e.token,currentZoom(t)).then(ok=>{if(!ok){failedTabs.set(t.id,{description:'Local file unavailable'});if(active().id===t.id)renderPage(true)}}).catch(()=>{failedTabs.set(t.id,{description:'Local file unavailable'});if(active().id===t.id)renderPage(true)});return
 }
 if(e.kind==='external'){
  page.style.zoom='1';
  if(tree){const signature=Tiles.signature(tree)+'|errors:'+Tiles.ids(tree).filter(id=>failedTabs.has(id)).join(',');if(page.querySelector('.tile-layout')?.dataset.signature!==signature){page.innerHTML='<div class="tile-layout" data-signature="'+E(signature)+'">'+tileMarkup(tree)+'</div>';wireSplitDivider()}
   updateBounds();const activeId=active().id;const spec=id=>{const t=state.tabs.find(x=>x.id===id);return {id,url:current(t).url,direction:id===activeId?nativeDirection:0,zoom:currentZoom(t),muted:t.muted===true,pinned:t.pinned===true,failed:failedTabs.has(id)}};window.nativeJelajah.showTiles({tiles:Tiles.ids(tree).map(spec),active:activeId}).catch(err=>toast(err.message));nativeDirection=0;return}
  if(failedTabs.has(active().id)){page.classList.remove('external-page');page.classList.add('internal-page');page.innerHTML=errorCard(active().id);window.nativeJelajah.show(null,null).catch(()=>{});return}
  page.innerHTML=loadingMarkup();updateBounds();const t=active();window.nativeJelajah.show(t.id,e.url,nativeDirection,t.muted===true,t.pinned===true,currentZoom(t)).catch(err=>toast(err.message));nativeDirection=0;return}
 if(mediaSessions.some(m=>m.id===active().id))window.nativeJelajah.close(active().id).catch(()=>{});window.nativeJelajah.show(null,null).catch(()=>{});$('page').style.zoom=String(currentZoom());$('page').innerHTML=({home,journal:()=>journal(false),mountain:()=>journal(true),guide,library:()=>historyPage('bookmark'),history:()=>historyPage('history'),settings,tasks:tasksMarkup,passwords:passwordPage,downloads:downloadsPage,extensions:extensionsPage,search:()=>searchPage(e)}[e.kind]||home)();if(e.kind==='downloads')loadDownloads();if(e.kind==='tasks')loadTasks();if(e.kind==='passwords')loadPasswords();else pwEdit=null;if(e.kind==='home'){const field=page.querySelector('.home-bento');if(field)destroyHomeDots=window.JelajahDotGrid.mount(field);destroyWelcomeTyping=mountWelcomeTyping(active(),page)};$('page').scrollTop=active().scroll[active().pos]||0; if(e.kind==='extensions'){window.nativeJelajah.extensions().then(rows=>{extensionRows=rows;if(current().kind==='extensions')$('page').innerHTML=extensionsPage()}).catch(err=>toast(err.message))}if(e.kind==='guide'){window.nativeJelajah.info().then(v=>{runtimeInfo=v;if(current().kind==='guide')$('page').innerHTML=guide()}).catch(()=>{})}if(e.kind==='settings'){memoryOp(window.nativeJelajah.memoryInfo());window.nativeJelajah.blocker().then(v=>{blockerState=v;if(current().kind==='settings')$('page').innerHTML=settings()}).catch(()=>{})}}
function render(force=false){renderChrome();renderPage(force);updateBounds()}
function focusAddress(){
 if(toolbarHidden()){openAutoToolbar(true);return}
 const id='main-address',original=$(id)?.value;omniboxFocus.select($(id));
 window.nativeJelajah.focusChrome().then(()=>{const input=$(id);if(input?.value===original)omniboxFocus.select(input)}).catch(()=>{});
}
function autoToolbarMarkup(){
 let html=toolbarMarkup('auto-address');
 if(suggest.input==='auto'&&suggest.items.length)html=html.replace(/<form class="address"[^>]*>[\s\S]*?<\/form>/,m=>m.replace('</form>',suggestionMarkup()+'</form>'));
 return '<div class="web-toolbar auto-web-toolbar">'+html+'</div>'
}
function refreshAutoToolbar(focus=false){
 if(!autoToolbarOpen||!toolbarHidden())return;
 const b=browserRect(document.querySelector('.webview')),suggestions=suggest.input==='auto'&&suggest.items.length,extra=suggestions?Math.min(310,Math.max(44,suggest.items.length*48+20)):0;
 overlayKind='toolbar';if(focus)toolbarEditing=true;
 window.nativeJelajah.overlay({mode:'toolbar',html:autoToolbarMarkup(),theme:state.theme,wash:state.wash,x:b.x,y:b.y,width:b.width,height:(50+extra)*uiScale(),uiScale:uiScale(),focusAddress:focus,completionHosts:completionHosts()}).catch(()=>{autoToolbarOpen=false;toolbarEditing=false;overlayKind=''})
}
function openAutoToolbar(focus=false){
 if(!toolbarHidden())return;
 if(!focus&&(hoverOpen||pinnedOpen||findOpen||commandOpen||overlayKind==='menu'||overlayKind==='suggestions'))return;
 if(!autoToolbarOpen){hideSuggestions();closeHover(false,true);closePinned();closeMenu();autoToolbarOpen=true}
 refreshAutoToolbar(focus)
}
function closeAutoToolbar(animate=false){
 if(!autoToolbarOpen)return;autoToolbarOpen=false;toolbarEditing=false;if(suggest.input==='auto')suggest={input:null,query:'',items:[],selected:-1};
 if(overlayKind==='toolbar'){overlayKind='';window.nativeJelajah.hideOverlay(animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches).catch(()=>{})}
}
function toggleToolbarAutoHide(){
 const next=!state.toolbarAutoHide;hideSuggestions();closeAutoToolbar();closeHover(false,true);closePinned();state.toolbarAutoHide=next;save();render(false);if(next)openAutoToolbar(false)
}
function menuRow(i,label,action,end=''){return '<button class="menu-row" data-action="'+action+'">'+I(i)+'<span>'+label+'</span>'+end+'</button>'}
function renderOverlay(){if(overlayMode==='tabs')$('overlay').innerHTML='<section class="sheet" role="dialog" aria-modal="true" aria-label="Tabs"><button type="button" class="sheet-handle" aria-label="Drag panel"></button><header class="sheet-head"><h2 class="sheet-title">Tabs</h2>'+ico('close','Close','close-overlay')+'</header><div class="sheet-body">'+spaces()+tabList(false)+'</div><div class="sheet-foot"><button class="newtab" data-action="new">'+I('plus')+'<span>New tab</span></button></div></section>';else if(overlayMode==='menu')$('overlay').innerHTML='<section class="sheet" style="height:auto;max-height:80%" role="dialog" aria-modal="true" aria-label="Menu"><button type="button" class="sheet-handle" aria-label="Drag panel"></button><header class="sheet-head"><h2 class="sheet-title">Menu</h2>'+ico('close','Close','close-overlay')+'</header><div class="sheet-body">'+menuRow('forward','Forward','forward')+menuRow('reload','Reload','reload')+menuRow('bookmark',isBook()?'Remove bookmark':'Add bookmark','bookmark')+menuRow('bookmark','Bookmarks','library')+menuRow('history','History','history')+menuRow('copy','Copy address','copy')+menuRow('puzzle','Extensions','extensions')+menuRow('settings','Settings','settings')+'</div></section>';wireSheetHandle();wireSpacePager($('overlay'))}
function wireSheetHandle(){let handle=$('overlay').querySelector('.sheet-handle'),sheet=$('overlay').querySelector('.sheet');if(!handle)return;let y=0,down=false;handle.onpointerdown=e=>{y=e.clientY;down=true;handle.setPointerCapture(e.pointerId)};handle.onpointerup=e=>{if(!down)return;down=false;let dy=e.clientY-y;if(overlayMode!=='tabs'||dy>45&&!sheet.classList.contains('expanded'))closeMenus();else if(dy>45)sheet.classList.remove('expanded');else if(dy< -30||Math.abs(dy)<5)sheet.classList.toggle('expanded')};handle.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(overlayMode==='tabs')sheet.classList.toggle('expanded');else closeMenus()}}}
function openOverlay(mode){if(overlayMode===mode){closeOverlay();return}overlayMode=mode;renderOverlay();$('overlay').setAttribute('aria-hidden','false');$('shell').inert=true;requestAnimationFrame(()=>requestAnimationFrame(()=>$('overlay').classList.add('shown')))}
function closeOverlay(){if(!overlayMode)return;overlayMode=null;$('overlay').classList.remove('shown');$('overlay').setAttribute('aria-hidden','true');$('shell').inert=false;setTimeout(()=>{if(!overlayMode)$('overlay').innerHTML=''},220)}
// The navigation stack is per tab, not the global browsing history.
let contextAnchor=null,lastMenuTrigger={key:'',at:0};
let sitePanel=null,siteAnchor=null;
const siteLabels={camera:'Camera',microphone:'Microphone',notifications:'Notifications',geolocation:'Location','clipboard-read':'Clipboard'};
function loadErrorMessage(desc){const s=String(desc||'Unknown error');let joke=s.includes('ERR_NAME_NOT_RESOLVED')?'Who?':s.includes('ERR_INTERNET_DISCONNECTED')?'Touch grass, I guess.':s.includes('ERR_CONNECTION_REFUSED')?"They don't want to talk to us.":s.startsWith('Renderer stopped:')?'Well, that was embarrassing.':'';return (joke?joke+' ':'')+'Failed to load page: '+s+' — Reload to retry.'}
function toast(text){document.querySelector('.toast')?.remove();let t=document.createElement('div');t.className='toast';t.textContent=text;document.body.append(t);setTimeout(()=>t.remove(),2500)}
document.addEventListener('pointerdown',e=>{if(e.target.matches('[data-media-seek]'))seekStart()},true);document.addEventListener('change',e=>{if(e.target.matches('[data-media-seek]')){mediaSeek(e.target.dataset.mediaSeek,e.target.value);return}if(e.target.matches('[data-default-engine]')){if(state.searchEngines.some(x=>x.alias===e.target.value)){state.defaultSearchEngine=e.target.value;save()}}if(e.target.matches('[data-history-date]')){if(e.target.dataset.historyDate==='from')historyFrom=e.target.value;else historyTo=e.target.value;const n=$('browse-results');if(n)n.innerHTML=browseResults('history')}});
function copyAddress(){let text=current().url;try{navigator.clipboard.writeText(text).then(()=>toast('Address copied.'),()=>fallbackCopy(text))}catch{fallbackCopy(text)}}
function fallbackCopy(text){let t=document.createElement('textarea');t.value=text;document.body.append(t);t.select();let ok=document.execCommand('copy');t.remove();toast(ok?'Address copied.':text)}
function wireResize(){let el=$('sidebar').querySelector('.resize');if(!el)return;let x=0,w=0,drag=false;el.onpointerdown=e=>{drag=true;x=e.clientX;w=state.width;el.setPointerCapture(e.pointerId)};el.onpointermove=e=>{if(drag){state.width=Math.max(190,Math.min(350,w+(e.clientX-x)/uiScale()));$('shell').style.setProperty('--sidebar-width',state.width+'px')}};el.onpointerup=()=>{drag=false;save();el.setAttribute('aria-valuenow',state.width)};el.ondblclick=()=>{state.width=258;save();render(false)};el.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();state.width=Math.max(190,Math.min(350,state.width+(e.key==='ArrowLeft'?-10:10)));save();$('shell').style.setProperty('--sidebar-width',state.width+'px');el.setAttribute('aria-valuenow',state.width)}}}
function suggestionItems(value){
 let q=value.trim().toLowerCase();if(!q)return [];
 let base=normalize(value),pool=[...state.bookmarks,...state.history,...tabs().map(current)],seen=new Set([base.url]);
 let matches=pool.filter(x=>x?.url&&x.kind==='external'&&(x.title?.toLowerCase().includes(q)||x.url.toLowerCase().includes(q))).sort((a,b)=>Number(b.url.toLowerCase().startsWith('https://'+q)||b.title?.toLowerCase().startsWith(q))-Number(a.url.toLowerCase().startsWith('https://'+q)||a.title?.toLowerCase().startsWith(q)));
 let host=JelajahCompletion.candidate(value.trim(),completionHosts()),first=host?normalize(host):null,result=first&&first.url!==base.url?[first,base]:[base];if(first)seen.add(first.url);for(let x of matches){if(!seen.has(x.url)){seen.add(x.url);result.push(x)}if(result.length===6)break}return result;
}
function suggestionMarkup(){return '<div class="suggestion-list" role="listbox">'+suggest.items.map((e,i)=>'<button type="button" role="option" aria-selected="'+(i===suggest.selected)+'" data-suggestion="'+i+'"><span class="tab-icon">'+iconFor(e)+'</span><span class="suggestion-copy"><strong>'+E(i===0&&e.url.includes('google.com/search?q=')?'Search '+suggest.query:e.title)+'</strong><small>'+E(e.url)+'</small></span></button>').join('')+'</div>'}
function hideSuggestions(){clearTimeout(nativeSuggestTimer);nativeSuggestTimer=0;nativeSuggestShown=false;document.querySelectorAll('.address .suggestion-list').forEach(el=>el.remove());if(suggest.input&&typeof suggest.input!=='string')suggest.input.setAttribute('aria-expanded','false');suggest={input:null,query:'',items:[],selected:-1};if(overlayKind==='suggestions'){overlayKind='';window.nativeJelajah.hideOverlay(false).catch(()=>{})}}
function showSuggestions(input,value,keep=false){
 if(!keep)suggest={input,query:value,items:suggestionItems(value),selected:-1};
 if(!suggest.items.length){hideSuggestions();if(input==='auto'&&autoToolbarOpen)refreshAutoToolbar(false);return}
 if(input==='auto'){if(autoToolbarOpen)refreshAutoToolbar(false);return}
 if(!input?.isConnected)return;
 input.setAttribute('aria-expanded','true');let form=input.closest('.address'),old=form.querySelector('.suggestion-list');
 if(input.id==='main-address'){
  overlayKind='suggestions';
  const present=()=>{
   nativeSuggestTimer=0;if(overlayKind!=='suggestions'||suggest.input!==input||!input.isConnected||document.activeElement!==input)return;
   const r=form.getBoundingClientRect(),width=Math.min(r.width,580*uiScale()),height=Math.min(280,Math.max(44,suggest.items.length*48+10))*uiScale();
   const typed=input.value,selection={start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection};
   nativeSuggestShown=true;
   window.nativeJelajah.overlay({mode:'suggestions',html:suggestionMarkup(),theme:state.theme,wash:state.wash,x:r.x,y:r.bottom+5*uiScale(),width,height,uiScale:uiScale()}).then(ok=>{
    if(ok&&overlayKind==='suggestions'&&suggest.input===input&&input.isConnected&&document.hasFocus()&&document.activeElement!==input&&input.value===typed)omniboxFocus.restore(input,selection)
   }).catch(()=>{})
  };
  // Delay only the first reveal until a brief typing pause. Once open the
  // identical popup node updates immediately on every keystroke.
  if(nativeSuggestShown)present();else{clearTimeout(nativeSuggestTimer);nativeSuggestTimer=setTimeout(present,120)}
 }else if(old){let template=document.createElement('template');template.innerHTML=suggestionMarkup();let scroll=old.scrollTop;old.replaceChildren(...template.content.firstElementChild.childNodes);old.scrollTop=scroll}else form.insertAdjacentHTML('beforeend',suggestionMarkup())
}
function cycleSuggestion(n){if(!suggest.items.length)return;suggest.selected=suggest.selected<0?(n>0?0:suggest.items.length-1):(suggest.selected+n+suggest.items.length)%suggest.items.length;showSuggestions(suggest.input,suggest.query,true)}
function chooseSuggestion(i){let item=suggest.items[i];if(!item)return;hideSuggestions();closeHover();navigate(item)}
function hoverSidebarHtml(){
 let html=sidebarMarkup(true,true);
 if(suggest.input==='hover'&&suggest.items.length)html=html.replace(/<form class="address"[^]*?<\/form>/,m=>m.replace('</form>',suggestionMarkup()+'</form>'));
 if(hoverMenu)html+='<div class="menu-panel hover-menu" '+(hoverContext?'data-context-x="'+hoverContext.x+'" data-context-y="'+hoverContext.y+'"':'')+'>'+hoverMenu+'</div>';
 return '<aside class="sidebar">'+html+'</aside>'
}
function refreshHover(animate=false,focusPinned=false){
 if(!hoverOpen||!state.collapsed||hoverTileDrag)return;overlayKind='sidebar';
 window.nativeJelajah.overlay({mode:'sidebar',html:hoverSidebarHtml(),theme:state.theme,wash:state.wash,x:0,y:0,width:(state.width+12)*uiScale(),height:innerHeight,uiScale:uiScale(),focusPinned:focusPinned,scrollTop:$('sidebar').querySelector('.tabs-scroll')?.scrollTop||0,railScrollMax:Math.max(0,($('sidebar').querySelector('.tabs-scroll')?.scrollHeight||0)-($('sidebar').querySelector('.tabs-scroll')?.clientHeight||0)),animate:animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches}).catch(()=>{hoverOpen=false;overlayKind=''})
}
function openHover(){if(zenMode||!state.collapsed||hoverOpen||hoverReentryBlocked||toolbarEditing||findOpen||commandOpen||overlayKind==='suggestions'||overlayKind==='menu')return;closeAutoToolbar();hoverOpen=true;hoverMenu='';hoverContext=null;refreshHover(true)}
function closeHover(animate=true,byPointer=false){clearTimeout(hoverTimer);hoverTimer=null;if(hoverTileDrag){hoverTileDrag=null;window.nativeJelajah.splitPreview(null).catch(()=>{})}if(!hoverOpen)return;hoverReentryBlocked=!byPointer;hoverOpen=false;if(hoverMenu)menuFor=null;hoverMenu='';hoverContext=null;closePinned();workspaceUI={open:false,mode:null,error:''};if(suggest.input==='hover')suggest={input:null,query:'',items:[],selected:-1};if(overlayKind==='sidebar'){overlayKind='';window.nativeJelajah.hideOverlay(animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches).catch(()=>{})}}
function closeHoverContext(){if(!hoverOpen||!hoverMenu)return;hoverMenu='';hoverContext=null;menuFor=null;refreshHover(false)}
// Closing a row is an in-place list edit, not a navigation gesture. Keep the
// native sidebar visible; refresh its rows and active selection after removal.
function closeTabFromOverlay(id){
 if(hoverOpen&&overlayKind==='sidebar'){
  hoverMenu='';hoverContext=null;menuFor=null;
  closeTab(id);refreshHover(false);return
 }
 closeMenus();closeTab(id)
}
function scheduleHover(e){if(tileDrag||!state.collapsed||hoverReentryBlocked||!e.target.closest('.tabs-scroll,.pinned-region,.sidebar-top'))return;clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>{hoverTimer=null;openHover()},110)}
$('sidebar').addEventListener('pointerover',scheduleHover);
$('sidebar').addEventListener('pointermove',e=>{
 // A navigation made from the overlay must close it. Rebuilding the rail
 // can emit a synthetic pointerover without a real movement; only a new
 // intentional pointer movement re-arms hover after that activation.
 if(state.collapsed&&!hoverOpen&&(e.movementX||e.movementY)&&e.target.closest('.tabs-scroll,.pinned-region,.sidebar-top')){if(hoverReentryBlocked){hoverReentryBlocked=false;scheduleHover(e)}else if(!hoverTimer)scheduleHover(e)}
});
$('sidebar').addEventListener('pointerleave',()=>{if(!hoverOpen){clearTimeout(hoverTimer);hoverTimer=null}});
document.addEventListener('change',e=>{if(e.target.matches('[data-default-page-zoom]'))setDefaultPageZoom(Number(e.target.value))});
document.addEventListener('input',e=>{if(e.target.matches('[data-download-query]')){downloadQuery=e.target.value;const box=$('download-results');if(box)box.innerHTML=downloadRows();return}if(e.target.matches('[data-password-query]')){pwQuery=e.target.value;const list=$('password-results');if(list)list.innerHTML=passwordResults();return}if(e.target.matches('[data-pinned-filter]')){pinnedQuery=e.target.value;const list=$('sidebar').querySelector('.pinned-results');if(list)list.innerHTML=pinnedResults();return}if(e.target.matches('[data-omnibox]')){const raw=JelajahCompletion.apply(e.target,e,completionHosts());showSuggestions(e.target,raw)}if(e.target.matches('[data-filter-field]')){let kind=e.target.dataset.filterField;if(kind==='history')historyQuery=e.target.value;else bookmarkQuery=e.target.value;if($('browse-results'))$('browse-results').innerHTML=browseResults(kind)}});
document.addEventListener('focusout',e=>{if(e.target.matches('[data-omnibox]'))setTimeout(()=>{if(suggest.input!==e.target||document.activeElement===e.target||document.activeElement?.closest('.suggestion-list'))return;if(overlayKind==='suggestions'){window.nativeJelajah.checkOverlayFocus().catch(()=>{});if(document.hasFocus())hideSuggestions()}else hideSuggestions()},180)});
document.addEventListener('pointerdown',e=>{if(pinnedOpen&&!state.collapsed&&!e.target.closest('.pinned-region'))closePinned();if(suggest.input&&e.target.closest('.address')===null&&e.target.closest('.suggestion-list')===null)hideSuggestions()});
document.addEventListener('focusin',e=>{if(suggest.input&&typeof suggest.input!=='string'&&e.target!==suggest.input&&!e.target.closest('.suggestion-list')&&!e.target.closest('.address'))hideSuggestions()});
window.addEventListener('blur',()=>{if(overlayKind==='suggestions')window.nativeJelajah.checkOverlayFocus().catch(()=>{});else if(suggest.input&&typeof suggest.input!=='string')hideSuggestions()});
function handleOverlayEvent(event){
 let d=event.data||{},kind=event.kind;
 if(kind==='hover-drag-arm'){if(!hoverOpen||!state.collapsed||hoverMenu)return;const t=state.tabs.find(x=>x.id===d.tab&&x.space===state.space);const x=Number(event.rect?.x),y=Number(event.rect?.y);if(t&&!t.pinned&&Number.isFinite(x)&&Number.isFinite(y))hoverTileDrag={id:t.id,x,y,dragging:false,target:null,previewKey:''};return}
 if(kind==='hover-drag-move'){updateHoverTileDrag(event.rect,d);return}
 if(kind==='hover-drag-end'||kind==='hover-drag-cancel'){finishHoverTileDrag(event.rect,kind==='hover-drag-cancel',d);return}
 if(kind==='hover-drag-disarm'){hoverTileDrag=null;return}

 if(kind==='menu-dismiss'){if(overlayKind==='menu')closeMenu(false);return}
 if(kind==='nav-history-context'){openNavigationHistory(d.action,Number(event.rect?.x)||0,Number(event.rect?.y)||0);return}
 if(kind==='click'&&d.action==='navigation-history-jump'){jumpNavigationHistory(d.navIndex);return}
 if(kind==='sidebar-context-dismiss'){closeHoverContext();return}
 if(kind==='mru'){cycleMRU(event.key==='Previous'?-1:1);return}
 if(kind==='mru-end'){endMRU();return}
 if(kind==='click'&&d.action==='mru-select'){endMRU(true,d.tab);return}
 if(kind==='escape'&&mruCycle){endMRU(false);return}
 if(kind==='address-context'){const b=browserRect(document.querySelector('.webview')),x=b.x+(event.rect?.x||0),y=b.y+(event.rect?.y||0);closeMenus();menuFor='address-context';showContextMenu(addressContextMarkup(),x,y);return}
 if(kind==='click'&&d.moveTab){moveTabTo(d.moveTab,d.moveSpace);return}
 if(kind==='click'&&d.action==='paste-go'){pasteGo();return}
 if(kind==='click'&&d.action==='copy-address-context'){closeMenus();copyAddress();return}
 if(kind==='click'&&d.siteKey){siteAction(d.siteKey,d.siteValue);return}
 if(kind==='click'&&d.action==='site-controls'){const b=browserRect(document.querySelector('.webview')),r=event.rect||{x:0,y:0,width:20,height:20};openSiteMenu({x:b.x+r.x,y:b.y+r.y,height:r.height});return}
 if(kind==='click'&&d.action==='site-blocker'){siteBlocker();return}
 if(kind==='click'&&d.action==='site-clear-data'){clearSite();return}
 if(kind==='click'&&d.action==='site-reset'){siteAction('reset','ask');return}
 if(kind==='click'&&d.action==='site-zoom-out'){siteZoom(-1);return}
 if(kind==='click'&&d.action==='site-zoom-in'){siteZoom(1);return}
 if(kind==='find-query'&&findOpen){findSearch(event.value);return}
 if(kind==='find-key'&&findOpen){findAgain(event.key!=='Previous');return}
 if(kind==='escape'&&findOpen){closeFind(true);return}
 if(kind==='click'&&d.action==='find-open'){openFind();return}
 if(kind==='click'&&d.action==='find-close'){closeFind(true);return}
 if(kind==='click'&&d.action==='find-next'){findAgain(true);return}
 if(kind==='click'&&d.action==='find-prev'){findAgain(false);return}
 if(kind==='click'&&d.action==='downloads'){openDownloads();return}
 if(kind==='click'&&d.audioTab){toggleTabMute(d.audioTab);return}
 if(kind==='click'&&d.action==='mute-selected'){const id=menuFor;closeMenus();toggleTabMute(id);return}
 if(kind==='sidebar-context'&&hoverOpen){const t=state.tabs.find(x=>x.id===d.tab),key=t?t.id:'sidebar-context',x=Number(event.rect?.x)||0,y=Number(event.rect?.y)||0;if(hoverMenu&&menuFor===key&&hoverContext&&Math.hypot(hoverContext.x-x,hoverContext.y-y)<8)return;menuFor=key;hoverMenu=t?tabMenuMarkup(t):sidebarContextMarkup();hoverContext={x,y};refreshHover();return}
 if(kind==='command-toggle'){openPalette();return}
 if(kind==='command-dismiss'){closePalette(false);return}
 if(kind==='command-query'&&commandOpen){commandQuery=event.value;commandResults=paletteList(commandQuery);commandSelected=0;refreshPalette();return}
 if(kind==='command-key'&&commandOpen){if(event.key==='Enter'){pickCommand(commandSelected);return}if(commandResults.length){commandSelected=(commandSelected+(event.key==='ArrowUp'?-1:1)+commandResults.length)%commandResults.length;refreshPalette()}return}
 if(kind==='escape'&&commandOpen){closePalette(true);return}
 if(kind==='click'&&d.commandIndex!==undefined&&commandOpen){pickCommand(Number(d.commandIndex));return}
 if(kind==='click'&&d.action==='command-close'){closePalette(true);return}
 if(kind==='media-seek-start'){seekStart();return}if(kind==='media-seek'){mediaSeek(d.mediaId,event.value);return}
 if(kind==='click'&&d.mediaAction){mediaAction(d.mediaId,d.mediaAction);return}
 if(kind==='click'&&d.action==='media-expand'){mediaExpand();return}
 if(kind==='scroll'&&hoverOpen){let list=$('sidebar').querySelector('.tabs-scroll');if(list)list.scrollTop=Math.max(0,Number(event.value)||0);return}
 if(kind==='toolbar-dismiss'){closeAutoToolbar();return}
 if(kind==='toolbar-leave'){if(!toolbarEditing)closeAutoToolbar(true);return}
 if(kind==='toolbar-focus'){toolbarEditing=true;return}
 if(kind==='toolbar-blur'){toolbarEditing=false;return}
 if(kind==='pinned-input'&&pinnedOpen){pinnedQuery=event.value;refreshHover(false);return}
 if(kind==='leave'){closeHover(true,true);return}
 if(kind==='escape'){if(hoverOpen&&hoverMenu){closeHoverContext();return}closeMenus();return}
 if(kind==='toolbar-shortcut'){closePalette(false);focusAddress();return}
 if(kind==='input'&&autoToolbarOpen){showSuggestions('auto',event.value);return}
 if(kind==='key'&&(autoToolbarOpen||hoverOpen)){cycleSuggestion(event.key==='ArrowDown'?1:-1);return}
 if(kind==='submit'){
  if(d.form==='rename-tab'){applyRename(event.value);return}
  if(d.form==='space'){saveSpace(event.value);refreshHover();return}
  if(d.form==='address'){if(suggest.selected>=0)chooseSuggestion(suggest.selected);else{hideSuggestions();closeHover();navigate(normalize(event.value))}return}
 }
 if(kind!=='click')return;
 if(d.suggestion!==undefined){chooseSuggestion(Number(d.suggestion));return}
 if(d.unpinTab){unpinFromPopover(d.unpinTab);return}if(d.tab){if(Date.now()<ignoreTabClickUntil)return;selectTabGesture(d.tab,d.tabModifier||'');return}if(d.closeTab){closeTabFromOverlay(d.closeTab);return}
 if(d.tabMenu&&hoverOpen){let t=state.tabs.find(x=>x.id===d.tabMenu);if(!t||sameMenuTrigger('hover-tab:'+t.id))return;menuFor=menuFor===t.id?null:t.id;hoverMenu=menuFor?tabMenuMarkup(t):'';hoverContext=null;refreshHover();return}
 if(d.space){changeSpace(d.space);closeHover();return}if(d.local){openInternal(d.local);return}
 if(d.selectionSpace){moveSelection(d.selectionSpace);return}
 let a=d.action;if(tabAction(a)||browserAction(a))return;
 if(a==='password-fill'){closeMenus();window.nativeJelajah.passwordFill().catch(()=>{});return}if(a==='command-open'){openPalette();return}if(a==='focus-address'){closeMenus();focusAddress();return}if(a==='restore-closed'){restoreClosedTab();return}if(['copy-selected','reload-selected','clean-selected','external-selected'].includes(a)){selectedTabAction(a);return}
 if(a==='toolbar-autohide'){toggleToolbarAutoHide();return}
 if(a==='pinned-popover'){togglePinnedPopover();return}
 if(['space-menu','space-add','space-rename','space-delete','space-cancel','space-confirm-delete'].includes(a)){
  if(a==='space-menu'){workspaceUI.open=!workspaceUI.open;workspaceUI.mode=null}else if(a==='space-add')workspaceUI.mode='add';else if(a==='space-rename')workspaceUI.mode='rename';else if(a==='space-delete')workspaceUI.mode='delete';else if(a==='space-cancel')workspaceUI.mode=null;else if(a==='space-confirm-delete')deleteSpace();refreshHover();return
 }
 if(a==='zoom-menu'&&autoToolbarOpen){const b=browserRect(document.querySelector('.webview')),r=event.rect||{};closeAutoToolbar();menuFor='zoom';showMenu(zoomControls(),{x:b.x+(r.x||0),y:b.y+(r.y||0),width:r.width||32,height:r.height||32});return}
 if(a==='zoom-menu'&&hoverOpen){hoverMenu=hoverMenu?'':zoomControls();refreshHover();return}
 if(a==='collapse'){closeHover(false);state.collapsed=false;save();render(false);return}
 if(a==='back'){closeHover();closeAutoToolbar();back(-1);return}if(a==='forward'){closeHover();closeAutoToolbar();back(1);return}
 if(a==='new'){newBrowserTab();return}if(a==='bookmark'){toggleBookmark();closeHover();if(autoToolbarOpen)refreshAutoToolbar(false);return}
 if(a==='reload'){closeHover();closeAutoToolbar();if(failedTabs.has(active().id)){retryError();return}if(['external','local-file'].includes(current().kind))window.nativeJelajah.reload(active().id).catch(()=>{});else renderPage(true);return}
 if(['history','library','settings','extensions'].includes(a)){openInternal(a);closeHover();return}
 if(a==='install-store-current'){closeHover();closeAutoToolbar();installStore(current().url);return}
 if(a==='split-pick'){pickSplit(d.splitTab);return}if(a==='split-exit'){endSplit();return}if(a==='split-swap'){swapSplit();return}if(a==='split-focus'){focusOtherPane(menuFor||active().id);return}if(a==='split-detach'){detachPane(menuFor);return}if(a==='pin-selected'){let id=menuFor;closeMenus();togglePin(id);return}if(a==='duplicate-selected'){let t=state.tabs.find(x=>x.id===menuFor);closeMenus();if(t)addTab(current(t),t.space);return}if(a==='close-selected'){closeTabFromOverlay(menuFor);return}
 if(['zoom-in','zoom-out','zoom-reset'].includes(a)){const t=state.tabs.find(x=>x.id===menuFor)||active();closeMenu();if(hoverOpen){hoverMenu='';refreshHover()}changeZoom(a==='zoom-out'?-1:1,a==='zoom-reset',t);return}
}
$('sidebar').addEventListener('contextmenu',e=>{
 e.preventDefault();e.stopPropagation();const nav=e.target.closest('.nav-controls [data-action]');if(nav){openNavigationHistory(nav.dataset.action,e.clientX,e.clientY);return}
 const row=e.target.closest('.tab-row')?.querySelector('[data-tab]'),t=row&&state.tabs.find(t=>t.id===row.dataset.tab);
 openPointerContext(t?.id||'sidebar-context',t?tabMenuMarkup(t):sidebarContextMarkup(),e.clientX,e.clientY)
});
document.addEventListener('contextmenu',e=>{
 const nav=e.target.closest('#webtoolbar .nav-controls [data-action]');if(nav){e.preventDefault();e.stopPropagation();openNavigationHistory(nav.dataset.action,e.clientX,e.clientY);return}
 if(!e.target.closest('#webtoolbar .address'))return;e.preventDefault();openPointerContext('address-context',addressContextMarkup(),e.clientX,e.clientY)
});
document.addEventListener('keyup',e=>{if(e.key==='Control'||e.key==='Meta')endMRU()});
document.addEventListener('click',e=>{const link=e.target.closest('a[href]');if(link&&/^https?:/.test(link.href)){e.preventDefault();addTab(normalize(link.href));return}if(e.target===$('overlay')){closeMenus();return}let b=e.target.closest('button');if(!b)return;let d=b.dataset;
 if(d.action==='navigation-history-jump'){jumpNavigationHistory(d.navIndex);return}if(d.taskSuspend){suspendTask(d.taskSuspend);return}if(d.taskClose){closeTask(d.taskClose);return}if(d.retryTab){retryError(d.retryTab);return}
 if(d.moveTab){moveTabTo(d.moveTab,d.moveSpace);return}
 if(d.selectionSpace){moveSelection(d.selectionSpace);return}
 if(d.audioTab){toggleTabMute(d.audioTab);return}
 if(d.downloadAction){window.nativeJelajah.downloadAction(d.downloadId,d.downloadAction).then(updateDownloads).catch(()=>{});return}
 if(d.mediaAction){mediaAction(d.mediaId,d.mediaAction);return}
 if(d.passwordEdit){pwEdit=d.passwordEdit;$('password-edit-area').innerHTML=passwordEditMarkup();return}if(d.passwordRemove){passwordOperation(window.nativeJelajah.passwordRemove(d.passwordRemove));return}
 if(d.unpinTab){unpinFromPopover(d.unpinTab);return}
 if(d.extensionToggle){let old=extensionRows.find(e=>e.id===d.extensionToggle);window.nativeJelajah.toggleExtension(d.extensionToggle).then(rows=>{extensionRows=rows;let updated=rows.find(e=>e.id===d.extensionToggle);if(current().kind==='extensions')$('page').innerHTML=extensionsPage();if(updated?.error)toast(updated.error);else if(old?.enabled&&!updated?.enabled)toast("You're grounded. Extension disabled.");else if(updated?.enabled)toast('Extension enabled.')}).catch(err=>toast(err.message));return}if(d.extensionRemove){window.nativeJelajah.removeExtension(d.extensionRemove).then(rows=>{extensionRows=rows;if(current().kind==='extensions')$('page').innerHTML=extensionsPage();if(!rows.some(e=>e.id===d.extensionRemove))toast('Good riddance. Extension removed.')}).catch(err=>toast(err.message));return}if(d.extensionPopup){window.nativeJelajah.popup(d.extensionPopup).catch(err=>toast(err.message));return}if(d.tab){selectTabGesture(d.tab,e.shiftKey?'range':e.ctrlKey||e.metaKey?'toggle':'');return}if(d.closeTab){closeTab(d.closeTab);return}if(d.tabMenu){openTabMenu(d.tabMenu,b);return}if(d.space){changeSpace(d.space);return}if(d.suggestion!==undefined){chooseSuggestion(Number(d.suggestion));return}if(d.local){openInternal(d.local);return}if(d.historyIndex!==undefined){openSaved(state.history[+d.historyIndex]);return}if(d.bookmarkIndex!==undefined){openSaved(state.bookmarks[+d.bookmarkIndex]);return}
 if(d.engineEdit){engineEdit=d.engineEdit;refreshSearchSettings();return}if(d.engineRemove){removeEngine(d.engineRemove);return}
 if(d.uiScale){setUiScale(Number(d.uiScale));return}if(d.memoryIdle){memoryOp(window.nativeJelajah.memoryIdle(Number(d.memoryIdle)));return}if(d.washSelect&&washes.some(w=>w[0]===d.washSelect)){state.wash=d.washSelect;applyWash();save();return}if(d.domainFilter!==undefined){historyHost=d.domainFilter;$('history-domains').innerHTML=historyDomains();$('browse-results').innerHTML=browseResults('history');return}
 if(d.remove){let [k,i]=d.remove.split(':');if(k==='history'){eraseHistory([+i]);return}state.bookmarks.splice(+i,1);save();render(true);toast('We never liked it anyway.');return}
 let a=d.action;if(!a)return;e.preventDefault();if(tabAction(a)||browserAction(a))return;switch(a){
 case 'paste-go':pasteGo();break;case 'copy-address-context':closeMenus();copyAddress();break;case 'workspace-export':window.nativeJelajah.workspaceExport(JSON.stringify(stateForDisk())).then(v=>{if(v?.message)toast(v.message)}).catch(()=>toast('Export failed.'));break;case 'workspace-import':window.nativeJelajah.workspaceImport(state.spaces.length,state.tabs.length).then(importLocalWorkspaces).catch(()=>toast('Import failed.'));break;case 'filter-update':blockerState.filterUpdating=true;if(current().kind==='settings')$('page').innerHTML=settings();window.nativeJelajah.filterUpdate().then(v=>{blockerState=v;if(current().kind==='settings')$('page').innerHTML=settings();if(v.message)toast(v.message)}).catch(()=>{blockerState.filterUpdating=false;toast('Filter update failed.');if(current().kind==='settings')$('page').innerHTML=settings()});break;case 'memory-enable':memoryOp(window.nativeJelajah.memoryEnable(!memoryStatus.enabled));break;case 'memory-sweep':memoryOp(window.nativeJelajah.memorySweep());break;case 'site-controls':openSiteMenu(b.getBoundingClientRect());break;case 'find-open':openFind();break;case 'downloads':openDownloads();break;case 'download-ask':window.nativeJelajah.downloadAsk(!downloadState.ask).then(updateDownloads);break;case 'download-folder':window.nativeJelajah.downloadFolder().then(updateDownloads);break;case 'mute-selected':{const id=menuFor;closeMenus();toggleTabMute(id);break}case 'password-fill':closeMenus();window.nativeJelajah.passwordFill().catch(()=>{});break;case 'password-check':loadPasswords();break;case 'password-enable':passwordOperation(window.nativeJelajah.passwordEnable(!pwStatus.enabled));break;case 'password-import':passwordOperation(window.nativeJelajah.passwordImport());break;case 'password-new':pwEdit='new';$('password-edit-area').innerHTML=passwordEditMarkup();break;case 'password-cancel':pwEdit=null;$('password-edit-area').innerHTML='';break;case 'restore-closed':restoreClosedTab();break;case 'command-open':openPalette();break;case 'focus-address':closeMenus();focusAddress();break;case 'copy-selected':case 'reload-selected':case 'clean-selected':case 'external-selected':selectedTabAction(a);break;case 'media-expand':mediaExpand();break;case 'restart-theme':save();window.nativeJelajah.restartTheme(state.theme).catch(()=>toast('Restart failed.'));break;case 'space-menu':workspaceUI.open=!workspaceUI.open;workspaceUI.mode=null;workspaceUI.error='';refreshSpaces();break;case 'space-add':workspaceUI.mode='add';workspaceUI.error='';refreshSpaces(true);break;case 'space-rename':workspaceUI.mode='rename';workspaceUI.error='';refreshSpaces(true);break;case 'space-delete':workspaceUI.mode='delete';refreshSpaces();break;case 'space-cancel':workspaceUI.mode=null;workspaceUI.error='';refreshSpaces();break;case 'space-confirm-delete':deleteSpace();break;case 'toolbar-autohide':toggleToolbarAutoHide();break;case 'pinned-popover':togglePinnedPopover();break;case 'collapse':closeHover();closePinned();hideSuggestions();state.collapsed=!state.collapsed;save();render(false);break;case 'back':closeMenus();back(-1);break;case 'forward':closeMenus();back(1);break;case 'reload':remember();closeMenus();if(['external','local-file'].includes(current().kind))window.nativeJelajah.reload(active().id).catch(()=>{});else renderPage(true);break;case 'new':newBrowserTab();break;case 'bookmark':closeMenus();toggleBookmark();break;case 'history':openInternal('history');break;case 'library':openInternal('library');break;case 'settings':openInternal('settings');break;case 'extensions':openInternal('extensions');break;case 'zoom-menu':openZoomMenu(b);break;case 'zoom-in':case 'zoom-out':case 'zoom-reset':{const t=state.tabs.find(x=>x.id===menuFor)||active();closeMenu();changeZoom(a==='zoom-out'?-1:1,a==='zoom-reset',t);break}case 'store-open':addTab(normalize('https://chromewebstore.google.com/'));break;case 'install-store-current':installStore(current().url);break;case 'install-extension':window.nativeJelajah.installExtension().then(rows=>{extensionRows=rows;if(current().kind==='extensions')$('page').innerHTML=extensionsPage()}).catch(err=>toast(err.message));break;case 'toggle-whatsapp':window.nativeJelajah.toggleWhatsApp().then(v=>{blockerState=v;if(current().kind==='settings')$('page').innerHTML=settings();toast('Reload WhatsApp Web to apply.')}).catch(err=>toast(err.message));break;case 'toggle-spotify':window.nativeJelajah.toggleSpotify().then(v=>{blockerState=v;if(current().kind==='settings')$('page').innerHTML=settings();toast('Reload Spotify to apply.')}).catch(err=>toast(err.message));break;case 'spotify-status':spotifyProbe='Checking…';if(current().kind==='settings')$('page').innerHTML=settings();window.nativeJelajah.spotifyStatus().then(v=>{spotifyProbe=({'supported':'Widevine capability available; playback still needs verification.','unsupported':'Widevine is not supported by this runtime.','unavailable':'Encrypted Media Extensions are unavailable.','denied':'Protected playback permission was denied.','no-tab':'Open Spotify Web Player first.','error':'Capability check did not complete.'})[v.status]||'Capability check did not complete.';if(current().kind==='settings')$('page').innerHTML=settings()}).catch(()=>{spotifyProbe='Capability check failed.';if(current().kind==='settings')$('page').innerHTML=settings()});break;case 'toggle-aggressive':window.nativeJelajah.toggleAggressive().then(v=>{blockerState=v;if(current().kind==='settings')$('page').innerHTML=settings();toast(v.aggressive?'Aggressive mode enabled. Reload YouTube tabs.':'Aggressive mode disabled. Reload YouTube tabs.')}).catch(err=>toast(err.message));break;case 'toggle-web-push':window.nativeJelajah.webPushEnable(!blockerState.webPush?.enabled).then(v=>{blockerState=v;if(current().kind==='settings')$('page').innerHTML=settings();toast(v.pushMessage||(v.webPush?.enabled?'Web Push enabled. Reload websites.':'Web Push disabled.'))}).catch(()=>toast('Web Push unavailable.'));break;case 'toggle-blocker':window.nativeJelajah.toggleBlocker().then(v=>{blockerState=v;if(current().kind==='settings')$('page').innerHTML=settings();toast(v.enabled?'Capitalism has been inconvenienced.':'Bold choice. Ad blocker disabled.')}).catch(err=>toast(err.message));break;
 case 'tabs':openOverlay('tabs');break;case 'menu':openOverlay('menu');break;case 'close-overlay':closeMenus();break;case 'theme':state.theme=state.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=state.theme;save();syncWindowTheme();render(true);break;case 'reset-width':state.width=258;save();render(false);toast('Perfectly balanced.');break;
 case 'split-pick':pickSplit(d.splitTab);break;case 'split-exit':endSplit();break;case 'split-swap':swapSplit();break;case 'split-focus':focusOtherPane(menuFor||active().id);break;case 'split-detach':detachPane(menuFor);break;case 'pin-selected':{let id=menuFor;closeMenu();togglePin(id);break}case 'duplicate-selected':{let t=state.tabs.find(x=>x.id===menuFor);closeMenu();if(t)addTab(current(t),t.space);break}case 'close-selected':{let id=menuFor;closeMenu();closeTab(id);break}
 case 'copy':closeMenus();window.nativeJelajah.copy(current().url).then(()=>toast('Address copied.'));break;
 }});
document.addEventListener('submit',e=>{if(!e.target.dataset.form)return;e.preventDefault();let input=e.target.querySelector('input');if(e.target.dataset.form==='password-edit'){const f=e.target,origin=f.elements.origin.value,username=f.elements.username.value,password=f.elements.password.value;f.elements.password.value='';passwordOperation(pwEdit==='new'?window.nativeJelajah.passwordSave({origin,username,password}):window.nativeJelajah.passwordEdit(pwEdit,username,password));return}if(e.target.dataset.form==='search-engine'){saveEngine(e.target);return}if(e.target.dataset.form==='homepage'){saveHomepage(input.value);return}if(e.target.dataset.form==='rename-tab'){applyRename(input.value);return}if(e.target.dataset.form==='space'){saveSpace(input.value);return}if(e.target.dataset.form==='store'){installStore(input.value);return}if(e.target.dataset.form==='address'&&suggest.selected>=0){chooseSuggestion(suggest.selected);return}if(e.target.dataset.form==='google'){let value=input.value.trim();if(!value)return;navigate(normalize(value))}else navigate(normalize(input.value));input.blur()});
document.addEventListener('keydown',e=>{if(!e.repeat&&['Control','Meta'].includes(e.key))endMRU();if(e.altKey&&!e.ctrlKey&&!e.metaKey&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();closeMenus();back(e.key==='ArrowLeft'?-1:1);return}if(e.target.matches?.('[data-omnibox]')&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();cycleSuggestion(e.key==='ArrowDown'?1:-1);return}if(e.key==='F11'){e.preventDefault();if(e.shiftKey&&(e.ctrlKey||e.metaKey))toggleZen();else if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey)toggleFullscreen();return}if(e.key==='Escape'){if(selectedTabs.size){clearTabSelection();renderChrome()}if(e.target.matches?.('[data-omnibox]'))e.target.value=addressValue();if(tileDrag){const d=tileDrag;tileDrag=null;if(d.dragging)ignoreTabClickUntil=Date.now()+300;window.nativeJelajah.splitPreview(null).catch(()=>{})}closeMenus();document.activeElement?.blur();return}if(e.ctrlKey||e.metaKey){if(e.shiftKey&&e.key.toLowerCase()==='i'){e.preventDefault();devTools();return}if(e.shiftKey&&e.key.toLowerCase()==='n'){e.preventDefault();newPrivateWindow();return}if(e.shiftKey&&e.key.toLowerCase()==='m'&&storedSplit()){e.preventDefault();focusTile();return}if(e.key==='Tab'){e.preventDefault();cycleMRU(e.shiftKey?-1:1);return}if(e.shiftKey&&e.key.toLowerCase()==='l'){e.preventDefault();window.nativeJelajah.passwordFill().catch(()=>{});return}if(e.shiftKey&&e.key.toLowerCase()==='t'){e.preventDefault();restoreClosedTab();return}if(e.shiftKey&&e.key==='F6'&&liveSplit()){e.preventDefault();focusOtherPane();return}if(['+','=','-','0'].includes(e.key)){e.preventDefault();changeZoom(e.key==='-'?-1:1,e.key==='0');return}if(e.key.toLowerCase()==='f'){e.preventDefault();openFind();return}if(e.key.toLowerCase()==='p'){e.preventDefault();siteTool('print');return}if(e.key.toLowerCase()==='j'){e.preventDefault();openDownloads();return}if(e.key.toLowerCase()==='k'){e.preventDefault();openPalette();return}if(e.key.toLowerCase()==='l'){e.preventDefault();closeMenus();focusAddress()}if(e.key.toLowerCase()==='t'){e.preventDefault();newBrowserTab()}if(e.key.toLowerCase()==='w'){e.preventDefault();closeTab(active().id)}if(e.key.toLowerCase()==='r'){e.preventDefault();if(failedTabs.has(active().id)){retryError();return}if(['external','local-file'].includes(current().kind))window.nativeJelajah.reload(active().id,e.shiftKey);else renderPage(true)}}});
document.addEventListener('pointerdown',e=>{if(e.button===2&&e.target.closest('#sidebar,#webtoolbar'))return;if((overlayKind==='menu'||!$('menu').hidden)&&!$('menu').contains(e.target)&&!e.target.closest('[data-tab-menu]'))closeMenu()});
window.nativeJelajah.onEvent(event=>{
 if(event.type==='fullscreen'){fullscreenMode=!!event.fullscreen;updateBounds();return}if(event.type==='local-file'){addLocalFile(event.entry);return}if(event.type==='download-complete-sound'){playDownloadSound();return}
 if(event.type==='browser-action'){browserAction(event.action);return}
 if(event.type==='memory-status'){updateMemory(event);return}
 if(event.type==='tab-suspended'||event.type==='tab-resumed'){const t=state.tabs.find(x=>x.id===event.id);if(t){t.sleeping=event.type==='tab-suspended';save();for(const b of document.querySelectorAll('.tab-row [data-tab]'))if(b.dataset.tab===t.id)b.closest('.tab-row').classList.toggle('sleeping',t.sleeping);if(hoverOpen)refreshHover()}return}
 if(event.type==='split-link'){openLinkInSplit(event.id,event.url);return}
 if(event.type==='download-update'){updateDownloads(event);return}
 if(event.type==='find-result'){if(findOpen&&event.id===findTabId&&event.token===findToken){findMatches=event.matches;findOrdinal=event.ordinal;refreshFind()}return}
 if(event.type==='find-dismiss'){closeFind(false);return}
 if(event.type==='tab-audio'){const t=state.tabs.find(x=>x.id===event.id);if(t){audioMeta.set(t.id,event);if(!!t.muted!==!!event.muted){t.muted=!!event.muted;save()}patchAudio(t)}return}
 if(event.type==='password-status'){updatePasswords(event);return}
 if(event.type==='media-source'||event.type==='notification-source'){selectTab(event.id);return}if(event.type==='media-sessions'){mediaSessions=Array.isArray(event.sessions)?event.sessions:[];refreshMedia();return}
 if(event.type==='toolbar-reveal'){if(!zenMode&&state.toolbarAutoHide&&!autoToolbarOpen)openAutoToolbar(false);return}
 if(event.type==='toolbar-leave'){if(!toolbarEditing)closeAutoToolbar();return}
 if(event.type==='pane-focus'){const p=liveSplit();if(p&&Tiles.ids(p).includes(event.id)&&active().id!==event.id){state.activeBySpace[state.space]=event.id;save();closeMenus();renderChrome();shownKey=pageKey()}return}
 if(event.type==='loading'){if(event.loading){if(!loadingTabs.has(event.id))loadingTabs.set(event.id,Date.now())}else loadingTabs.delete(event.id);syncLoading();return}
 if(event.type==='navigation'){let t=state.tabs.find(x=>x.id===event.id);if(!t)return;let curr=current(t),url=event.url;if(!url||!/^https?:/.test(url)||curr.kind!=='external')return;if(event.reason==='link'&&curr.url!==url){t.entries=t.entries.slice(0,t.pos+1);t.entries.push({kind:'external',url,title:event.title||new URL(url).hostname,icon:'globe',desc:new URL(url).hostname});t.pos=t.entries.length-1}else if(event.reason==='requested'&&url!==curr.url)curr.url=url;let q=current(t);if(readerSessions.has(t.id)&&readerSessions.get(t.id).url!==q.url){clearReader(t.id);if(t.id===active().id)render(true)}if(q.url===url&&event.title)q.title=event.title;if(q.url===url&&event.favicon&&safeFavicon({favicon:event.favicon}))q.favicon=event.favicon;nativeMeta.set(t.id,event);rememberHistory(q,event.reason==='link'||event.reason==='requested');save();if(t.id===active().id||Tiles.ids(liveSplit()).includes(t.id)){shownKey=pageKey()}patchNativeChrome(t,q)}
 else if(event.type==='new-tab')addTab(normalize(event.url));
 else if(event.type==='address-blur'){
  if((event.at||0)>=lastAddressPointer){closeAutoToolbar();closePinned();closeMenu();const field=document.activeElement;omniboxFocus.reset();hideSuggestions();if(field?.matches('[data-omnibox]')){field.value=addressValue();field.blur()}}
 }
 else if(event.type==='dismiss-suggestions')hideSuggestions();
 else if(event.type==='overlay-event')handleOverlayEvent(event);
 else if(event.type==='shortcut'){if(event.key==='mru-next'||event.key==='mru-prev'){cycleMRU(event.key==='mru-prev'?-1:1);return}if(event.key==='mru-end'){endMRU();return}if(event.key==='mru-cancel'){endMRU(false);return}if(event.key==='restore-closed'){restoreClosedTab();return}if(event.key==='focus-other-pane'){focusOtherPane();return}if(event.key==='focus-tile'){focusTile();return}if(event.key==='zen'){toggleZen();return}if(['+','=','-','0'].includes(event.key)){changeZoom(event.key==='-'?-1:1,event.key==='0');return}if(event.key==='f'){openFind();return}if(event.key==='p'){siteTool('print');return}if(event.key==='j'){openDownloads();return}if(event.key==='k'){openPalette();return}if(event.key==='l'){closeMenus();focusAddress();}if(event.key==='t')newBrowserTab();if(event.key==='w'){closeMenus();closeTab(active().id);window.nativeJelajah.focusPage().catch(()=>{})}if(event.key==='r'||event.key==='hard-reload'){closeMenus();if(failedTabs.has(active().id))retryError();else if(['external','local-file'].includes(current().kind))window.nativeJelajah.reload(active().id,event.key==='hard-reload');else renderPage(true)}if(event.key==='back'||event.key==='forward'){closeMenus();back(event.key==='back'?-1:1)}}
 else if(event.type==='failed'){loadingTabs.delete(event.id);const t=state.tabs.find(x=>x.id===event.id);if(!t||!['external','local-file'].includes(current(t)?.kind))return;failedTabs.set(event.id,{description:event.description,url:event.url});clearReader(event.id);syncLoading();if(event.id===active().id||Tiles.ids(storedSplit()).includes(event.id))renderPage(true)}
 else if(event.type==='toast')toast(event.text)
});
// Grid masonry uses intrinsic card height, not decorative fixed heights.
let masonryFrame=0,masonryObserved=new Set();
function layoutMasonry(){masonryFrame=0;let currentCards=new Set(document.querySelectorAll('.masonry>.bento-card'));for(let old of masonryObserved)if(!currentCards.has(old)){masonryObserver.unobserve(old);masonryObserved.delete(old)}for(let card of currentCards){if(!masonryObserved.has(card)){masonryObserved.add(card);masonryObserver.observe(card)}let grid=card.parentElement,style=getComputedStyle(grid),row=Number.parseFloat(style.gridAutoRows)||4,gap=Number.parseFloat(style.rowGap)||12,span=Math.ceil((card.getBoundingClientRect().height+gap)/(row+gap));if(card.style.gridRowEnd!=='span '+span)card.style.gridRowEnd='span '+span}}
function queueMasonry(){if(!masonryFrame)masonryFrame=requestAnimationFrame(layoutMasonry)}
const masonryObserver=new ResizeObserver(queueMasonry);new MutationObserver(queueMasonry).observe($('page'),{childList:true,subtree:true});
if(!privateMode&&!sessionAuthority&&!save(true))setTimeout(()=>toast('Session storage unavailable.'),500);document.documentElement.dataset.theme=state.theme;applyWash();applyScale();render(true);syncWindowTheme();loadPasswords(true);queueMasonry();if(uncleanSession&&restoredSession)setTimeout(()=>toast('Previous session restored after an unclean exit.'),500);new ResizeObserver(updateBounds).observe($('page'));window.addEventListener('resize',()=>{updateBounds();if(mruCycle)refreshMRU();else if(findOpen)refreshFind();else if(commandOpen)refreshPalette();else if(hoverOpen)refreshHover();else if(autoToolbarOpen)refreshAutoToolbar(false);else if(overlayKind==='suggestions')hideSuggestions()});


 document.addEventListener('pointermove',e=>{if(state.toolbarAutoHide&&!autoToolbarOpen&&e.clientY>=document.querySelector('.webview').getBoundingClientRect().y&&e.clientY<=document.querySelector('.webview').getBoundingClientRect().y+8&&e.clientX>=document.querySelector('.webview').getBoundingClientRect().x)openAutoToolbar(false)});
