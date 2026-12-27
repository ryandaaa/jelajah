"""Native normal/private process isolation using only synthetic localhost records."""
import os,time,subprocess,threading,http.server,urllib.request,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
base=Path(tempfile.mkdtemp(prefix='jelajah-private-fixture-'));(base/'tmp').mkdir();(base/'Downloads').mkdir()
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers()
  self.wfile.write(b'<!doctype html><title>Local privacy fixture</title><h1>Local privacy fixture</h1>')
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_address[1]}/'
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'),TMPDIR=str(base/'tmp'),JELAJAH_TEST_PRIVATE_PORT='9375')
p=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9374'],env=env,stdout=open(root/'private-electron.log','w'),stderr=subprocess.STDOUT)
def wait(fn,sec=15):
 for _ in range(sec*10):
  try:
   r=fn()
   if r:return r
  except Exception:pass
  time.sleep(.1)
 raise AssertionError('condition timed out')
def alive(port):
 try:urllib.request.urlopen(f'http://127.0.0.1:{port}/json/version',timeout=.3).close();return True
 except:return False
def shell(b):return next((p for c in b.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
def webpage(b):return next((p for c in b.contexts for p in c.pages if p.url==url),None)
try:
 wait(lambda:alive(9374))
 with sync_playwright() as pw:
  normal=pw.chromium.connect_over_cdp('http://127.0.0.1:9374');n=wait(lambda:shell(normal));n.wait_for_selector('#main-address');n.on('pageerror',lambda e:print('normal error',str(e),flush=True));n.wait_for_timeout(700)
  n.locator('#main-address').fill(url);n.locator('#main-address').press('Enter');n.wait_for_timeout(600);print('normal navigation',n.evaluate('[privateMode,current().url,document.title]'),[p.url for c in normal.contexts for p in c.pages],flush=True);page=wait(lambda:webpage(normal));page.evaluate("document.cookie='normalfixture=normal126; path=/';localStorage.setItem('normalfixture','normal126')");n.wait_for_timeout(1200)
  assert n.evaluate('!privateMode && state.history.length>0')
  # The real launcher starts a separate process and memory partition.
  n.evaluate('newPrivateWindow()');wait(lambda:alive(9375),20)
  b=pw.chromium.connect_over_cdp('http://127.0.0.1:9375');s=wait(lambda:shell(b));s.wait_for_selector('.private-home');assert s.locator('.private-home-card > svg').count()==0;s.on('pageerror',lambda e:print('private error',str(e),flush=True));s.wait_for_timeout(800)
  assert s.evaluate("privateMode && state.space==='Private' && state.history.length===0")
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta31-Private-Window.png')],check=True)
  s.locator('#main-address').fill(url);s.locator('#main-address').press('Enter');s.wait_for_timeout(600);print('private navigation',s.evaluate('[privateMode,current().url,document.title]'),[p.url for c in b.contexts for p in c.pages],flush=True);q=wait(lambda:webpage(b))
  assert q.evaluate("document.cookie==='' && localStorage.getItem('normalfixture')===null")
  q.evaluate("document.cookie='privatefixture=private248; path=/';localStorage.setItem('privatefixture','private248')")
  assert page.evaluate("document.cookie==='normalfixture=normal126' && localStorage.getItem('privatefixture')===null")
  assert s.evaluate("state.history.length===0&&localStorage.getItem('jelajah.native.v1')===null&&window.nativeJelajah.sessionRead()===null")
  vault=s.evaluate('window.nativeJelajah.passwordStatus()');assert not vault.get('available')
  assert s.evaluate('window.nativeJelajah.extensions()')==[]
  private_dirs=list((base/'tmp').glob('jelajah-private-*'));assert private_dirs,private_dirs
  for d in private_dirs:
   assert not any((d/x).exists() for x in ['session-backup.json','downloads.json','password-vault.enc','jelajah-settings.json'])
  print('PASS native private process: no normal cookies/storage, no history/session/vault writes',flush=True)
  s.evaluate('()=>{window.close()}');wait(lambda:not alive(9375),12)
  # Private root removed during graceful exit; no normal data modified.
  wait(lambda:not any((base/'tmp').glob('jelajah-private-*')),8)
  n.evaluate('newPrivateWindow()');wait(lambda:alive(9375),20)
  b2=pw.chromium.connect_over_cdp('http://127.0.0.1:9375');s2=wait(lambda:shell(b2));s2.wait_for_selector('#main-address');s2.wait_for_timeout(700)
  s2.locator('#main-address').fill(url);s2.locator('#main-address').press('Enter');s2.wait_for_timeout(800);q2=wait(lambda:webpage(b2))
  assert q2.evaluate("document.cookie===''&&localStorage.getItem('privatefixture')===null")
  assert page.evaluate("localStorage.getItem('normalfixture')==='normal126'")
  s2.evaluate('()=>{window.close()}');wait(lambda:not alive(9375),12)
  print('PASS close/reopen private session: prior private cookies/storage gone, normal session intact',flush=True)
finally:
 p.terminate()
 try:p.wait(timeout=8)
 except:p.kill();p.wait()
 srv.shutdown()
