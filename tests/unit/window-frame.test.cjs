'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {clientFrame,inset,overlayStyle}=require('../../app/main/desktop/window-frame.cjs');
test('Wayland frame selection preserves native X11 and other platforms',()=>{
 assert.equal(clientFrame('linux',{XDG_SESSION_TYPE:'wayland'},[]),true);
 assert.equal(clientFrame('linux',{WAYLAND_DISPLAY:'wayland-0'},[]),true);
 assert.equal(clientFrame('linux',{DISPLAY:':0'},[]),false);
 assert.equal(clientFrame('linux',{XDG_SESSION_TYPE:'wayland'},['--ozone-platform=x11']),false);
 assert.equal(clientFrame('linux',{},['--ozone-platform=wayland']),true);
 assert.equal(clientFrame('linux',{WAYLAND_DISPLAY:'wayland-0'},['--jelajah-window-frame=native']),false);
 assert.equal(clientFrame('linux',{},['--jelajah-window-frame=client']),true);
 assert.equal(clientFrame('darwin',{WAYLAND_DISPLAY:'wayland-0'},['--jelajah-window-frame=client']),false);
});
test('title bar inset removed in fullscreen and overlay colors remain legible',()=>{
 assert.equal(inset(true,false,800),32);
 assert.equal(inset(true,true,800),0);
 assert.equal(inset(false,false,800),0);
 assert.equal(overlayStyle('light').height,32);
 assert.notEqual(overlayStyle('dark').color,overlayStyle('light').color);
});
