import os,sys,time,subprocess,threading,http.server,socketserver,json,ssl,tempfile,base64,hashlib,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=root/'stage/opt/jelajah'
profile=Path(tempfile.mkdtemp(prefix='jelajah-beta7-test-'))
cert=profile/'test.crt';key=profile/'test.key'
subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=www.youtube.com','-addext','subjectAltName=DNS:www.youtube.com,DNS:music.youtube.com,DNS:example.test,DNS:www.youtube.com.evil.test','-keyout',str(key),'-out',str(cert)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
pub=subprocess.check_output(['openssl','x509','-in',str(cert),'-pubkey','-noout'])
der=subprocess.check_output(['openssl','pkey','-pubin','-outform','der'],input=pub)
pin=base64.b64encode(hashlib.sha256(der).digest()).decode()
PAGE=b'''<!doctype html><meta charset="utf-8"><title>Controlled YouTube player fixture</title><script>
window.ytInitialPlayerResponse={videoDetails:{title:'Local fixture'},streamingData:{formats:[]},playerAds:[1],adPlacements:[1],adSlots:[1],adBreakHeartbeatParams:{token:'fixture'}};
window.early={initial:Object.keys(ytInitialPlayerResponse),parsed:Object.keys(JSON.parse('{"videoDetails":{},"playerAds":[1],"adSlots":[2]}')),generic:JSON.parse('{"name":"unrelated","adSlots":[1]}').adSlots.length,guard:!!window[Symbol.for('jelajah.youtube.guard.v1')],node:typeof require,electron:typeof process};
</script><div id="movie_player" class="html5-video-player"><video></video></div><p>Native, local simulated player. No real media.</p><script>
const video=document.querySelector('video'),player=document.querySelector('#movie_player');
let position=0;Object.defineProperties(video,{duration:{get:()=>20},currentTime:{get:()=>position,set:v=>{position=v}},seekable:{get:()=>({length:1,start:()=>0,end:()=>20})}});
video.playbackRate=1.25;video.muted=false;
window.startAd=()=>{player.classList.add('ad-showing');position=0;};window.endAd=()=>player.classList.remove('ad-showing');
window.playState=()=>({muted:video.muted,rate:video.playbackRate,time:video.currentTime});
window.startSkipAd=()=>{const b=document.createElement('button');b.className='ytp-ad-skip-button-modern';b.textContent='Skip';b.addEventListener('click',()=>{window.clicked=true;b.remove();window.endAd()});player.append(b);window.startAd()};
window.readPlayer=()=>fetch('/youtubei/v1/player').then(r=>r.json());
window.getAdResource=()=>fetch('/pagead/test').then(()=>true,()=>false);
window.xhrPlayer=()=>new Promise((resolve,reject)=>{let x=new XMLHttpRequest();x.open('GET','/youtubei/v1/player');x.responseType='json';x.onload=()=>resolve(x.response);x.onerror=reject;x.send()})
const phase=new URL(location.href).searchParams.get('phase')||'default';
const report=(kind,data)=>fetch('/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phase,kind,data})}).catch(()=>{});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const guarded=()=>!!window[Symbol.for('jelajah.youtube.guard.v1')];
let lastGuard=guarded();
setInterval(()=>{const now=guarded();if(now!==lastGuard){lastGuard=now;report('guard-change',{guard:now})}},250);
(async()=>{
 const payload=await readPlayer(),xhr=await xhrPlayer(),ad=await getAdResource();
 await report('early',{early:window.early,payload,xhr,networkAdAllowed:ad,before:playState()});
 if(early.guard){
  player.classList.add('ad-interrupting');await wait(700);const transition=playState();player.classList.remove('ad-interrupting');startAd();await wait(900);const during=playState();endAd();await wait(900);const after=playState();
  startSkipAd();await wait(1000);await report('fallback',{transition,during,after,clicked:!!window.clicked,final:playState()});
 }
})().catch(e=>report('error',{message:String(e)}));
</script>'''
reports=[]
class Handler(http.server.BaseHTTPRequestHandler):
 def do_POST(self):
  if self.path=='/report':
   entry=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))))
   reports.append(entry);print('report',entry,flush=True)
   self.send_response(200);self.end_headers()
  else:self.send_error(404)
 def do_GET(self):
  if self.path.startswith('/youtubei/v1/player'):body=json.dumps({'videoDetails':{'title':'Local fixture'},'streamingData':{'formats':[]},'adSlots':[1],'adBreakHeartbeatParams':{'a':1}}).encode();mime='application/json'
  elif self.path.startswith('/pagead/'):body=b'fixture ad resource';mime='text/plain'
  else:body=PAGE;mime='text/html'
  self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
 def log_message(self,*a):print('https fixture',a,flush=True)
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);sslctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);sslctx.load_cert_chain(cert,key);server.socket=sslctx.wrap_socket(server.socket,server_side=True);threading.Thread(target=server.serve_forever,daemon=True).start();port=server.server_address[1]
env=dict(os.environ,HOME=str(profile),XDG_CONFIG_HOME=str(profile/'config'),XDG_CACHE_HOME=str(profile/'cache'),XDG_DATA_HOME=str(profile/'data'))
log=open(root/'youtube-native.log','w')
rules='MAP www.youtube.com 127.0.0.1, MAP music.youtube.com 127.0.0.1, MAP example.test 127.0.0.1, MAP www.youtube.com.evil.test 127.0.0.1'
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9353','--no-proxy-server','--host-resolver-rules='+rules,'--ignore-certificate-errors-spki-list='+pin],env=env,stdout=log,stderr=log)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9353/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9353')
  for i in range(60):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.15)
  assert shell
  def wait_report(phase,kind,expected=None,timeout=15):
   until=time.monotonic()+timeout
   while time.monotonic()<until:
    r=next((r['data'] for r in reversed(reports) if r['phase']==phase and r['kind']==kind and (expected is None or expected(r['data']))),None)
    if r is not None:return r
    time.sleep(.2)
   raise AssertionError(('missing report',phase,kind,reports))
  def nav(host,phase):
   url=f'https://{host}:{port}/?phase={phase}'
   shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter')
   result=wait_report(phase,'early',timeout=25)
   assert shell.evaluate('current().url')==url
   return result
  def verified(report,enabled):
   e=report['early'];assert e['node']=='undefined' and e['electron']=='undefined',e
   assert e['generic']==1 and e['guard']==enabled,e
   assert ('playerAds' in e['initial'])!=enabled,e
   assert ('playerAds' in e['parsed'])!=enabled,e
   assert ('adSlots' in report['payload'])!=enabled,report
   assert ('adSlots' in report['xhr'])!=enabled,report
  report=nav('www.youtube.com','yt-on');verified(report,True)
  assert report['networkAdAllowed']==False
  assert shell.evaluate('window.nativeJelajah.blocker()')['youtubeBlocked']>=1
  assert report['before']=={'muted':False,'rate':1.25,'time':0}
  v=wait_report('yt-on','fallback');assert v['transition']=={'muted':False,'rate':1.25,'time':0},v;assert v['during']['muted'] and v['during']['rate']>=8 and v['during']['time']>=19,v
  assert v['after']['muted']==False and v['after']['rate']==1.25,v
  assert v['clicked'] and v['final']['rate']==1.25,v
  print('PASS early payload, network, fallback and playback restoration',flush=True)
  verified(nav('music.youtube.com','music-on'),True)
  verified(nav('example.test','other'),False)
  verified(nav('www.youtube.com.evil.test','lookalike'),False)
  verified(nav('www.youtube.com','yt-toggle'),True)
  # Wait until fallback completes before testing live removal.
  wait_report('yt-toggle','fallback')
  active=shell.evaluate('active().id')
  shell.locator('.sidebar [data-action=settings]').click();shell.wait_for_timeout(400)
  mode=shell.get_by_role('switch',name='Aggressive YouTube blocking')
  assert mode.get_attribute('aria-checked')=='true'
  mode.click();shell.wait_for_timeout(500)
  assert mode.get_attribute('aria-checked')=='false'
  wait_report('yt-toggle','guard-change',lambda d:d['guard']==False)
  shell.locator(f'.sidebar [data-tab="{active}"]').click()
  verified(nav('www.youtube.com','yt-off'),False)
  shell.locator('.sidebar [data-action=settings]').click();shell.wait_for_timeout(250)
  shell.get_by_role('switch',name='Aggressive YouTube blocking').click();shell.wait_for_timeout(500)
  wait_report('yt-off','guard-change',lambda d:d['guard']==True)
  shell.get_by_role('switch',name='Block ads and trackers').click();shell.wait_for_timeout(500)
  assert shell.get_by_role('switch',name='Aggressive YouTube blocking').is_disabled()
  wait_report('yt-off','guard-change',lambda d:d['guard']==False)
  shell.get_by_role('switch',name='Block ads and trackers').click();shell.wait_for_timeout(400)
  assert shell.get_by_role('switch',name='Aggressive YouTube blocking').get_attribute('aria-checked')=='true'
  shell.evaluate('document.activeElement?.blur()');shell.screenshot(path=str(root/'Jelajah-Beta9-Settings.png'))
  print('PASS both YouTube domains, other-site isolation, lookalike isolation, real Settings toggles, master off, no renderer Node globals',flush=True)
finally:
 proc.terminate()
 try:proc.wait(5)
 except:proc.kill()
 server.shutdown()
