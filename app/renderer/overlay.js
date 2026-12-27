'use strict';
const omniboxFocus=JelajahOmniboxFocus.install(document);
const root=document.getElementById('overlay-root');let mode='',width=0,initialSidebarScroll=null,completionHosts=[];
const send=(kind,data={},value='',key='',rect=null)=>window.jelajahOverlay.send({kind,data,value,key,rect});
let sidebarDrag=null,sidebarDragSuppressUntil=0;
function dragPoint(e){return {x:e.clientX,y:e.clientY}}
function dragReorder(e,id){for(const r of root.querySelectorAll('.reorder-before,.reorder-after'))r.classList.remove('reorder-before','reorder-after');const rail=root.querySelector('.sidebar')?.getBoundingClientRect();if(!rail||e.clientX<rail.left||e.clientX>=rail.right)return {tab:id};const row=[...root.querySelectorAll('.tab-row')].find(r=>{const b=r.getBoundingClientRect();return e.clientY>=b.top&&e.clientY<b.bottom&&r.querySelector('[data-tab]')?.dataset.tab!==id});if(!row)return {tab:id};const b=row.getBoundingClientRect(),side=e.clientY<b.top+b.height/2?'before':'after';row.classList.add('reorder-'+side);return {tab:id,reorderTab:row.querySelector('[data-tab]').dataset.tab,reorderSide:side}}

function finishSidebarDrag(e,cancel=false){
 const d=sidebarDrag;if(!d||d.pointerId!==e.pointerId)return;sidebarDrag=null;
 if(d.dragging){sidebarDragSuppressUntil=Date.now()+400;send(cancel?'hover-drag-cancel':'hover-drag-end',dragReorder(e,d.id),'','',dragPoint(e));for(const r of root.querySelectorAll('.reorder-before,.reorder-after'))r.classList.remove('reorder-before','reorder-after');e.preventDefault()}
 else send(cancel?'hover-drag-cancel':'hover-drag-disarm',{tab:d.id},'','',dragPoint(e));
}
root.addEventListener('pointerdown',e=>{
 if(mode!=='sidebar'||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.target.closest('.hover-menu,.pinned-popover'))return;
 const b=e.target.closest('[data-tab]');if(!b)return;
 sidebarDrag={id:b.dataset.tab,pointerId:e.pointerId,x:e.clientX,y:e.clientY,dragging:false};
 send('hover-drag-arm',{tab:b.dataset.tab},'','',dragPoint(e));
 try{b.setPointerCapture(e.pointerId)}catch{}
});
document.addEventListener('pointermove',e=>{
 const d=sidebarDrag;if(!d||d.pointerId!==e.pointerId)return;
 if(!d.dragging&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>7)d.dragging=true;
 if(d.dragging){send('hover-drag-move',dragReorder(e,d.id),'','',dragPoint(e));e.preventDefault()}
});
document.addEventListener('pointerup',e=>finishSidebarDrag(e));
document.addEventListener('pointercancel',e=>finishSidebarDrag(e,true));
document.addEventListener('click',e=>{if(Date.now()<sidebarDragSuppressUntil&&e.target.closest('[data-tab]')){e.preventDefault();e.stopImmediatePropagation()}},true);

