'use strict';
// Called in an isolated renderer world solely after the user selects a saved
// account in a native browser menu. Never submit a form automatically.
function fillLogin(expected,username,password){
 if(window.top!==window||location.protocol!=='https:'||location.origin!==expected)return false;
 const visible=x=>x instanceof HTMLInputElement&&!x.disabled&&!x.readOnly&&x.getClientRects().length>0&&getComputedStyle(x).visibility!=='hidden';
 const fields=[...document.querySelectorAll('input[type=password]')].filter(x=>visible(x)&&x.autocomplete!=='new-password');
 if(fields.length!==1)return false;
 const pwd=fields[0],scope=pwd.form||document;
 if(pwd.form){try{if(new URL(pwd.form.action||location.href,location.href).origin!==expected)return false}catch{return false}}
 const names=[...scope.querySelectorAll('input')].filter(x=>visible(x)&&['text','email','tel'].includes(x.type)&&x.autocomplete!=='one-time-code');
 const user=names.find(x=>x.autocomplete==='username')||names.find(x=>x.type==='email')||(names.length===1?names[0]:null);
 if(username&&!user)return false;
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
 function set(field,value){setter.call(field,value);field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}))}
 if(user)set(user,username);set(pwd,password);return true;
}
function source(origin,username,password){return '('+fillLogin.toString()+')('+[origin,username,password].map(JSON.stringify).join(',')+')'}
module.exports={source};
