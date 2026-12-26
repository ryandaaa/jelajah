'use strict';
const {contextBridge,ipcRenderer}=require('electron');
try{
 const scope=contextBridge.executeInMainWorld({func:()=>globalThis.registration.scope});
 if(new URL(scope).protocol==='https:'){
  contextBridge.exposeInMainWorld('__jelajahPushNotice',{show:(title,body,tag,silent)=>ipcRenderer.invoke('jelajah:push-worker-notice',{title,body,tag,silent})});
  contextBridge.executeInMainWorld({func:()=>{
   const proto=Object.getPrototypeOf(globalThis.registration),original=Object.getOwnPropertyDescriptor(proto,'showNotification');
   if(!original?.configurable||typeof original.value!=='function')return;
   Object.defineProperty(proto,'showNotification',{...original,value:async function(title,options={}){
    if(this!==globalThis.registration)return Reflect.apply(original.value,this,arguments);
    let result;try{result=await globalThis.__jelajahPushNotice.show(String(title).slice(0,180),String(options?.body||'').slice(0,1200),String(options?.tag||'').slice(0,100),options?.silent===true)}catch{return Reflect.apply(original.value,this,arguments)};
    if(result?.handled===false)return Reflect.apply(original.value,this,arguments);
    if(!result?.ok)throw new DOMException('Notification not permitted','NotAllowedError');
   }});
  }});
 }
}catch{}