window.jelajahOverlay.onRender(spec=>{
 const same=mode===spec.mode&&!spec.fresh;mode=spec.mode;if(mode!=='sidebar'||!same)sidebarDrag=null;completionHosts=spec.completionHosts||[];const z=Number(spec.uiScale)||1;document.documentElement.style.zoom=String(z);document.documentElement.style.setProperty('--interface-scale',String(z));width=spec.width;document.documentElement.dataset.theme=spec.theme;document.documentElement.dataset.wash=spec.wash||'lavender';
 root.dataset.mode=mode;if(mode==='mru'){root.tabIndex=-1;root.focus({preventScroll:true})}else root.removeAttribute('tabindex');root.dataset.fresh=String(!!spec.fresh);root.style.setProperty('--overlay-width',(spec.width/z)+'px');root.style.height=(spec.height/z)+'px';root.style.setProperty('--canvas-width',((spec.canvasWidth||spec.width)/z)+'px');root.style.setProperty('--canvas-height',((spec.canvasHeight||spec.height)/z)+'px');
 // Preserve an address or workspace input during a refresh from navigation.
 const focusedSite=document.activeElement?.dataset?.siteToggle;
 let focused=document.activeElement?.matches('input')?{id:document.activeElement.id,value:document.activeElement.value,start:document.activeElement.selectionStart,end:document.activeElement.selectionEnd,direction:document.activeElement.selectionDirection}:null;
 // Keep the actual list node alive: character input must not restart its
 // entrance animation or flash a blank native surface.
 const prior=mode==='suggestions'&&same?root.querySelector('.suggestion-list'):null;const priorHoverMenu=mode==='sidebar'&&same?root.querySelector('.hover-menu'):null;
 const oldMenu=mode==='menu'&&same?root.querySelector('.menu-panel'):null;
 if(oldMenu){const template=document.createElement('template');template.innerHTML=spec.html;const next=template.content.querySelector('.menu-panel');if(next&&oldMenu.innerHTML!==next.innerHTML){const y=oldMenu.scrollTop;oldMenu.replaceChildren(...next.childNodes);oldMenu.scrollTop=y}}
 else if(mode==='find'&&same){const template=document.createElement('template');template.innerHTML=spec.html;const count=root.querySelector('.find-count'),incoming=template.content.querySelector('.find-count');if(count&&incoming){count.textContent=incoming.textContent;for(const action of ['find-prev','find-next']){const a=root.querySelector('[data-action='+action+']'),b=template.content.querySelector('[data-action='+action+']');if(a&&b)a.disabled=b.disabled}}else root.innerHTML=spec.html}
 else if(mode==='command'&&same){const template=document.createElement('template');template.innerHTML=spec.html;const list=root.querySelector('.command-results'),incoming=template.content.querySelector('.command-results');if(list&&incoming){list.replaceChildren(...incoming.childNodes);list.querySelector('.selected')?.scrollIntoView({block:'nearest'})}else root.innerHTML=spec.html}
 else if(prior){let template=document.createElement('template');template.innerHTML=spec.html;let y=prior.scrollTop;prior.replaceChildren(...template.content.firstElementChild.childNodes);prior.scrollTop=y}
 else if(same&&((mode==='sidebar'&&focused?.id==='hover-address')||(mode==='toolbar'&&focused?.id==='auto-address'))){
  // Keep the real input, selection and popup node alive on every keystroke.
  const template=document.createElement('template');template.innerHTML=spec.html;
  const form=root.querySelector('.address'),next=template.content.querySelector('.address');
  const existing=form?.querySelector('.suggestion-list'),incoming=next?.querySelector('.suggestion-list');
  if(existing&&incoming){const y=existing.scrollTop;existing.replaceChildren(...incoming.childNodes);existing.scrollTop=y}
  else if(existing)existing.remove();else if(incoming)form?.append(incoming);
  form?.querySelector('input')?.setAttribute('aria-expanded',String(!!incoming));
 }else if(mode==='sidebar'&&same&&focused?.id==='pinned-query'){
  const template=document.createElement('template');template.innerHTML=spec.html;
  const list=root.querySelector('.pinned-results'),incoming=template.content.querySelector('.pinned-results');
  if(list&&incoming){list.replaceChildren(...incoming.childNodes);}
  else root.innerHTML=spec.html;
 }else {root.innerHTML=spec.html;if(priorHoverMenu){const next=root.querySelector('.hover-menu');if(next&&priorHoverMenu.innerHTML===next.innerHTML){const y=priorHoverMenu.scrollTop;for(const k of ['contextX','contextY']){if(next.dataset[k]!==undefined)priorHoverMenu.dataset[k]=next.dataset[k];else delete priorHoverMenu.dataset[k]}next.replaceWith(priorHoverMenu);priorHoverMenu.scrollTop=y}}if(mode==='sidebar'){let list=root.querySelector('.tabs-scroll');if(list){
   // Keep identical scroll range despite the shorter horizontal footer.
   // The fixed-height root lays out even before its native view is shown.
   const target=spec.scrollTop||0;
   const max=Math.max(target,spec.railScrollMax||0);
   const extra=Math.max(0,max-(list.scrollHeight-list.clientHeight));
   initialSidebarScroll=target;
   if(extra){
    const spacer=document.createElement('div');spacer.className='hover-scroll-spacer';spacer.setAttribute('aria-hidden','true');spacer.style.height=(extra+2)+'px';list.append(spacer);
    const remainder=max-(list.scrollHeight-list.clientHeight);
    if(remainder>0)spacer.style.height=(extra+remainder+2)+'px';
    list.scrollTop=target;
    if(list.scrollTop<target-.25){spacer.style.height=(parseFloat(spacer.style.height)+Math.ceil(target-list.scrollTop))+'px';list.scrollTop=target}
   }else list.scrollTop=target;
  }}}

 if(mode==='sidebar'){const m=root.querySelector('.hover-menu[data-context-x]');if(m){m.style.right='auto';m.style.bottom='auto';m.style.width=Math.min(235,spec.width/z-20)+'px';m.style.maxHeight=Math.min(410,spec.height/z-16)+'px';const b=m.getBoundingClientRect(),x=Number(m.dataset.contextX),y=Number(m.dataset.contextY),maxW=spec.width-12*z;const px=Math.max(6*z,Math.min(x+b.width>maxW?x-b.width:x,maxW-b.width-6*z)),py=Math.max(6*z,Math.min(y+b.height>spec.height?y-b.height:y,spec.height-b.height-6*z));m.style.left=px/z+'px';m.style.top=py/z+'px'}}
 if(spec.focusFind===true&&mode==='find'){const n=root.querySelector('#find-query');n?.focus({preventScroll:true});n?.select()}
 if(spec.focusCommand===true&&mode==='command')root.querySelector('#command-query')?.focus({preventScroll:true});
 if(spec.focusAddress===true&&mode==='toolbar')omniboxFocus.select(document.getElementById('auto-address'));
 if(spec.focusPinned===true&&mode==='sidebar')root.querySelector('[data-pinned-filter]')?.focus();
 if(same&&focused?.id&&!spec.focusAddress&&!spec.focusPinned&&!spec.focusCommand&&!spec.focusFind){let input=document.getElementById(focused.id);if(input){
  // Same input node remains active; do not reset its focus or caret during
  // a popup repaint. Only restore if a structural refresh replaced it.
  if(input!==document.activeElement){input.value=focused.value;
   if(input.matches('[data-omnibox]'))omniboxFocus.restore(input,focused);
   else{input.focus({preventScroll:true});try{input.setSelectionRange(focused.start,focused.end,focused.direction)}catch{}}
  }
 }}
 if(mode==='menu'&&root.querySelector('#rename-tab-input')&&!same){root.querySelector('#rename-tab-input').focus();root.querySelector('#rename-tab-input').select()}
 if(mode==='menu'&&focusedSite){const trigger=[...root.querySelectorAll('[data-site-toggle]')].find(el=>el.dataset.siteToggle===focusedSite);trigger?.focus({preventScroll:true})}
 requestAnimationFrame(()=>{
  if(mode==='sidebar'&&initialSidebarScroll!==null){const list=root.querySelector('.tabs-scroll');if(list)list.scrollTop=initialSidebarScroll}
  window.jelajahOverlay.ready(spec.serial)
 });
 if(mode==='sidebar'&&root.querySelector('.space-form input')&&spec.html.includes('space-form'))root.querySelector('.space-form input')?.focus();
});
root.addEventListener('contextmenu',e=>{const nav=e.target.closest('.nav-controls [data-action]');if(nav&&['sidebar','toolbar'].includes(mode)){e.preventDefault();e.stopPropagation();send('nav-history-context',{action:nav.dataset.action},'','',{x:e.clientX,y:e.clientY,width:0,height:0});return}if(e.target.closest('.menu-panel')){e.preventDefault();return}if(mode==='toolbar'&&e.target.closest('.address')){e.preventDefault();send('address-context',{},'','',{x:e.clientX,y:e.clientY,width:0,height:0});return}if(mode!=='sidebar')return;e.preventDefault();const row=e.target.closest('.tab-row')?.querySelector('[data-tab]');send('sidebar-context',{tab:row?.dataset.tab||''},'','',{x:e.clientX,y:e.clientY,width:0,height:0})});
/* Local permission dropdown: only selection crosses the existing trusted IPC boundary. */
function siteChoiceOpen(){return root.querySelector('.site-select-trigger[aria-expanded="true"]')}
function closeSiteChoice(restore=false){const trigger=siteChoiceOpen();if(!trigger)return;trigger.setAttribute('aria-expanded','false');const list=trigger.nextElementSibling;if(list)list.hidden=true;if(restore)trigger.focus({preventScroll:true})}
function openSiteChoice(trigger,focus=false){
 if(trigger.disabled)return;closeSiteChoice();const list=trigger.nextElementSibling;if(!list)return;
 trigger.setAttribute('aria-expanded','true');list.hidden=false;list.classList.remove('opens-up');
 const bounds=root.querySelector('.menu-panel')?.getBoundingClientRect(),rect=list.getBoundingClientRect(),anchor=trigger.getBoundingClientRect();
 if(bounds&&rect.bottom>bounds.bottom-6&&anchor.top-bounds.top>=rect.height+6)list.classList.add('opens-up');
 if(focus)(list.querySelector('[aria-checked="true"]')||list.querySelector('button'))?.focus({preventScroll:true});
}
root.addEventListener('pointerdown',e=>{if(siteChoiceOpen()&&!e.target.closest('.site-select'))closeSiteChoice()});
root.addEventListener('click',e=>{
 let button=e.target.closest('button');
 if(mode==='sidebar'&&root.querySelector('.hover-menu')&&!e.target.closest('.hover-menu')&&!e.target.closest('[data-tab-menu]'))send('sidebar-context-dismiss');
 if(button?.matches('[data-site-toggle]')){e.preventDefault();if(button.getAttribute('aria-expanded')==='true')closeSiteChoice(true);else openSiteChoice(button);return}
 if(button?.matches('[data-site-key][data-site-value]'))closeSiteChoice(true);
 if(!button){if(mode==='toolbar'&&!e.target.closest('.auto-web-toolbar'))send('toolbar-dismiss');if(mode==='command'&&!e.target.closest('.command-card'))send('command-dismiss');return;}
 // Form buttons must let the form's submit event run.
 if(button.getAttribute('type')==='submit'||(button.closest('form')&&!button.dataset.action&&!button.dataset.suggestion))return;
 e.preventDefault();let r=button.getBoundingClientRect();send('click',{...button.dataset,...(button.dataset.tab?{tabModifier:e.shiftKey?'range':e.ctrlKey||e.metaKey?'toggle':''}:{})},'', '',{x:r.x,y:r.y,width:r.width,height:r.height});
});
root.addEventListener('pointerdown',e=>{if(e.target.matches('[data-media-seek]'))send('media-seek-start',{mediaId:e.target.dataset.mediaSeek})},true);
root.addEventListener('change',e=>{if(e.target.matches('[data-media-seek]'))send('media-seek',{mediaId:e.target.dataset.mediaSeek},e.target.value)});
root.addEventListener('scroll',e=>{if(mode==='sidebar'&&e.target.matches('.tabs-scroll')){
 // Initial browser layout may round the offset by one DIP. Only genuine
 // scroll gestures synchronize it back to the collapsed rail.
 if(initialSidebarScroll!==null&&Math.abs(e.target.scrollTop-initialSidebarScroll)<=2)return;
 initialSidebarScroll=null;send('scroll',{},String(e.target.scrollTop))
}},true);
root.addEventListener('wheel',()=>{initialSidebarScroll=null},{passive:true});
root.addEventListener('pointerdown',()=>{initialSidebarScroll=null},{passive:true});
root.addEventListener('pointerdown',e=>{if((mode==='suggestions'||mode==='sidebar'||mode==='toolbar')&&e.target.closest('[data-suggestion]'))e.preventDefault()});
root.addEventListener('submit',e=>{e.preventDefault();send('submit',{form:e.target.dataset.form},e.target.querySelector('input')?.value||'')});
root.addEventListener('input',e=>{if(mode==='find'&&e.target.id==='find-query'){send('find-query',{},e.target.value);return}if(mode==='command'&&e.target.id==='command-query'){send('command-query',{},e.target.value);return}if(e.target.matches('[data-pinned-filter]')){send('pinned-input',{},e.target.value);return}if(e.target.matches('input[data-omnibox],.address input'))send('input',{},JelajahCompletion.apply(e.target,e,completionHosts))});
root.addEventListener('focusin',e=>{if(mode==='toolbar'&&e.target.id==='auto-address')send('toolbar-focus')});
root.addEventListener('focusout',e=>{if(mode==='toolbar'&&e.target.id==='auto-address')send('toolbar-blur')});
document.addEventListener('keyup',e=>{if(e.key==='Control'||e.key==='Meta')send('mru-end')});
root.addEventListener('keydown',e=>{if(e.key==='F11'){e.preventDefault();send('click',{action:e.shiftKey&&(e.ctrlKey||e.metaKey)?'zen':'fullscreen'});return}if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='i'){e.preventDefault();send('click',{action:'devtools'});return}if(!e.repeat&&['Control','Meta'].includes(e.key))send('mru-end');if(e.altKey&&!e.ctrlKey&&!e.metaKey&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();send('click',{action:e.key==='ArrowLeft'?'back':'forward'});return}
 const choice=siteChoiceOpen();
 if(choice&&e.key==='Escape'){e.preventDefault();closeSiteChoice(true);return}
 if(choice&&e.key==='Tab'){closeSiteChoice(true);return}
 if(e.target.matches('[data-site-toggle]')&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();openSiteChoice(e.target,true);return}
 if(choice&&e.target.matches('[data-site-key][data-site-value]')&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const items=[...choice.nextElementSibling.querySelectorAll('button')],i=items.indexOf(e.target);items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:items.length-1))%items.length]?.focus({preventScroll:true});return}

 if((e.ctrlKey||e.metaKey)&&e.key==='Tab'){e.preventDefault();send('mru',{},'',e.shiftKey?'Previous':'Next');return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();send('click',{action:'find-open'});return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='j'){e.preventDefault();send('click',{action:'downloads'});return}
 if(mode==='find'&&e.key==='Enter'){e.preventDefault();send('find-key',{},'',e.shiftKey?'Previous':'Next');return}
 if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='t'){e.preventDefault();send('click',{action:'restore-closed'});return}
 if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='l'){e.preventDefault();send('click',{action:'password-fill'});return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();send('command-toggle');return}
 if(mode==='command'&&['ArrowDown','ArrowUp','Enter'].includes(e.key)){e.preventDefault();send('command-key',{},e.target.value||'',e.key);return}
 if(mode==='command'&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='l'){e.preventDefault();send('toolbar-shortcut');return}
 if(mode==='toolbar'&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='l'){e.preventDefault();omniboxFocus.select(document.getElementById('auto-address'));return}
 if(e.key==='Escape'){e.preventDefault();send('escape');return}
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){if(e.target.matches('.address input')){e.preventDefault();send('key',{},e.target.value,e.key)}}
});
document.documentElement.addEventListener('pointerleave',()=>{if(mode==='sidebar'){if(!sidebarDrag)send('leave')}else if(mode==='toolbar')send('toolbar-leave')});
document.addEventListener('pointerdown',()=>send('enter'),{passive:true});
