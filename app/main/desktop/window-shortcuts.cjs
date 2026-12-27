'use strict';

// Route only browser-owned, window-local shortcuts.
function routeWindowShortcut(event,input,{notify,windowShortcut,overlayModeActive}){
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

module.exports = {routeWindowShortcut};
