'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {routeWindowShortcut}=require('../../app/main/desktop/window-shortcuts.cjs');

function route(input,mode='') {
  const calls=[],event={preventDefault:()=>calls.push('prevent')};
  const handled=routeWindowShortcut(event,{type:'keyDown',...input},{
    overlayModeActive:mode,
    notify:(type,data)=>calls.push([type,data.key]),
    windowShortcut:key=>calls.push(key)
  });
  return {handled,calls};
}

test('window shortcuts preserve recognized navigation and MRU actions',()=>{
  assert.deepEqual(route({key:'Tab',control:true}),{handled:true,calls:['prevent','mru-next']});
  assert.deepEqual(route({key:'Tab',meta:true,shift:true}),{handled:true,calls:['prevent','mru-prev']});
  assert.deepEqual(route({key:'R',control:true,shift:true}),{handled:true,calls:['prevent','hard-reload']});
  assert.deepEqual(route({key:'r',control:true,isAutoRepeat:true}),{handled:true,calls:['prevent']});
  for(const key of ['l','k','w']) assert.deepEqual(route({key,control:true}),{handled:true,calls:['prevent',key]});
  assert.deepEqual(route({key:'Control',type:'keyUp'}),{handled:true,calls:[['shortcut','mru-end']]});
  assert.deepEqual(route({key:'Meta'}),{handled:false,calls:[['shortcut','mru-end']]});
  assert.deepEqual(route({key:'Escape'},'mru'),{handled:true,calls:['prevent',['shortcut','mru-cancel']]});
});

test('unrelated, shifted and Alt-modified shortcuts are not intercepted',()=>{
  for(const input of [{key:'a',control:true},{key:'Tab'},{key:'Tab',control:true,alt:true},{key:'l',control:true,shift:true},{key:'w',control:true,type:'keyUp'},{key:'Escape'},{key:'F11'},{key:'Meta',isAutoRepeat:true}]) {
    assert.deepEqual(route(input),{handled:false,calls:[]},JSON.stringify(input));
  }
});
