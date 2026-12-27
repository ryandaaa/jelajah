const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../../app/main/network/spotify-compat.cjs');
const base='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Jelajah/0.1.0-beta8 Chrome/156.0.8078.159 Electron/45.8.2 Safari/537.36';
test('exact Spotify HTTPS desktop compatibility only',()=>{
 assert(C.isSpotifyPage('https://open.spotify.com/playlist/test'));
 for(const u of ['http://open.spotify.com','https://open.spotify.com.evil.test','https://accounts.spotify.com','https://open.spotify.com@evil.test','https://example.test/open.spotify.com'])assert(!C.isSpotifyPage(u));
 const ua=C.userAgentFor('https://open.spotify.com/',true,base,'156.0.8078.159');
 assert(ua.includes('Chrome/156.0.0.0')&&!ua.includes('Electron')&&!ua.includes('Jelajah')&&ua.includes('Linux x86_64'));
 assert.equal(C.userAgentFor('https://open.spotify.com/',false,base,'156.0.8078.159'),base);
 assert.equal(C.userAgentFor('https://example.test/',true,base,'156.0.8078.159'),base);
});
test('protected media permission only for managed first-party Spotify main frame',()=>{
 const ok={enabled:true,managed:true,permission:'mediaKeySystem',requestingOrigin:'https://open.spotify.com',topURL:'https://open.spotify.com/playlist/test',isMainFrame:true};
 assert(C.allowsProtectedMedia(ok));
 for(const change of [{enabled:false},{managed:false},{permission:'media'},{isMainFrame:false},{isMainFrame:undefined},{requestingOrigin:'https://open.spotify.com.evil.test'},{requestingOrigin:'https://open.spotify.com:4444'},{topURL:'https://example.test'},{requestingOrigin:'http://open.spotify.com'},{requestingOrigin:'https://foo@open.spotify.com'}])assert(!C.allowsProtectedMedia({...ok,...change}),JSON.stringify(change));
});
test('capability check contains no playback or license calls',()=>{assert(C.probeSource.includes('requestMediaKeySystemAccess'));assert(!/createMediaKeys|generateRequest|fetch\(|new Audio|\.play\(/.test(C.probeSource))});
