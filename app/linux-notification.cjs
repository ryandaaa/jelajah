'use strict';
// Use the Freedesktop notification D-Bus API (same daemon as notify-send).
// Message text is written to a private pipe, never exposed in process argv.
const fs=require('node:fs'),{spawn}=require('node:child_process'),{EventEmitter}=require('node:events');
const path=require('node:path'),HELPER='/usr/bin/python3',SCRIPT=path.join(__dirname,'linux-notification.py');
function available(platform=process.platform,file=HELPER){try{if(platform!=='linux')return false;fs.accessSync(file,fs.constants.X_OK);return fs.statSync(file).isFile()&&fs.statSync(SCRIPT).isFile()}catch{return false}}
const plain=(value,max)=>String(value??'').replace(/\0/g,'').slice(0,max);
const markupEscape=value=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function requestFor(options){return {title:plain(options.title,256),body:markupEscape(plain(options.body,1200)),silent:options.silent===true}}
class LinuxNotice extends EventEmitter{
 constructor(options,{Notification,helper=HELPER,spawnProcess=spawn}){super();this.options=options;this.Notification=Notification;this.helper=helper;this.spawnProcess=spawnProcess;this.child=null;this.native=null;this.closed=false;this.shown=false;this.attemptedFallback=false;this.timer=null;this.output=''}
 fallback(){
  if(this.closed||this.shown||this.attemptedFallback)return;this.attemptedFallback=true;clearTimeout(this.timer);
  try{const n=new this.Notification(this.options);this.native=n;n.on('show',()=>this.markShown());n.on('click',()=>{if(!this.closed)this.emit('click')});n.on('close',()=>this.markClosed());n.on('failed',()=>{if(!this.closed)this.emit('failed')});n.show()}catch{if(!this.closed)this.emit('failed')}
 }
 markShown(){if(this.closed||this.shown)return;this.shown=true;clearTimeout(this.timer);this.timer=setTimeout(()=>this.close(),20000);this.timer.unref?.();this.emit('show')}
 markClosed(){if(this.closed)return;this.closed=true;clearTimeout(this.timer);this.emit('close')}
 show(){
  if(this.closed||this.child||this.native)return;
  try{
   const child=this.spawnProcess(this.helper,[SCRIPT],{stdio:['pipe','pipe','ignore'],windowsHide:true,shell:false});this.child=child;child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(requestFor(this.options))+'\n');
   child.stdout.on('data',chunk=>{if(this.closed||this.child!==child)return;this.output+=String(chunk);if(this.output.length>1024){this.close();return}let newline;while((newline=this.output.indexOf('\n'))>=0){const line=this.output.slice(0,newline).trim();this.output=this.output.slice(newline+1);if(/^\d{1,10}$/.test(line)&&Number(line)>0)this.markShown();else if(line==='default'&&this.shown)this.emit('click')}});
   const finish=()=>{if(this.child!==child||this.closed)return;this.child=null;if(this.shown)this.markClosed();else this.fallback()};
   child.once('error',finish);child.once('close',finish);
   this.timer=setTimeout(()=>{if(!this.shown&&!this.closed&&this.child===child){this.child=null;try{child.kill('SIGINT')}catch{}this.fallback()}},3000);this.timer.unref?.()
  }catch{this.fallback()}
 }
 close(){if(this.closed)return;const n=this.native,c=this.child;this.child=null;this.markClosed();try{c?.kill('SIGINT')}catch{}try{n?.close()}catch{}}
}
function createNotice(options,Notification){return available()?new LinuxNotice(options,{Notification}):new Notification(options)}
function supported(Notification){return available()||Notification.isSupported()}
module.exports={available,requestFor,LinuxNotice,createNotice,supported};
