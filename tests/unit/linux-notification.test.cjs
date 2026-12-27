'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {requestFor,LinuxNotice}=require('../../app/main/desktop/linux-notification.cjs');
test('Freedesktop helper uses fixed executable arguments, plain body with markup escaped and no option injection',()=>{
 const req=requestFor({title:'--action=attack\0',body:'<b>plain & safe</b>',silent:true});assert.deepEqual(req,{title:'--action=attack',body:'&lt;b&gt;plain &amp; safe&lt;/b&gt;',silent:true});
});
test('notification helper acknowledges daemon ID, routes only default click and terminates on close',()=>{
 class Child extends EventEmitter{constructor(){super();this.stdout=new PassThrough();this.stdin=new PassThrough();this.killed=false}kill(signal){this.killed=signal;return true}}
 const child=new Child();let closed=0,shown=0,clicked=0;
 const n=new LinuxNotice({title:'fixture',body:'body'},{Notification:class{},helper:'/usr/bin/python3',spawnProcess:(file,args,opts)=>{assert.equal(file,'/usr/bin/python3');assert.equal(opts.shell,false);assert.equal(args.length,1);assert.ok(args[0].endsWith('linux-notification.py'));assert.ok(!args.includes('fixture'));return child}});
 n.on('show',()=>shown++);n.on('click',()=>clicked++);n.on('close',()=>closed++);n.show();
 child.stdout.write('42\nnot-action\ndefault\n');assert.equal(shown,1);assert.equal(clicked,1);n.close();assert.equal(closed,1);assert.equal(child.killed,'SIGINT');
});
