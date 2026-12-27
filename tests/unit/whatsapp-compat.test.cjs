const test=require('node:test'),assert=require('node:assert/strict'),{isWhatsAppPage,userAgentFor}=require('../../app/main/network/whatsapp-compat.cjs');
test('only official HTTPS WhatsApp Web hostname receives desktop compatibility',()=>{
 for(const u of ['https://web.whatsapp.com/','https://WEB.WHATSAPP.COM/path','https://web.whatsapp.com:8443/'])assert.equal(isWhatsAppPage(u),true,u);
 for(const u of ['http://web.whatsapp.com/','https://whatsapp.com/','https://www.web.whatsapp.com/','https://web.whatsapp.com.evil.test/','https://web.whatsapp.com@evil.test/','https://user@web.whatsapp.com/','file:///web.whatsapp.com','not a URL'])assert.equal(isWhatsAppPage(u),false,u);
});
test('uses real engine major; disabled and unrelated pages retain base UA',()=>{
 const base='Jelajah/0.1.0-beta13 Chrome/156.0.8078.159 Electron/45.8.2';
 let ua=userAgentFor('https://web.whatsapp.com/',true,base,'156.0.8078.159');
 assert.match(ua,/Chrome\/156\.0\.0\.0 Safari/);assert.doesNotMatch(ua,/Electron|Jelajah/);
 assert.equal(userAgentFor('https://web.whatsapp.com/',false,base,'156.0.8078.159'),base);
 assert.equal(userAgentFor('https://example.test/',true,base,'156.0.8078.159'),base);
});
