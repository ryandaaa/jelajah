'use strict';
(() => {
 const api=window.nativeJelajah,titlebar=document.getElementById('window-titlebar');
 if(!api?.clientFrame?.()||!titlebar)return;
 const root=document.documentElement,caption=titlebar.querySelector('.window-caption span'),button=titlebar.querySelector('.fallback-close');
 const wco=navigator.windowControlsOverlay;
 let full=false;
 button.innerHTML=JelajahLucide.icon('close');
 button.addEventListener('click',()=>api.closeWindow());
 const render=()=>{
  const changed=root.classList.contains('client-frame')===full;
  root.classList.toggle('client-frame',!full);
  titlebar.hidden=full;
  caption.textContent=document.title;
  const area=wco?.getTitlebarAreaRect?.();
  const fallback=!wco?.visible||!area||area.width>=innerWidth-4;
  titlebar.dataset.fallback=String(fallback);
  button.hidden=!fallback||full;
  if(changed)requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
 };
 new MutationObserver(()=>{caption.textContent=document.title}).observe(document.querySelector('title'),{childList:true,subtree:true});
 wco?.addEventListener('geometrychange',render);
 api.onEvent(e=>{if(e.type==='fullscreen'){full=!!e.fullscreen;render()}});
 api.fullscreenInfo().then(v=>{full=!!v;render()}).catch(()=>{});
 render();
})();
