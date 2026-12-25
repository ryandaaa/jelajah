'use strict';
const {execFile}=require('node:child_process');
function x11Variant(win,theme){
 return new Promise(resolve=>{
  if(process.platform!=='linux'||!process.env.DISPLAY||process.env.XDG_SESSION_TYPE==='wayland'||process.env.WAYLAND_DISPLAY||!win||win.isDestroyed())return resolve(false);
  let handle;
  try{const b=win.getNativeWindowHandle();handle='0x'+(b.length>=8?b.readBigUInt64LE(0):BigInt(b.readUInt32LE(0))).toString(16)}catch{return resolve(false)}
  // The X11 property is set on Jelajah's own window, never global desktop settings.
  execFile('xprop',['-id',handle,'-f','_GTK_THEME_VARIANT','8u','-set','_GTK_THEME_VARIANT',theme],{timeout:1000},err=>resolve(!err));
 });
}
module.exports={x11Variant};
