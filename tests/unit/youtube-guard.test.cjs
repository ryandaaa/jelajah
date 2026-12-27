const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const Y=require('../../app/main/network/youtube-guard.cjs');
test('exact HTTPS site scope; lookalikes and non-YouTube rejected',()=>{
 for(const h of ['https://youtube.com/','https://www.youtube.com/watch?v=x','https://music.youtube.com/','https://m.youtube.com/'])assert(Y.isYouTube(h));
 for(const h of ['http://youtube.com','https://youtube.com.evil.test','https://evil.test/youtube.com','https://www.youtube.com@evil.test'])assert(!Y.isYouTube(h));
});
test('targeted network blocking never blocks player API or media CDN',()=>{
 const origin='https://music.youtube.com/';
 for(const url of ['https://ad.doubleclick.net/a','https://www.youtube.com/pagead/a','https://music.youtube.com/api/stats/ads','https://www.youtube.com/get_midroll_info'])assert(Y.isYouTubeAdRequest(origin,url),url);
 for(const url of ['https://video.googlevideo.com/videoplayback','https://www.youtube.com/youtubei/v1/player','https://www.youtube.com/watch?v=x','https://doubleclick.net.evil.test/','https://www.youtube.com/youtubei/v1/browse'])assert(!Y.isYouTubeAdRequest(origin,url),url);
 assert(!Y.isYouTubeAdRequest('https://example.test','https://www.youtube.com/pagead/a'));
});
function sandbox(host='www.youtube.com',protocol='https:'){
 const x={location:{hostname:host,protocol,href:protocol+'//'+host+'/'},URL,document:{readyState:'loading',addEventListener(){},removeEventListener(){}},setTimeout,clearTimeout,setInterval,clearInterval};
 x.window=x;x.top=x;vm.createContext(x);return x;
}
test('document-start player data filtered; unrelated JSON remains intact; stop restores hooks',()=>{
 const x=sandbox();vm.runInContext('globalThis.original=JSON.parse',x);
 vm.runInContext(Y.source(true),x);
 const result=vm.runInContext(`ytInitialPlayerResponse={videoDetails:{title:"test"},playerAds:[1],adSlots:[2],adBreakHeartbeatParams:{a:1}};JSON.stringify({initial:ytInitialPlayerResponse,parsed:JSON.parse('{"streamingData":{"formats":[]},"adPlacements":[1],"adBreakHeartbeatParams":{"a":1}}'),other:JSON.parse('{"name":"unrelated","adSlots":[1]}')})`,x);
 const j=JSON.parse(result);assert.deepEqual(j.initial,{videoDetails:{title:'test'}});assert.deepEqual(j.parsed,{streamingData:{formats:[]}});assert.deepEqual(j.other,{name:'unrelated',adSlots:[1]});
 vm.runInContext(Y.source(false),x);assert(vm.runInContext('JSON.parse===original',x));
 assert(vm.runInContext('JSON.parse(\'{"videoDetails":{},"playerAds":[1]}\').playerAds.length===1',x));
});
test('disabled, non-YouTube, and excluded YouTube leave JSON untouched',()=>{
 for(const [host,enabled,excluded] of [['example.test',true,[]],['www.youtube.com.evil.test',true,[]],['www.youtube.com',false,[]],['www.youtube.com',true,['www.youtube.com']]]){
  const x=sandbox(host);vm.runInContext('globalThis.original=JSON.parse',x);vm.runInContext(Y.source(enabled,excluded),x);assert(vm.runInContext('JSON.parse===original',x));
 }
});
