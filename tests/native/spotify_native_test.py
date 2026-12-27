import os,time,subprocess,threading,http.server,json,ssl,tempfile,base64,hashlib,urllib.request
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=root/'stage/opt/jelajah'
profile=Path(tempfile.mkdtemp(prefix='jelajah-beta8-test-'))
cert=profile/'test.crt';key=profile/'test.key'
subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=open.spotify.com','-addext','subjectAltName=DNS:open.spotify.com,DNS:example.test,DNS:open.spotify.com.evil.test','-keyout',str(key),'-out',str(cert)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
pub=subprocess.check_output(['openssl','x509','-in',str(cert),'-pubkey','-noout'])
pin=base64.b64encode(hashlib.sha256(subprocess.check_output(['openssl','pkey','-pubin','-outform','der'],input=pub)).digest()).decode()
PAGE=b'''<!doctype html><meta charset="utf-8"><title>Controlled desktop identity fixture</title><script>
const phase=new URL(location.href).searchParams.get('phase');
const info={phase,ua:navigator.userAgent,mobile:navigator.userAgentData?.mobile??null,platform:navigator.userAgentData?.platform??null,secure:isSecureContext,node:typeof require,electron:typeof process};
(async()=>{
 try{
  if(!navigator.requestMediaKeySystemAccess)info.widevine='unavailable';
  else {await navigator.requestMediaKeySystemAccess('com.widevine.alpha',[{initDataTypes:['cenc'],audioCapabilities:[{contentType:'audio/mp4; codecs="mp4a.40.2"'}],sessionTypes:['temporary']}]);info.widevine='supported';}
 }catch(e){info.widevine=e.name}
 await fetch('/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(info)});
})();
</script><p>Desktop identity and encrypted-media capability fixture. No media or license requests.</p>'''
reports=[];headers={}
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  query=parse_qs(urlparse(self.path).query);phase=query.get('phase',[None])[0]
  if self.path.startswith('/redirect'):
   dest=query['dest'][0]
   self.send_response(302);self.send_header('Location',f'https://{dest}:{port}/?phase={phase}');self.end_headers();return
  if phase:headers[phase]=self.headers.get('User-Agent','')
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(PAGE)
 def do_POST(self):
  if self.path=='/report':
   entry=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))));reports.append(entry);print('fixture',entry,'header',headers.get(entry['phase']),flush=True);self.send_response(200);self.end_headers()
  else:self.send_error(404)
 def log_message(self,*a):print('HTTP',a,flush=True)
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(cert,key);server.socket=ctx.wrap_socket(server.socket,server_side=True);threading.Thread(target=server.serve_forever,daemon=True).start();port=server.server_address[1]
env=dict(os.environ,HOME=str(profile),XDG_CONFIG_HOME=str(profile/'config'),XDG_CACHE_HOME=str(profile/'cache'),XDG_DATA_HOME=str(profile/'data'))
rules='MAP open.spotify.com 127.0.0.1, MAP example.test 127.0.0.1, MAP open.spotify.com.evil.test 127.0.0.1'
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9355','--no-proxy-server','--host-resolver-rules='+rules,'--ignore-certificate-errors-spki-list='+pin],env=env,stdout=open(root/'spotify-native.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9355/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9355')
  for i in range(60):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.15)
  assert shell
  def nav(host,phase,redirect=None):
   path=f'/redirect?dest={redirect}&phase={phase}' if redirect else f'/?phase={phase}'
   target=f'https://{host}:{port}{path}'
   shell.wait_for_timeout(500)
   shell.locator('#main-address').fill(target)
   if shell.locator('#main-address').input_value()!=target:shell.locator('#main-address').fill(target)
   shell.locator('#main-address').press('Enter')
   shell.wait_for_timeout(250)
   if shell.evaluate('current().url') not in [target,f'https://{redirect}:{port}/?phase={phase}'] and not any(r['phase']==phase for r in reports):
    print('retry navigation',phase,shell.evaluate('current().url'),flush=True)
    shell.locator('#main-address').fill(target);shell.locator('#main-address').press('Enter')
   for _ in range(100):
    for r in reports:
     if r['phase']==phase:
      assert r['secure'] and r['node']=='undefined' and r['electron']=='undefined'
      return r
    time.sleep(.2)
   raise AssertionError(('no fixture report',phase,shell.evaluate('current()')))
  base=nav('example.test','base')['ua'];print('base UA',base,flush=True)
  sp=nav('open.spotify.com','spotify')
  assert 'Electron' not in sp['ua'] and 'Jelajah/' not in sp['ua'] and 'Chrome/156.' in sp['ua'],sp
  assert sp['mobile']!=True and headers['spotify']==sp['ua'],(sp,headers)
  other=nav('example.test','after-spotify');assert other['ua']==base and headers['after-spotify']==base,(other,base)
  look=nav('open.spotify.com.evil.test','lookalike');assert look['ua']==base and headers['lookalike']==base
  redirect=nav('example.test','redirect-to-spotify','open.spotify.com');assert redirect['ua']==sp['ua'] and headers['redirect-to-spotify']==sp['ua'],redirect
  redirect2=nav('open.spotify.com','redirect-from-spotify','example.test');assert redirect2['ua']==base and headers['redirect-from-spotify']==base,redirect2
  live=nav('open.spotify.com','probe')
  selected=shell.evaluate('active().id')
  shell.locator('.sidebar [data-action=settings]').click();shell.wait_for_timeout(400)
  assert shell.get_by_role('switch',name='Spotify desktop compatibility').get_attribute('aria-checked')=='true'
  shell.get_by_role('button',name='Check protected playback').click();shell.wait_for_timeout(700)
  print('diagnostic',shell.locator('#page').inner_text(),flush=True)
  expected={'NotSupportedError':'Widevine is not supported by this runtime.','NotAllowedError':'Protected playback permission was denied.','unavailable':'Encrypted Media Extensions are unavailable.','supported':'Widevine capability available; playback still needs verification.'}
  assert expected[live['widevine']] in shell.locator('#page').inner_text()
  shell.evaluate('document.activeElement?.blur()');shell.screenshot(path=str(root/'Jelajah-Beta9-Settings.png'))
  shell.get_by_role('switch',name='Spotify desktop compatibility').click();shell.wait_for_timeout(400)
  assert shell.get_by_role('switch',name='Spotify desktop compatibility').get_attribute('aria-checked')=='false'
  shell.locator(f'.sidebar [data-tab="{selected}"]').click()
  off=nav('open.spotify.com','spotify-off');assert off['ua']==base and headers['spotify-off']==base
  shell.locator('.sidebar [data-action=settings]').click();shell.wait_for_timeout(400)
  shell.get_by_role('switch',name='Spotify desktop compatibility').click();shell.wait_for_timeout(400)
  assert shell.get_by_role('switch',name='Spotify desktop compatibility').get_attribute('aria-checked')=='true'
  assert shell.evaluate('blockerState.aggressive')==True
  print('PASS actual desktop request + JS UA, normal sites and lookalikes unchanged, both redirects, switch and capability check; Widevine result:',live['widevine'],flush=True)
finally:
 proc.terminate()
 try:proc.wait(5)
 except:proc.kill()
 server.shutdown()
