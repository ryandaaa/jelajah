'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('jelajahOverlay',{
 onRender:fn=>ipcRenderer.on('jelajah-overlay:render',(_,spec)=>fn(spec)),
 ready:n=>ipcRenderer.send('jelajah-overlay:paint-ready',n),
 send:msg=>ipcRenderer.send('jelajah-overlay:event',msg)
});
