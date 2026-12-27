"""Local site-data, permissions, recovery, task manager, and folder UI."""
import os,time,subprocess,threading,http.server,urllib.request,tempfile,ctypes,socket,ssl,json
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
base=Path(tempfile.mkdtemp(prefix='jelajah-reliability-'));(base/'Downloads').mkdir();(base/'Downloads'/'Fixture').mkdir();(base/'config').mkdir();(base/'config'/'user-dirs.dirs').write_text('XDG_DOWNLOAD_DIR="$HOME/Downloads"\n')
db=base/'.pki/nssdb';db.mkdir(parents=True)
def run(args):subprocess.run(args,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(base/'ca.key'),'-out',str(base/'ca.pem'),'-days','1','-subj','/CN=Jelajah Local Fixture CA','-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign'])
run(['openssl','req','-newkey','rsa:2048','-nodes','-keyout',str(base/'leaf.key'),'-out',str(base/'leaf.csr'),'-subj','/CN=localhost'])
(base/'ext').write_text('subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n')
run(['openssl','x509','-req','-in',str(base/'leaf.csr'),'-CA',str(base/'ca.pem'),'-CAkey',str(base/'ca.key'),'-CAcreateserial','-out',str(base/'leaf.pem'),'-days','1','-extfile',str(base/'ext')])
run(['certutil','-N','--empty-password','-d','sql:'+str(db)])
run(['certutil','-A','-d','sql:'+str(db),'-n','Fixture CA','-t','C,,','-i',str(base/'ca.pem')])
x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6')
x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
dpy=x11.XOpenDisplay(None);assert dpy
x11.XStringToKeysym.argtypes=[ctypes.c_char_p];x11.XStringToKeysym.restype=ctypes.c_ulong
x11.XKeysymToKeycode.argtypes=[ctypes.c_void_p,ctypes.c_ulong];x11.XKeysymToKeycode.restype=ctypes.c_uint
x11.XFlush.argtypes=[ctypes.c_void_p];xt.XTestFakeKeyEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong];xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
def key(n):
 k=x11.XKeysymToKeycode(dpy,x11.XStringToKeysym(n.encode()));xt.XTestFakeKeyEvent(dpy,k,1,0);xt.XTestFakeKeyEvent(dpy,k,0,0);x11.XFlush(dpy)
def click(x,y):
 xt.XTestFakeMotionEvent(dpy,-1,x,y,0);xt.XTestFakeButtonEvent(dpy,1,1,0);xt.XTestFakeButtonEvent(dpy,1,0,0);x11.XFlush(dpy)
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/download':
   b=b'local fixture download';self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Disposition','attachment; filename="fixture.txt"');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b'<!doctype html><title>Local reliability fixture</title><h1>Local reliability fixture</h1><a id="dl" href="/download">Download fixture</a>')
 def log_message(self,*a):pass
def server(tls=False,port=0):
 s=http.server.ThreadingHTTPServer(('127.0.0.1',port),H)
 if tls:
  c=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);c.load_cert_chain(str(base/'leaf.pem'),str(base/'leaf.key'));s.socket=c.wrap_socket(s.socket,server_side=True)
 threading.Thread(target=s.serve_forever,daemon=True).start();return s
srv=server();sec=server(True);servers=[srv,sec]
url=f'http://127.0.0.1:{srv.server_address[1]}/';other=f'http://localhost:{srv.server_address[1]}/';secure=f'https://localhost:{sec.server_address[1]}/'
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
p=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9376'],env=env,stdout=open(root/'reliability-electron.log','w'),stderr=subprocess.STDOUT)
def wait(fn,sec=10):
 for _ in range(sec*10):
  try:
   r=fn()
   if r:return r
  except Exception:pass
  if globals().get('shell') is not None:shell.wait_for_timeout(100)
  else:time.sleep(.1)
 raise AssertionError('condition timed out')
