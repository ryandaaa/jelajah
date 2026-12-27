import os,time,subprocess,threading,ssl,http.server,urllib.request,tempfile,json,ctypes,signal, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
base=Path(tempfile.mkdtemp(prefix='jelajah-notify-test-'));db=base/'.pki/nssdb';db.mkdir(parents=True)
# Generate and trust a CA solely inside the temporary test NSS database.
subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(base/'ca.key'),'-out',str(base/'ca.pem'),'-days','1','-subj','/CN=Jelajah Dummy Test CA','-addext','basicConstraints=critical,CA:TRUE'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
subprocess.run(['openssl','req','-newkey','rsa:2048','-nodes','-keyout',str(base/'leaf.key'),'-out',str(base/'leaf.csr'),'-subj','/CN=localhost'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
(base/'ext').write_text('subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n')
subprocess.run(['openssl','x509','-req','-in',str(base/'leaf.csr'),'-CA',str(base/'ca.pem'),'-CAkey',str(base/'ca.key'),'-CAcreateserial','-out',str(base/'leaf.pem'),'-days','1','-extfile',str(base/'ext')],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
subprocess.run(['certutil','-N','--empty-password','-d','sql:'+str(db)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
subprocess.run(['certutil','-A','-d','sql:'+str(db),'-n','Jelajah dummy CA','-t','C,,','-i',str(base/'ca.pem')],check=True)

class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/sw.js':
   body=b"self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));"
   self.send_response(200);self.send_header('Content-Type','application/javascript')
  else:
   body=b"""<!doctype html><title>Notification test</title><button id="request">Request</button><button id="notify">Notify</button><script>request.onclick=async()=>{window.requestResult=await Notification.requestPermission()};notify.onclick=()=>{try{window.notice=new Notification('Jelajah web notification',{body:'Native desktop test'});notice.onshow=()=>window.shown=true;notice.onerror=()=>window.failed=true}catch(e){window.failed=String(e)}}</script>"""
   self.send_response(200);self.send_header('Content-Type','text/html')
  self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(base/'leaf.pem',base/'leaf.key');srv.socket=ctx.wrap_socket(srv.socket,server_side=True);threading.Thread(target=srv.serve_forever,daemon=True).start()
origin=f'https://localhost:{srv.server_address[1]}'
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
bus=base/'bus.conf'
bus.write_text("""<busconfig><type>session</type><listen>tcp:host=127.0.0.1,port=0</listen><auth>ANONYMOUS</auth><allow_anonymous/><policy context="default"><allow send_destination="*"/><allow receive_sender="*"/><allow own="*"/></policy></busconfig>""")
busproc=subprocess.Popen(['dbus-daemon','--config-file='+str(bus),'--print-address=1','--nofork'],stdout=subprocess.PIPE,text=True)
env['DBUS_SESSION_BUS_ADDRESS']=busproc.stdout.readline().strip();print('bus',env['DBUS_SESSION_BUS_ADDRESS'],flush=True)
log=base/'notifications.jsonl'
daemon=subprocess.Popen(['/usr/bin/python3',str(root/'tests/native/notification-daemon-test.py'),str(log)],env=env,stdout=subprocess.PIPE,text=True)
assert daemon.stdout.readline().strip()=='READY'
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9395',origin+'/'],env=env,stdout=open(root/'notification-runtime.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(140):
  try:urllib.request.urlopen('http://127.0.0.1:9395/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise AssertionError('No debugger')
 with sync_playwright() as pw:
  b=pw.chromium.connect_over_cdp('http://127.0.0.1:9395')
  def wait(fn,sec=10):
   for _ in range(sec*10):
    v=fn()
    if v:return v
    pages=[p for c in b.contexts for p in c.pages if not p.is_closed()]
    if pages:pages[0].wait_for_timeout(100)
    else:time.sleep(.1)
   raise AssertionError('timed out')
  shell=wait(lambda:next((p for c in b.contexts for p in c.pages if p.url.endswith('chrome.html')),None))
  guest=wait(lambda:next((p for c in b.contexts for p in c.pages if p.url==origin+'/'),None))
  guest.wait_for_selector('#notify')
  info=shell.evaluate('nativeJelajah.siteInfo(active().id)')
  print('permissions before',info,guest.evaluate('Notification.permission'),flush=True)
  assert info['permissions']['notifications']=='ask'
  assert guest.evaluate('Notification.permission')=='default'
  assert guest.evaluate("__jelajahNotificationCompat.show('blocked','body','',true)")['ok'] is False
  guest.locator('#request').click();guest.wait_for_timeout(500)
  print('request before click answer',guest.evaluate('window.requestResult??null'),flush=True)
  subprocess.run(['import','-window','root',str(root/'Notification-Ask.png')],check=True)
  # The default dialog selection is Not now; use native Escape to dismiss it.
  x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6');x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p;d=x11.XOpenDisplay(None);assert d
  x11.XKeysymToKeycode.argtypes=[ctypes.c_void_p,ctypes.c_ulong];x11.XKeysymToKeycode.restype=ctypes.c_ubyte;x11.XStringToKeysym.argtypes=[ctypes.c_char_p];x11.XStringToKeysym.restype=ctypes.c_ulong;xt.XTestFakeKeyEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong];x11.XFlush.argtypes=[ctypes.c_void_p]
  code=x11.XKeysymToKeycode(d,x11.XStringToKeysym(b'Escape'));xt.XTestFakeKeyEvent(d,code,1,0);xt.XTestFakeKeyEvent(d,code,0,0);x11.XFlush(d);guest.wait_for_timeout(450)
  print('request after dismiss',guest.evaluate('window.requestResult??null'),flush=True)
  shell.evaluate('(origin)=>nativeJelajah.siteChange(active().id,origin,"notifications","allow")',origin)
  guest.reload();guest.wait_for_selector('#notify');print('permission after allow',guest.evaluate('Notification.permission'),flush=True)
  assert guest.evaluate('Notification.permission')=='granted'
  guest.locator('#notify').click()
  wait(lambda:log.exists() and 'Jelajah web notification' in log.read_text(),5)
  print('PASS system notification daemon received real website notification',log.read_text(),flush=True)
  shell.evaluate('(origin)=>nativeJelajah.siteChange(active().id,origin,"notifications","block")',origin)
  guest.reload();guest.wait_for_selector('#notify')
  assert guest.evaluate('Notification.permission')=='denied'
  assert guest.evaluate("__jelajahNotificationCompat.show('blocked','body','',true)")['ok'] is False
  guest.locator('#notify').click();guest.wait_for_timeout(400)
  assert log.read_text().count('Jelajah web notification')==1
  print('PASS block prevents subsequent OS notification',flush=True)
  shell.evaluate('(origin)=>nativeJelajah.siteChange(active().id,origin,"notifications","allow")',origin)
  guest.reload();guest.wait_for_selector('#notify')
  result=guest.evaluate("""async()=>{try{await navigator.serviceWorker.register('/sw.js');const r=await navigator.serviceWorker.ready;await r.showNotification('Jelajah persistent fixture',{body:'service worker'});return 'resolved'}catch(e){return String(e)}}""")
  guest.wait_for_timeout(750)
  assert result=='resolved'
  wait(lambda:'Jelajah persistent fixture' in log.read_text(),5)
  print('PASS page-side persistent notification compatibility reached daemon',log.read_text(),flush=True)
finally:
 for p in (proc,daemon,busproc):
  if p.poll() is None:p.terminate()
  try:p.wait(timeout=5)
  except:p.kill();p.wait()
 srv.shutdown();shutil.rmtree(base,ignore_errors=True)
