'use strict';
const {originOf}=require('./site-permissions.cjs');
const cleanName=name=>String(name||'Display').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,70);
function createScreenShare({getActive,getWindow,getSources,showDialog}){
 let busy=false,pending=null;
 function valid(wc,origin,frame){
  try{return !!wc&&!wc.isDestroyed()&&getActive()===wc&&!!frame&&wc.mainFrame===frame&&originOf(wc.getURL())===origin&&originOf(frame.url)===origin&&!!getWindow()&&!getWindow().isDestroyed()}
  catch{return false}
 }
 async function permission(wc,origin,details){
  let frame;try{frame=wc?.mainFrame}catch{return false}
  if(busy||!origin||details?.isMainFrame!==true||!valid(wc,origin,frame)||!getWindow().isFocused())return false;
  // The Electron 45 permission request does not distinguish legacy
  // getUserMedia desktop constraints from modern getDisplayMedia.
  // Always require explicit, per-request consent; never persist a grant.
  pending=null;busy=true;
  try{
   const audio=Array.isArray(details.mediaTypes)&&details.mediaTypes.includes('audio');
   const r=await showDialog(getWindow(),{type:'warning',title:'Screen sharing',message:'Allow this website to capture your display?',detail:origin+'\n\nOnly continue if you initiated sharing. Older websites may begin sharing a screen directly'+(audio?', including system audio.':'.')+' Modern websites must also select a source.',buttons:['Cancel','Allow once'],defaultId:0,cancelId:0,noLink:true});
   if(r.response!==1||!valid(wc,origin,frame))return false;
   pending={wc,origin,frame,until:Date.now()+30000};return true
  }catch{return false}finally{busy=false}
 }
 async function select(request){
  const grant=pending;pending=null;
  if(busy||!grant||Date.now()>grant.until||request?.userGesture!==true||request.videoRequested!==true||request.frame!==grant.frame||originOf(request.securityOrigin)!==grant.origin||!valid(grant.wc,grant.origin,grant.frame))return null;
  busy=true;
  try{
   const raw=await getSources({types:['screen','window'],thumbnailSize:{width:0,height:0},fetchWindowIcons:false});
   if(!valid(grant.wc,grant.origin,grant.frame)||!Array.isArray(raw))return null;
   const found=new Set(),sources=raw.filter(s=>s&&typeof s.id==='string'&&/^(screen|window):/.test(s.id)&&!found.has(s.id)&&found.add(s.id));
   if(!sources.length)return null;
   // On Wayland/PipeWire the OS picker normally returns one chosen source.
   // Confirm that exact source even if the system picker was unavailable.
   // No source enumeration or thumbnails are exposed to website JavaScript.
   const size=5;let offset=0;
   while(valid(grant.wc,grant.origin,grant.frame)){
    const page=sources.slice(offset,offset+size);
    const buttons=['Cancel',...page.map(s=>(s.id.startsWith('screen:')?'Screen: ':'Window: ')+cleanName(s.name))];
    if(offset>0)buttons.push('Previous');if(offset+size<sources.length)buttons.push('More');
    const r=await showDialog(getWindow(),{type:'question',title:'Choose what to share',message:'Choose a display to share with this website.',detail:grant.origin+'\n\nOnly the selected video is granted. System audio is not shared by this picker.',buttons,defaultId:0,cancelId:0,noLink:true});
    if(!valid(grant.wc,grant.origin,grant.frame)||r.response===0)return null;
    if(r.response>=1&&r.response<=page.length)return {video:page[r.response-1]};
    if(buttons[r.response]==='More'){offset+=size;continue}
    if(buttons[r.response]==='Previous'){offset-=size;continue}return null
   }
   return null
  }catch{return null}finally{busy=false}
 }
 return {permission,select}
}
module.exports={createScreenShare};