try:
 wait(lambda:urllib.request.urlopen('http://127.0.0.1:9376/json/version',timeout=.3))
 with sync_playwright() as pw:
  b=pw.chromium.connect_over_cdp('http://127.0.0.1:9376');shell=wait(lambda:next((p for c in b.contexts for p in c.pages if p.url.endswith('chrome.html')),None));errors=[];shell.on('pageerror',lambda e:errors.append(str(e)));shell.wait_for_selector('#main-address');shell.wait_for_timeout(650)
  def shot(n):subprocess.run(['import','-window','root',str(root/('Jelajah-Beta31-'+n+'.png'))],check=True)
  def page_of(u):return next((p for c in b.contexts for p in c.pages if p.url==u),None)
  def add(u):shell.evaluate('(u)=>addTab(normalize(u))',u);shell.wait_for_timeout(850);print('add',u,shell.evaluate('[current().url,failedTabs.size]'),[p.url for c in b.contexts for p in c.pages],flush=True);page=wait(lambda:page_of(u));page.wait_for_selector('h1');return shell.evaluate('active().id'),page
  a,pa=add(url);pa.evaluate("document.cookie='sitefixture=one; path=/';localStorage.setItem('sitefixture','one')")
  z,pz=add(other);pz.evaluate("document.cookie='sitefixture=two; path=/';localStorage.setItem('sitefixture','two')")
  shell.evaluate('(id)=>selectTab(id)',a);shell.wait_for_timeout(400);shell.locator('#webtoolbar [data-action=site-controls]').click()
  o=wait(lambda:next((p for c in b.contexts for p in c.pages if p.url.endswith('overlay.html')),None));o.wait_for_selector('[data-action=site-clear-data]');o.locator('[data-action=site-clear-data]').click();shell.wait_for_timeout(500);key('Tab');key('Return')
  wait(lambda:pa.evaluate("document.cookie===''&&localStorage.getItem('sitefixture')===null"),10)
  assert pz.evaluate("document.cookie==='sitefixture=two'&&localStorage.getItem('sitefixture')==='two'")
  print('PASS clear site data via confirmation: selected localhost IP only, other origin retained',flush=True)
  u,ps=add(secure);info=shell.evaluate("window.nativeJelajah.siteInfo(active().id)");assert info['https']
  origin=info['origin'];res=shell.evaluate("([id,o])=>window.nativeJelajah.siteChange(id,o,'camera','block')",[u,origin]);assert res['permissions']['camera']=='block'
  shell.locator('#webtoolbar [data-action=site-controls]').click();o.wait_for_selector('[data-action=site-reset]');o.locator('[data-action=site-reset]').click();wait(lambda:shell.evaluate("window.nativeJelajah.siteInfo(active().id)")['permissions']['camera']=='ask')
  print('PASS reset exact-origin permission from visible site controls',flush=True)
  # Connection failure then bring up the exact same local URL and retry.
  sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close();bad=f'http://127.0.0.1:{port}/'
  shell.evaluate('(u)=>addTab(normalize(u))',bad);shell.wait_for_selector('.native-error-card',timeout=12000);shot('Navigation-Error')
  servers.append(server(False,port));shell.locator('[data-retry-tab]').click();shell.wait_for_timeout(800);q=wait(lambda:page_of(bad));q.wait_for_selector('h1');assert not shell.locator('.native-error-card').count()
  print('PASS failed connection page and native Retry',flush=True)
  # Crash only a disposable renderer. Test the actual browser shell recovery.
  from websockets.sync.client import connect
  targets=json.load(urllib.request.urlopen('http://127.0.0.1:9376/json/list'))
  with connect(next(t['webSocketDebuggerUrl'] for t in targets if t.get('url')==bad),open_timeout=3,close_timeout=1) as ws:ws.send(json.dumps({'id':1,'method':'Page.crash'}))
  shell.wait_for_timeout(500)
  shell.wait_for_selector('.native-error-card',timeout=12000);assert 'embarrassing' in shell.locator('.native-error-card').inner_text();shot('Renderer-Crash')
  shell.locator('[data-retry-tab]').click();wait(lambda:not shell.locator('.native-error-card').count());q=wait(lambda:page_of(bad))
  print('PASS crash panel and retry',flush=True)
  shell.evaluate("openInternal('tasks')");shell.wait_for_selector('.tasks-page');wait(lambda:shell.locator(f'[data-task-suspend="{a}"]').is_enabled());shot('Task-Manager')
  shell.locator(f'[data-task-suspend="{a}"]').click();wait(lambda:shell.evaluate('(id)=>state.tabs.find(t=>t.id===id)?.sleeping',a));shell.locator(f'.task-open[data-tab="{a}"]').click();wait(lambda:shell.evaluate('(id)=>!state.tabs.find(t=>t.id===id)?.sleeping',a));print('PASS task manager actual renderer suspend and reload',flush=True)
  shell.evaluate("openInternal('downloads')");shell.wait_for_selector('[data-download-query]');shell.wait_for_timeout(300)
  shell.locator('[data-action=download-directory]').click();shell.wait_for_timeout(700);shot('Download-Folder-Dialog')
  # Select the fixture directory by the real native file chooser, then
  # download a local test payload and verify the file and history search.
  click(210,84);shell.wait_for_timeout(200);click(1075,800)
  folder=str(base/'Downloads'/'Fixture')
  wait(lambda:shell.evaluate('window.nativeJelajah.downloads()')['directory']==folder)
  shell.locator('[data-action=download-ask]').click();wait(lambda:shell.evaluate('window.nativeJelajah.downloads()')['ask'] is False)
  shell.evaluate('(id)=>selectTab(id)',a);shell.wait_for_timeout(800);pa2=wait(lambda:page_of(url));pa2.locator('#dl').click()
  wait(lambda:(base/'Downloads'/'Fixture'/'fixture.txt').exists())
  assert (base/'Downloads'/'Fixture'/'fixture.txt').read_bytes()==b'local fixture download'
  shell.evaluate('openDownloads()');shell.wait_for_selector('[data-download-query]');wait(lambda:shell.locator('[data-download-row]').count()>0)
  shell.locator('[data-download-query]').fill('not-present');assert shell.locator('[data-download-row]').count()==0
  shell.locator('[data-download-query]').fill('fixture');assert shell.locator('[data-download-row]').count()==1
  shot('Download-Folder-And-Search')
  print('PASS native folder selection, saved file bytes, searchable download history',flush=True)
  assert not errors,errors
finally:
 p.terminate()
 try:p.wait(timeout=8)
 except:p.kill();p.wait()
 for s in servers:s.shutdown()
