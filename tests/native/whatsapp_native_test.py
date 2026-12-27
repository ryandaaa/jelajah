import os,time,subprocess,threading,http.server,json,ssl,tempfile,base64,hashlib,urllib.request
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=root/'stage/opt/jelajah'
profile=Path(tempfile.mkdtemp(prefix='jelajah-beta13-wa-test-'))
cert=profile/'test.crt';key=profile/'test.key'
hosts=['web.whatsapp.com','example.test','web.whatsapp.com.evil.test','open.spotify.com']
subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=web.whatsapp.com','-addext','subjectAltName='+','.join('DNS:'+x for x in hosts),'-keyout',str(key),'-out',str(cert)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
pub=subprocess.check_output(['openssl','x509','-in',str(cert),'-pubkey','-noout'])
pin=base64.b64encode(hashlib.sha256(subprocess.check_output(['openssl','pkey','-pubin','-outform','der'],input=pub)).digest()).decode()
PAGE=b'''<!doctype html><meta charset="utf-8"><title>Controlled browser compatibility fixture</title><script>
const phase=new URL(location.href).searchParams.get('phase');
const info={phase,ua:navigator.userAgent,mobile:navigator.userAgentData?.mobile??null,platform:navigator.userAgentData?.platform??null,brands:navigator.userAgentData?.brands??null,secure:isSecureContext,node:typeof require,electron:typeof window.nativeJelajah};
fetch('/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(info)}).catch(()=>{});
</script><h1>Controlled identity fixture (not WhatsApp)</h1>'''
reports=[];headers={}
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  q=parse_qs(urlparse(self.path).query);phase=q.get('phase',[''])[0]
  if self.path.startswith('/redirect'):
   dest=q['dest'][0];self.send_response(302);self.send_header('Location',f'https://{dest}:{port}/?phase={phase}');self.end_headers();return
  if phase:headers[phase]=self.headers.get('User-Agent')
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(PAGE)
 def do_POST(self):
  if self.path=='/report':
   entry=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))));reports.append(entry);print('report',entry,'header',headers.get(entry['phase']),flush=True);self.send_response(200);self.end_headers()
  else:self.send_error(404)
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(cert,key);server.socket=ctx.wrap_socket(server.socket,server_side=True);threading.Thread(target=server.serve_forever,daemon=True).start();port=server.server_address[1]
env=dict(os.environ,HOME=str(profile),XDG_CONFIG_HOME=str(profile/'config'),XDG_CACHE_HOME=str(profile/'cache'),XDG_DATA_HOME=str(profile/'data'))
rules=', '.join('MAP '+x+' 127.0.0.1' for x in hosts)
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9359','--no-proxy-server','--host-resolver-rules='+rules,'--ignore-certificate-errors-spki-list='+pin],env=env,stdout=open(root/'wa-native.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9359/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9359')
  for i in range(100):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.15)
  assert shell
  def nav(host,phase,redirect=None,expect=None):
   path=f'/redirect?dest={redirect}&phase={phase}' if redirect else f'/?phase={phase}'
   target=f'https://{host}:{port}{path}'
   shell.wait_for_timeout(300)
   shell.locator('#main-address').fill(target);shell.locator('#main-address').press('Enter')
   for _ in range(100):
    candidates=[r for r in reports if r['phase']==phase and (expect is None or r['ua']==expect)]
    if candidates:
     r=candidates[-1];assert r['secure'] and r['node']=='undefined' and r['electron']=='undefined'
     assert headers[phase]==r['ua'],(phase,r,headers[phase]);return r
    time.sleep(.2)
   raise AssertionError(('no matching fixture report',phase,shell.evaluate('current()'),reports[-3:]))
  base=nav('example.test','base')['ua']
  wa=nav('web.whatsapp.com','wa')
  assert 'Electron' not in wa['ua'] and 'Jelajah/' not in wa['ua'] and 'Chrome/156.' in wa['ua'] and not wa['mobile'],wa
  chrome=wa['ua']
  nav('example.test','after-whatsapp',expect=base)
  nav('web.whatsapp.com.evil.test','lookalike',expect=base)
  nav('open.spotify.com','spotify-independent',expect=chrome)
  nav('example.test','redirect-to-wa','web.whatsapp.com',expect=chrome)
  nav('web.whatsapp.com','redirect-from-wa','example.test',expect=base)
  nav('web.whatsapp.com','wa-before-toggle',expect=chrome);selected=shell.evaluate('active().id')
  shell.locator('.sidebar [data-action=settings]').click();shell.wait_for_timeout(400)
  toggle=shell.get_by_role('switch',name='WhatsApp Web compatibility')
  assert toggle.get_attribute('aria-checked')=='true'
  toggle.click();shell.wait_for_timeout(400);assert toggle.get_attribute('aria-checked')=='false'
  assert shell.get_by_role('switch',name='Spotify desktop compatibility').get_attribute('aria-checked')=='true'
  shell.locator(f'.sidebar [data-tab="{selected}"]').click()
  nav('web.whatsapp.com','wa-off',expect=base)
  shell.locator('.sidebar [data-action=settings]').click();shell.wait_for_timeout(400)
  toggle=shell.get_by_role('switch',name='WhatsApp Web compatibility');toggle.click();shell.wait_for_timeout(350)
  assert toggle.get_attribute('aria-checked')=='true'
  shell.locator(f'.sidebar [data-tab="{selected}"]').click()
  nav('web.whatsapp.com','wa-on-again',expect=chrome)
  persisted=json.loads((profile/'config'/'Jelajah'/'jelajah-settings.json').read_text()) if (profile/'config'/'Jelajah'/'jelajah-settings.json').exists() else None
  print('PASS exact-host HTTP and renderer identity, real Chromium major, lookalike isolation, both committed redirects, independent Spotify toggle, site opt-out/on',flush=True)
finally:
 proc.terminate()
 try:proc.wait(5)
 except:proc.kill()
 server.shutdown()
