'use strict';
const {spawn}=require('node:child_process'),path=require('node:path');
function createMpris(onAction){
 let child=null,failed=false,last='',buf='';
 function stop(){const c=child;child=null;if(c){try{c.stdin.end('{"type":"shutdown"}\n')}catch{}setTimeout(()=>{if(!c.killed)try{c.kill()}catch{}},500).unref()}last=''}
 function update(row){
  if(!row){stop();failed=false;return}if(failed||process.platform!=='linux'||!process.env.DBUS_SESSION_BUS_ADDRESS)return;
  const safe={id:String(row.id),title:String(row.title||'').slice(0,160),artist:String(row.artist||'').slice(0,100),playing:!!row.playing,previous:!!row.previous,next:!!row.next};
  const line=JSON.stringify({type:'update',row:safe})+'\n';
  if(!child){try{const c=spawn('/usr/bin/python3',[path.join(__dirname,'mpris-bridge.py'),String(process.pid)],{stdio:['pipe','pipe','ignore'],env:process.env});child=c;buf='';
   c.stdout.on('data',chunk=>{buf+=chunk.toString();if(buf.length>80000)buf='';let i;while((i=buf.indexOf('\n'))>=0){let msg;try{msg=JSON.parse(buf.slice(0,i))}catch{}buf=buf.slice(i+1);if(msg&&['raise','toggle','play','pause','previous','next'].includes(msg.action)&&typeof msg.id==='string')onAction(msg)}})
   c.on('error',()=>{if(child===c){child=null;failed=true}});c.on('exit',()=>{if(child===c){child=null;failed=true}});c.stdin.on('error',()=>{});last=''
  }catch{failed=true;return}}
  if(line!==last&&child){last=line;try{child.stdin.write(line)}catch{}}
 }
 return {update,stop};
}
module.exports={createMpris};
