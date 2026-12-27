'use strict';
// Report the actual Chromium version using its desktop compatibility UA.
// This does not emulate hardware, falsify EME capabilities, or bypass DRM.
function isSpotifyPage(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='open.spotify.com'&&!u.username&&!u.password}catch{return false}}
function desktopUA(chromiumVersion){
 const major=String(chromiumVersion).match(/^\d+/)?.[0];
 if(!major)throw Error('Unknown Chromium version');
 return 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/'+major+'.0.0.0 Safari/537.36';
}
function userAgentFor(url,enabled,base,chromiumVersion){return enabled&&isSpotifyPage(url)?desktopUA(chromiumVersion):base}
function exactSpotifyOrigin(value){try{return new URL(value).origin==='https://open.spotify.com'&&isSpotifyPage(value)}catch{return false}}
function allowsProtectedMedia({enabled,managed,permission,requestingOrigin,topURL,isMainFrame}){
 return !!enabled&&!!managed&&permission==='mediaKeySystem'&&isMainFrame===true&&exactSpotifyOrigin(requestingOrigin)&&exactSpotifyOrigin(topURL);
}
// Capability query only: no MediaKeys creation, license, media request or playback.
const probeSource=`(async()=>{
 if(typeof navigator.requestMediaKeySystemAccess!=='function')return {status:'unavailable'};
 try{
  await navigator.requestMediaKeySystemAccess('com.widevine.alpha',[{initDataTypes:['cenc'],distinctiveIdentifier:'optional',persistentState:'optional',sessionTypes:['temporary'],audioCapabilities:[{contentType:'audio/mp4; codecs="mp4a.40.2"'}]}]);
  return {status:'supported'};
 }catch(e){return {status:e?.name==='NotSupportedError'?'unsupported':e?.name==='NotAllowedError'?'denied':'error'}}
})()`;
module.exports={isSpotifyPage,desktopUA,userAgentFor,exactSpotifyOrigin,allowsProtectedMedia,probeSource};
