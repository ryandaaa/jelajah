// Trusted browser chrome declarations; shared state is owned by chrome.js.
function navigationHistoryMarkup(direction){
 const t=active(),indices=direction==='back'?Array.from({length:t.pos},(_,i)=>t.pos-1-i):Array.from({length:t.entries.length-t.pos-1},(_,i)=>t.pos+1+i);
 return '<div class="navigation-history-menu" role="menu" aria-label="'+(direction==='back'?'Back history':'Forward history')+'">'+indices.map(i=>{
  const e=t.entries[i];return '<button class="menu-row navigation-history-row" role="menuitem" data-action="navigation-history-jump" data-nav-index="'+i+'" title="'+E(e.url)+'"><span class="navigation-history-icon">'+iconFor(e)+'</span><span class="navigation-history-label"><strong>'+E(e.title||e.url)+'</strong><small>'+E(e.kind==='external'?(e.desc||e.url):'Jelajah')+'</small></span></button>'
 }).join('')+'</div>'
}
function sameMenuTrigger(key){const now=performance.now(),duplicate=lastMenuTrigger.key===key&&now-lastMenuTrigger.at<260;lastMenuTrigger={key,at:now};return duplicate}
function openPointerContext(key,html,x,y,width=235){
 if(overlayKind==='menu'&&menuFor===key&&contextAnchor&&Math.hypot(contextAnchor.x-x,contextAnchor.y-y)<8)return;
 // Retarget an already open native menu without hiding and repainting it.
 if(overlayKind!=='menu')closeMenus();else{sitePanel=null;siteAnchor=null;}
 menuFor=key;contextAnchor={x,y};showContextMenu(html,x,y,width)
}
function openNavigationHistory(direction,x,y){
 const t=active();if(!['back','forward'].includes(direction)||direction==='back'&&t.pos===0||direction==='forward'&&t.pos>=t.entries.length-1)return;
 openPointerContext('navigation:'+t.id+':'+direction,navigationHistoryMarkup(direction),x,y,310)
}
function jumpNavigationHistory(index){
 const t=active(),i=Number(index);if(!menuFor?.startsWith('navigation:'+t.id+':')||!Number.isInteger(i)||i<0||i>=t.entries.length||i===t.pos)return;
 const offset=i-t.pos;closeMenus();back(offset)
}
function sidebarContextMarkup(){const shortcut=(key)=>'<kbd class="menu-shortcut">'+key+'</kbd>';return '<div class="sidebar-context-marker"></div>'+menuRow('plus','New tab','new',shortcut('Ctrl T'))+menuRow('shield','New private window','private-window',shortcut('Ctrl Shift N'))+menuRow('reload','Reopen closed tab','restore-closed',shortcut('Ctrl Shift T'))+menuRow('search','Command palette','command-open',shortcut('Ctrl K'))+menuRow('search','Focus address','focus-address',shortcut('Ctrl L'))+menuRow('search','Find in page','find-open',shortcut('Ctrl F'))+menuRow('download','Downloads','downloads',shortcut('Ctrl J'))+'<div class="divider"></div>'+menuRow('history','History','history')+menuRow('bookmark','Bookmarks','library')+menuRow('settings','Settings','settings')}
function tabMenuMarkup(t){
 if(selectedTabs.has(t.id)&&selectedTabs.size>1)return selectionMenu();
 let menu=menuRow('pin',t.pinned?'Unpin':'Pin','pin-selected')+menuRow('copy','Duplicate tab','duplicate-selected')+menuRow('edit','Rename tab','rename-tab')+menuRow('copy','Copy URL','copy-selected')+menuRow('copy','Copy clean URL','clean-selected')+menuRow('globe','Open in default browser','external-selected')+menuRow('reload','Reload tab','reload-selected')+menuRow('close','Close tab','close-selected');
 if(current(t)?.kind==='external')menu+=menuRow(t.muted?'muted':'volume',t.muted?'Unmute tab':'Mute tab','mute-selected');const p=storedSplit(t.space),paired=p&&Tiles.ids(p).includes(t.id);
 if(paired)menu+=menuRow('split',focusedTile?.id===t.id?'Restore tiled view':'Focus tile','focus-tile')+menuRow('split','Focus other pane','split-focus')+menuRow('swap','Swap sibling panes','split-swap')+menuRow('close','Detach pane','split-detach')+menuRow('split','Exit tiled view','split-exit');
 if(current(t)?.kind==='external'){
  const candidates=tabs().filter(x=>x.id!==t.id&&current(x)?.kind==='external'&&(!paired||!Tiles.ids(p).includes(x.id)));
  if(candidates.length){const preferred=candidates.find(x=>x.id===active().id),ordered=preferred?[preferred,...candidates.filter(x=>x!==preferred)]:candidates;menu+='<div class="divider"></div><div class="split-menu-label">Split with</div><div class="split-candidates">'+ordered.map(x=>'<button class="menu-row split-choice" data-action="split-pick" data-split-tab="'+E(x.id)+'" title="'+E(current(x).title)+'">'+I('split')+'<span>'+E(current(x).title)+'</span></button>').join('')+'</div>'}
 }
 const candidates=mode=>TabActions.closeCandidates(tabs(),t.id,mode);
 if(candidates('others').length)menu+='<div class="divider"></div>'+menuRow('close','Close other tabs','bulk-others');
 if(candidates('below').length)menu+=menuRow('close','Close tabs below','bulk-below');
 if(candidates('duplicates').length)menu+=menuRow('copy','Merge duplicate tabs','bulk-duplicates');
 const spaces=state.spaces.filter(x=>x!==t.space);if(spaces.length)menu+='<div class="divider"></div><div class="split-menu-label">Move to workspace</div><div class="split-candidates">'+spaces.map(name=>'<button class="menu-row" data-move-tab="'+E(t.id)+'" data-move-space="'+E(name)+'">'+I('forward')+'<span>'+E(name)+'</span></button>').join('')+'</div>';return menu+'<div class="divider"></div>'+zoomControls(t)
}
function showMenu(html,rect){
 clearTimeout(menuCloseTimer);let m=$('menu');m.classList.remove('is-closing');
 if(state.collapsed||(rect.left??rect.x??0)>=document.querySelector('.webview').getBoundingClientRect().x){m.hidden=true;overlayKind='menu';let z=uiScale(),w=235*z,h=Math.min((html.includes('sidebar-context-marker')?370:html.includes('split-candidates')?438:html.includes('split-exit')?395:html.includes('zoom-row')?295:210)*z,innerHeight-20);window.nativeJelajah.overlay({mode:'menu',html:'<div class="menu-panel">'+html+'</div>',theme:state.theme,wash:state.wash,x:Math.max(5,Math.min(rect.left??rect.x??8,innerWidth-w-9)),y:Math.max(8,Math.min(rect.bottom??(rect.y+rect.height),innerHeight-h-8)),width:w,height:h,uiScale:uiScale()}).catch(()=>{});return}
 m.innerHTML=html;m.hidden=false;let z=uiScale(),width=Math.min(235,state.width-18);m.style.position='fixed';m.style.width=width+'px';m.style.minWidth='0';m.style.maxWidth=width+'px';m.style.zIndex='25';m.style.left=Math.max(8,Math.min((rect.left??rect.x??8)/z-100,state.width-width-8))+'px';m.style.right='auto';m.style.top=Math.max(7,Math.min((rect.bottom??(rect.y+rect.height))/z,innerHeight/z-Math.min(400,m.offsetHeight+10)))+'px';m.style.bottom='auto';
}
function selectedTabAction(a){const t=state.tabs.find(x=>x.id===menuFor);closeMenus();if(!t)return;if(a==='clean-selected'||a==='external-selected'){siteTool(a==='clean-selected'?'clean-url':'external-browser',t.id);return}if(a==='copy-selected'){window.nativeJelajah.copy(current(t).url).then(()=>toast('Address copied.'));return}if(a==='reload-selected'){if(failedTabs.has(t.id)){retryError(t.id);return}if(['external','local-file'].includes(current(t).kind))window.nativeJelajah.reload(t.id).then(ok=>{if(!ok)selectTab(t.id)}).catch(()=>{});else if(t.id===active().id)renderPage(true)}}
function siteMarkup(v){const labelFor=mode=>mode[0].toUpperCase()+mode.slice(1);const modes=['ask','allow','block'];const groups=Object.entries(siteLabels).map(([k,label])=>{const selected=modes.includes(v.permissions[k])?v.permissions[k]:'ask';return '<div class="site-perm-row"><span>'+label+'</span><div class="site-select"><button type="button" class="site-select-trigger" data-site-toggle="'+k+'" aria-label="'+label+': '+labelFor(selected)+'" aria-haspopup="menu" aria-expanded="false" aria-controls="site-choice-'+k+'" '+(!v.https?'disabled':'')+'><span>'+labelFor(selected)+'</span>'+I('down')+'</button><div class="site-select-items" id="site-choice-'+k+'" role="menu" aria-label="'+label+' permission" hidden>'+modes.map(mode=>'<button type="button" data-site-key="'+k+'" data-site-value="'+mode+'" role="menuitemradio" aria-checked="'+(selected===mode)+'" tabindex="-1"><span>'+labelFor(mode)+'</span>'+(selected===mode?I('check'):'')+'</button>').join('')+'</div></div></div>'}).join('');
 return '<div class="site-controls-panel"><div class="site-origin"><strong>'+E(v.origin)+'</strong><small>'+(v.https?'HTTPS connection':'HTTP · sensitive permissions blocked')+'</small></div><div class="site-section"><button class="menu-row" data-action="site-blocker" '+(!v.globalBlocking?'disabled':'')+'>'+I('shield')+'<span>Ad blocking</span><span class="end">'+(v.blocking?'On':v.globalBlocking?'Off':'Global off')+'</span></button><div class="site-perm-row"><span>Website zoom</span><span class="site-zoom">'+ico('minus','Zoom out','site-zoom-out')+'<span>'+Math.round(currentZoom()*100)+'%</span>'+ico('plus','Zoom in','site-zoom-in')+'</span></div></div><div class="divider"></div>'+groups+'<button class="menu-row" data-action="site-clear-data">'+I('trash')+'<span>Clear site data</span></button><button class="menu-row" data-action="site-reset">'+I('reload')+'<span>Reset permissions</span></button><p class="site-detail">Permission changes apply to new requests. Reload to end active media sessions.</p></div>'
}
function updateSiteMenu(v){if(!v||v.id!==active().id||!siteAnchor){closeMenu();return}sitePanel=v;menuFor='site';showContextMenu(siteMarkup(v),siteAnchor.x,siteAnchor.y,310)}
function openSiteMenu(rect){const id=active().id;closeMenus();siteAnchor={x:rect.x,y:rect.bottom??rect.y+rect.height+5*uiScale()};window.nativeJelajah.siteInfo(id).then(updateSiteMenu).catch(()=>{})}
function clearSite(){if(!sitePanel)return;const {id,origin}=sitePanel;closeMenus();window.nativeJelajah.clearSiteData(id,origin).then(v=>toast(v.message)).catch(()=>toast('Site data could not be cleared.'))}
function siteAction(key,value){if(!sitePanel||sitePanel.id!==active().id)return;window.nativeJelajah.siteChange(sitePanel.id,sitePanel.origin,key,value).then(updateSiteMenu).catch(()=>{})}
function siteBlocker(){if(!sitePanel?.globalBlocking)return;window.nativeJelajah.toggleSite(current().url).then(v=>{blockerState=v;return window.nativeJelajah.siteInfo(active().id)}).then(updateSiteMenu).catch(()=>{})}
function siteZoom(delta){if(!sitePanel)return;changeZoom(delta);window.nativeJelajah.siteInfo(active().id).then(updateSiteMenu).catch(()=>{})}
function showContextMenu(html,x,y,desiredWidth=235){
 const probe=document.createElement('div'),z=uiScale(),logicalWidth=desiredWidth;probe.className='menu-panel';probe.style.cssText='position:fixed;left:-10000px;top:0;visibility:hidden;width:'+logicalWidth+'px;max-width:'+logicalWidth+'px;min-width:0;max-height:'+((innerHeight-16)/z)+'px;overflow:auto';probe.innerHTML=html;document.body.append(probe);
 const r=probe.getBoundingClientRect(),w=Math.min(innerWidth-8,Math.ceil(r.width)),h=Math.min(innerHeight-8,Math.ceil(r.height+(desiredWidth===310?11:4)*z));probe.remove();
 const top=browserRect($('shell')).y+4;const px=Math.max(4,Math.min(x+w>innerWidth-4?x-w:x,innerWidth-w-4)),py=Math.max(top,Math.min(y+h>innerHeight-4?y-h:y,innerHeight-h-4));
 overlayKind='menu';window.nativeJelajah.overlay({mode:'menu',html:'<div class="menu-panel">'+html+'</div>',theme:state.theme,wash:state.wash,uiScale:z,x:px,y:py,width:w,height:h}).catch(()=>{})
}
function openTabMenu(id,button){let t=state.tabs.find(x=>x.id===id);if(!t)return;if(sameMenuTrigger('tab:'+id))return;if(menuFor===id){closeMenu();return}menuFor=id;const r=button.getBoundingClientRect();showContextMenu(tabMenuMarkup(t),r.right,r.bottom)}
function openZoomMenu(button){if(menuFor==='zoom'){closeMenu();return}menuFor='zoom';showMenu(zoomControls(),button.getBoundingClientRect())}
function closeMenu(hideNative=true){let m=$('menu');contextAnchor=null;menuFor=null;sitePanel=null;siteAnchor=null;if(!m.hidden){clearTimeout(menuCloseTimer);m.classList.add('is-closing');menuCloseTimer=setTimeout(()=>{m.hidden=true;m.classList.remove('is-closing')},100)}if(overlayKind==='menu'){overlayKind='';if(hideNative)window.nativeJelajah.hideOverlay(false).catch(()=>{})}}
function closeMenus(){endMRU(false);closeFind(false);closePalette(false);closeMenu();hideSuggestions();closeHover();closeAutoToolbar();closePinned();closeOverlay()}
