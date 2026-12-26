'use strict';
const {contextBridge,ipcRenderer}=require('electron');
// This session preload is not installed in private or file sessions. Main
// validates actual sender frame, origin, permission and registration on every
// call. No transport, private keys, filesystem or arbitrary IPC is exposed.
if(window.top===window&&location.protocol==='https:'&&ipcRenderer.sendSync('jelajah:web-push-enabled')){
 try{
  contextBridge.exposeInMainWorld('__jelajahWebPush',{request:(scope,op,key,endpoint)=>ipcRenderer.invoke('jelajah:web-push-request',{scope,op,key,endpoint})});
  contextBridge.executeInMainWorld({func:()=>{
   const rp=globalThis.ServiceWorkerRegistration?.prototype,pm=globalThis.PushManager?.prototype;
   const getter=rp&&Object.getOwnPropertyDescriptor(rp,'pushManager'),scopeGetter=rp&&Object.getOwnPropertyDescriptor(rp,'scope')?.get;
   if(!getter?.get||!getter.configurable||!pm||!scopeGetter)return;
   const managers=new WeakMap(),original={subscribe:pm.subscribe,getSubscription:pm.getSubscription,permissionState:pm.permissionState};
   Object.defineProperty(rp,'pushManager',{...getter,get:function(){const manager=Reflect.apply(getter.get,this,[]);managers.set(manager,Reflect.apply(scopeGetter,this,[]));return manager}});
   const bytes=v=>{
    if(typeof v==='string'){const b=atob(v.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(v.length/4)*4,'='));return Uint8Array.from(b,c=>c.charCodeAt(0))}
    if(ArrayBuffer.isView(v))return new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
    if(v instanceof ArrayBuffer)return new Uint8Array(v);
    throw new DOMException('Invalid application server key','InvalidAccessError')
   };
   const base64=v=>btoa(String.fromCharCode(...v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
   async function request(scope,op,key=null,endpoint=null){const result=await window.__jelajahWebPush.request(scope,op,key,endpoint);if(!result?.ok)throw new DOMException(result?.message||'Web Push unavailable','AbortError');return result.value}
   function subscription(row,scope){
    if(!row)return null;const o=Object.create(PushSubscription.prototype),key=bytes(row.key).buffer;
    Object.defineProperties(o,{endpoint:{value:row.endpoint,enumerable:true},expirationTime:{value:null,enumerable:true},options:{value:Object.freeze({userVisibleOnly:true,applicationServerKey:key})},getKey:{value:name=>['auth','p256dh'].includes(name)?bytes(row.keys[name]).buffer:null},toJSON:{value:()=>({endpoint:row.endpoint,expirationTime:null,keys:{auth:row.keys.auth,p256dh:row.keys.p256dh}})},unsubscribe:{value:()=>request(scope,'unsubscribe',null,row.endpoint)}});
    return o
   }
   Object.defineProperty(pm,'subscribe',{configurable:true,writable:true,value:async function(opts){
    const scope=managers.get(this);if(!scope)return Reflect.apply(original.subscribe,this,arguments);
    if(opts?.userVisibleOnly!==true)throw new DOMException('userVisibleOnly is required','NotAllowedError');
    if(!opts.applicationServerKey)throw new DOMException('VAPID key is required','NotSupportedError');
    const key=bytes(opts.applicationServerKey);if(key.length!==65||key[0]!==4)throw new DOMException('Invalid application server key','InvalidAccessError');
    if(Notification.permission!=='granted')throw new DOMException('Notification permission required','NotAllowedError');
    return subscription(await request(scope,'subscribe',base64(key)),scope)
   }});
   Object.defineProperty(pm,'getSubscription',{configurable:true,writable:true,value:async function(){const scope=managers.get(this);if(!scope)return Reflect.apply(original.getSubscription,this,arguments);if(Notification.permission!=='granted')return null;return subscription(await request(scope,'get'),scope)}});
   Object.defineProperty(pm,'permissionState',{configurable:true,writable:true,value:async function(){const scope=managers.get(this);if(!scope)return Reflect.apply(original.permissionState,this,arguments);return Notification.permission==='default'?'prompt':Notification.permission}});
  }});
 }catch{}
}
