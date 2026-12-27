'use strict';
const FRAME_HEIGHT=32;
function clientFrame(platform,env,args){
 if(platform!=='linux')return false;
 const value=name=>args.find(s=>s.startsWith('--'+name+'='))?.split('=')[1];
 const override=value('jelajah-window-frame');
 if(override==='native')return false;
 if(override==='client')return true;
 const ozone=value('ozone-platform');
 if(ozone==='x11')return false;
 if(ozone==='wayland')return true;
 return env.XDG_SESSION_TYPE==='wayland'||!!env.WAYLAND_DISPLAY;
}
function overlayStyle(theme){return {height:FRAME_HEIGHT,color:theme==='dark'?'#1c1c1e':'#f2f3f4',symbolColor:theme==='dark'?'#ededee':'#303036'}}
function inset(client,fullscreen,height){return client&&!fullscreen?Math.min(FRAME_HEIGHT,Math.max(0,height)):0}
module.exports={FRAME_HEIGHT,clientFrame,overlayStyle,inset};
