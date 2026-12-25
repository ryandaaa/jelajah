"use strict";
const {desktopUA}=require("./spotify-compat.cjs");
// Only identify the genuine Chromium engine to the official WhatsApp Web
// host; do not alter permissions, TLS, page JavaScript, code verification,
// linked-device authentication, or E2EE.
function isWhatsAppPage(value){
 try{const u=new URL(value);return u.protocol==="https:"&&u.hostname==="web.whatsapp.com"&&!u.username&&!u.password}catch{return false}
}
function userAgentFor(url,enabled,base,chromiumVersion){return enabled&&isWhatsAppPage(url)?desktopUA(chromiumVersion):base}
module.exports={isWhatsAppPage,userAgentFor};
