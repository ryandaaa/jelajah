'use strict';
function eligible(t,now,idleMs,force=false){
 return !!t&&!t.visible&&!t.active&&!t.pinned&&!t.media&&!t.audible&&!t.downloading&&!t.dirty&&!t.loading&&!t.suspending&&(force||now-t.lastActive>=idleMs)
}
// Returns only a boolean, never form contents. Conservatively exclude embedded,
// interactive, or media documents to avoid discarding unsaved work.
function pageMaySleep(){
 if(document.querySelector('iframe,frame,object,embed,audio,video,[contenteditable]:not([contenteditable=false]),input[type=file]'))return false;
 for(const e of document.querySelectorAll('input,textarea,select')){
  if(e instanceof HTMLInputElement&&['checkbox','radio'].includes(e.type)){if(e.checked!==e.defaultChecked)return false}
  else if(e instanceof HTMLSelectElement){if([...e.options].some(x=>x.selected!==x.defaultSelected))return false}
  else if((e.value||'')!==(e.defaultValue||''))return false;
 }
 return true
}
module.exports={eligible,source:'('+pageMaySleep.toString()+')()'};
