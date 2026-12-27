import os,time,subprocess,threading,http.server,urllib.request,tempfile,ctypes
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  b=b'<!doctype html><title>Local website</title><style>body{margin:0;background:#25435b;color:white;font:24px system-ui;padding:60px}html{background:#25435b}</style><h1>Local website</h1><p>The page retains its original dimensions.</p><button>Interact</button>'
  self.send_response(200);self.end_headers();self.wfile.write(b)
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_address[1]}/'
base=Path(tempfile.mkdtemp(prefix='jelajah-palette-canvas-'));env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9382'],env=env,stdout=open(root/'palette-electron.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(120):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9382/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9382')
  for _ in range(100):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.1)
  assert shell;errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter');shell.wait_for_timeout(800)
  shell.evaluate("state.toolbarAutoHide=true;state.wash='mist';applyWash();render(false)")
  shell.wait_for_timeout(350)
  before=shell.locator('#page').bounding_box();assert before['y']<=1
  for scale in [1,1.1,1.25,1.5]:
   shell.evaluate("setUiScale("+str(scale)+")")
   shell.wait_for_timeout(400)
   metrics=shell.evaluate("({iw:innerWidth,ih:innerHeight,shell:browserRect(document.querySelector('.shell')),side:browserRect(document.querySelector('.sidebar')),page:browserRect(document.querySelector('#page'))})")
   print(scale,metrics,flush=True)
   assert abs(metrics['shell']['height']-metrics['ih'])<1
   assert abs(metrics['side']['width']-258*scale)<1
   shell.evaluate('openPalette()');shell.wait_for_timeout(450)
   p=next(p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html'))
   print('overlay',p.evaluate("({w:innerWidth,h:innerHeight,root:document.getElementById('overlay-root').getBoundingClientRect().toJSON(),zoom:document.documentElement.style.zoom})"),flush=True)
   assert p.evaluate("Number(document.documentElement.style.zoom)")==scale
   subprocess.run(['import','-window','root',str(root/('scale-test-'+str(scale)+'.png'))],check=True)
   shell.evaluate('closePalette(false)');shell.wait_for_timeout(350)

finally:
 proc.terminate()
 try:proc.wait(timeout=8)
 except:proc.kill();proc.wait()
 server.shutdown()
