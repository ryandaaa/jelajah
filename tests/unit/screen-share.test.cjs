'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createScreenShare}=require('../../app/main/privacy/screen-share.cjs');
const origin='https://meet.example.test';
function fixture(answers=[],opts={}){
 const frame={url:origin+'/room'},wc={mainFrame:frame,getURL:()=>frame.url,isDestroyed:()=>false};
 const win={isFocused:()=>opts.focus!==false,isDestroyed:()=>false};let active=wc,dialogs=[],enumerations=0;
 const sources=[{id:'screen:0:0',name:'Main display',thumbnail:'never exposed to website'},{id:'window:5:0',name:'Editor'}];
 const share=createScreenShare({getActive:()=>active,getWindow:()=>win,getSources:async options=>{enumerations++;assert.equal(options.thumbnailSize.width,0);return sources},showDialog:async(_parent,o)=>{dialogs.push(o);return {response:answers.shift()??0}}});
 const permission=()=>share.permission(wc,origin,{isMainFrame:true,mediaTypes:['video']});
 const request={frame,securityOrigin:origin,videoRequested:true,userGesture:true};
 return {frame,wc,win,share,permission,request,dialogs,sources,enumerations:()=>enumerations,hide:()=>active=null}
}
test('display capture is denied by default, cancel never enumerates sources',async()=>{
 const f=fixture([0]);assert.equal(await f.share.select(f.request),null);
 assert.equal(await f.permission(),false);assert.equal(await f.share.select(f.request),null);assert.equal(f.enumerations(),0);
});
test('requires explicit fresh consent and an exact source selection, never chooses first automatically',async()=>{
 const f=fixture([1,2]);assert(await f.permission());assert.deepEqual(await f.share.select(f.request),{video:f.sources[1]});
 assert.equal(f.dialogs.length,2);assert.equal(f.enumerations(),1);assert.equal(await f.share.select(f.request),null);
});
test('capture denied for background, cross-origin, child frames or absent gesture',async()=>{
 let f=fixture([1]);assert.equal(await f.share.permission(f.wc,origin,{isMainFrame:false}),false);assert.equal(await f.share.permission(f.wc,'https://unrelated.test',{isMainFrame:true}),false);
 f.hide();assert.equal(await f.permission(),false);
 f=fixture([1]);assert(await f.permission());assert.equal(await f.share.select({...f.request,userGesture:false}),null);assert.equal(f.enumerations(),0);
 f=fixture([1]);assert(await f.permission());f.frame.url='https://different.test/';assert.equal(await f.share.select(f.request),null);
 f=fixture([1],{focus:false});assert.equal(await f.permission(),false);
});
test('second picker cancellation does not grant any selected source or audio',async()=>{
 const f=fixture([1,0]);assert(await f.permission());assert.equal(await f.share.select({...f.request,audioRequested:true}),null);
 assert.equal(f.enumerations(),1);
});
