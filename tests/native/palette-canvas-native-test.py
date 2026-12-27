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
  def show(mode):
   shell.evaluate("state.theme="+repr(mode)+";document.documentElement.dataset.theme=state.theme;applyWash();render(false);openPalette()")
   for _ in range(70):
    p=next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html')),None)
    if p and p.locator('#command-query').count() and p.evaluate("document.getElementById('overlay-root').dataset.mode")=='command':break
    shell.wait_for_timeout(120)
   else:raise AssertionError('palette not mounted')
   shell.wait_for_timeout(400)
   assert p.evaluate("document.activeElement?.id")=='command-query'
   assert shell.locator('#page').bounding_box()==before
   assert p.evaluate("getComputedStyle(document.querySelector('.command-card')).backgroundColor")=='rgba(0, 0, 0, 0)'
   assert p.evaluate("getComputedStyle(document.getElementById('overlay-root')).maskImage")!='none'
   path=root/('Jelajah-Beta18-Palette-'+mode.title()+'.png');subprocess.run(['import','-window','root',str(path)],check=True)
   img=Image.open(path).convert('RGB');ox,oy=shell.evaluate('[window.screenX,window.screenY]');w,h=shell.evaluate('[innerWidth,innerHeight]')
   edge=round(ox+w-392);top=round(oy);bottom=round(oy+h)-1;blue=(37,67,91)
   pixels=[img.getpixel((edge-6,top+80)),img.getpixel((edge-2,top+1)),img.getpixel((edge-2,bottom-1)),img.getpixel((edge+7,top+80))]
   print(mode,pixels,flush=True)
   assert pixels[0]==blue and all(x!=blue for x in pixels[1:]),pixels
   p.locator('#command-query').press_sequentially('sett',delay=70);shell.wait_for_timeout(300);assert p.locator('.command-row').first.inner_text().startswith('Settings')
   p.locator('#command-query').press('Escape');shell.wait_for_timeout(300);assert not shell.evaluate('commandOpen') and shell.locator('#page').bounding_box()==before
  show('light');show('dark')
  assert not errors,errors
  print('PASS wash alignment, mirrored rounded right corners, native website bounds unchanged, keyboard and dismissal in light/dark',flush=True)
finally:
 proc.terminate()
 try:proc.wait(timeout=8)
 except:proc.kill();proc.wait()
 server.shutdown()
