import os,time,subprocess,threading,http.server,urllib.request,tempfile,ctypes,json
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6')
x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
dpy=x11.XOpenDisplay(None);assert dpy
xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeKeyEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
x11.XStringToKeysym.argtypes=[ctypes.c_char_p];x11.XStringToKeysym.restype=ctypes.c_ulong
x11.XKeysymToKeycode.argtypes=[ctypes.c_void_p,ctypes.c_ulong];x11.XKeysymToKeycode.restype=ctypes.c_ubyte
x11.XFlush.argtypes=[ctypes.c_void_p]
def move(x,y):xt.XTestFakeMotionEvent(dpy,-1,round(x),round(y),0);x11.XFlush(dpy)
# Use separate calls to avoid accidentally issuing a fake X11 event with invalid args.
def click(x,y,b=1):move(x,y);xt.XTestFakeButtonEvent(dpy,b,1,0);xt.XTestFakeButtonEvent(dpy,b,0,0);x11.XFlush(dpy)
def key(name,down=True,up=True):
 k=x11.XKeysymToKeycode(dpy,x11.XStringToKeysym(name.encode()));assert k
 if down:xt.XTestFakeKeyEvent(dpy,k,1,0)
 if up:xt.XTestFakeKeyEvent(dpy,k,0,0)
 x11.XFlush(dpy)
def shortcut(k,shift=False):
 key('Control_L',up=False)
 if shift:key('Shift_L',up=False)
 key(k)
 if shift:key('Shift_L',down=False)
 key('Control_L',down=False)
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  body=b'<!doctype html><title>Local website</title><style>body{background:#25435b;color:white;font:24px system-ui;padding:45px}h1{font-size:42px}</style><h1>Local website</h1><p>External Chromium zoom is independent.</p>'
  self.send_response(200);self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_address[1]}/'
base=Path(tempfile.mkdtemp(prefix='jelajah-beta19-'));env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--password-store=basic','--jelajah-isolated-test','--remote-debugging-port=9383'],env=env,stdout=open(root/'beta19-electron.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(120):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9383/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9383')
  for _ in range(100):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.1)
  assert shell;errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  def shot(name):subprocess.run(['import','-window','root',str(root/('Jelajah-Beta19-'+name+'.png'))],check=True)
  def nav(path):shell.locator('#main-address').fill(url+path);shell.locator('#main-address').press('Enter');shell.wait_for_timeout(600)
  def overlay(mode):
   for _ in range(60):
    p=next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html')),None)
    if p and p.evaluate("document.getElementById('overlay-root').dataset.mode")==mode:return p
    shell.wait_for_timeout(100)
   raise AssertionError(('overlay',mode,errors))
  nav('a');first=shell.evaluate('active().id');nav('b')
  shell.locator('#sidebar [data-action=new]').click();nav('c');second=shell.evaluate('active().id')
  shell.locator('#sidebar [data-action=new]').click();nav('d');third=shell.evaluate('active().id')
  shell.evaluate("state.splits[state.space]=JelajahTiling.split('x',.5,JelajahTiling.leaf("+json.dumps(first)+"),JelajahTiling.split('y',.5,JelajahTiling.leaf("+json.dumps(second)+"),JelajahTiling.leaf("+json.dumps(third)+")));save();render(true)")
  shell.wait_for_timeout(450);assert shell.locator('.tile-slot').count()==3
  # Close and restore a real member, including navigation history and split tree.
  shell.evaluate('closeTab('+json.dumps(first)+')');shell.wait_for_timeout(450)
  assert shell.locator('.tile-slot').count()==2
  b=shell.locator('#page').bounding_box();ox,oy=shell.evaluate('[window.screenX,window.screenY]');click(ox+b['x']+120,oy+b['y']+100);shortcut('t',True);shell.wait_for_timeout(650)
  assert shell.locator('.tile-slot').count()==3 and shell.evaluate('active().id')==first
  assert shell.evaluate('active().entries.map(e=>e.url)').count(url+'a')==1 and shell.evaluate('current().url')==url+'b'
  # Right-click tab accesses the same contextual tiling actions.
  tab=shell.locator('#sidebar [data-tab="'+first+'"]');tab.click(button='right');shell.wait_for_timeout(300)
  m=overlay('menu');assert m.locator('[data-action=split-swap]').count()==1
  assert m.locator('[data-action=copy-selected]').count()==1
  shot('Tab-Context')
  shell.keyboard.press('Escape');shell.wait_for_timeout(250)
  # Sidebar background menu is a button equivalent for key shortcuts.
  ox,oy=shell.evaluate('[window.screenX,window.screenY]');b=shell.locator('.tabs-scroll').bounding_box();click(ox+b['x']+15,oy+b['y']+b['height']-25,3);shell.wait_for_timeout(350)
  m=overlay('menu');assert m.locator('[data-action=restore-closed]').count()==1
  assert m.locator('[data-action=command-open]').count()==1
  shot('Sidebar-Context')
  m.locator('[data-action=command-open]').click();pal=overlay('command');shell.wait_for_timeout(350)
  assert pal.evaluate('document.activeElement.id')=='command-query'
  pal.locator('#command-query').press('Escape');shell.wait_for_timeout(300)
  # Settings exposes UI scale, not website zoom. Tile bounds and toolbar
  # remain inside native content rectangle, while websites stay 1x.
  shell.locator('#sidebar [data-action=settings]').click();shell.wait_for_timeout(350)
  shell.locator('[data-ui-scale="1.25"]').click();shell.wait_for_timeout(450)
  assert shell.evaluate('state.uiScale')==1.25
  assert round(shell.locator('.sidebar').bounding_box()['width'])==322
  assert shell.evaluate("Math.round(document.querySelector('.shell').getBoundingClientRect().height)===innerHeight")
  shot('Interface-Scale')
  # Actual UI must refuse a plaintext backend, even via direct trusted IPC.
  shell.locator('[data-local="passwords"]').click();shell.wait_for_timeout(600)
  assert shell.locator('.content-page h1').inner_text()=='Passwords'
  assert shell.locator('[data-action=password-import]').is_disabled()
  assert shell.locator('[data-action=password-new]').is_disabled()
  assert shell.evaluate("pwStatus.available") is False
  result=shell.evaluate("nativeJelajah.passwordSave({origin:'https://example.com',username:'dummy',password:'test-only-do-not-store'})")
  assert not result['available'] and not list(base.rglob('password-vault.enc'))
  shot('Passwords-Locked')
  shell.locator('#sidebar [data-tab="'+first+'"]').click();shell.wait_for_timeout(550)
  assert shell.locator('.tile-slot').count()==3 and shell.evaluate('currentZoom()')==1
  page=next(p for c in browser.contexts for p in c.pages if p.url==url+'b')
  assert page.evaluate('devicePixelRatio')==1
  shell.locator('#sidebar [data-action=collapse]').click();shell.wait_for_timeout(450)
  assert abs(shell.locator('.sidebar').bounding_box()['width']-67.5)<1
  shell.locator('#sidebar [data-tab="'+first+'"]').hover();pal=overlay('sidebar');shell.wait_for_timeout(450)
  assert pal.evaluate("document.documentElement.style.zoom")=='1.25'
  assert pal.locator('.tab-row').count()>=3
  shot('Scaled-Hover')
  shell.evaluate('closeHover(false)');shell.wait_for_timeout(250)
  assert not errors,errors
  print('PASS restored closed Dwindle pane and history, right-click tab/sidebar, scale persistence, external zoom, scaled hover, and no-keyring fail-closed',flush=True)
finally:
 proc.terminate()
 try:proc.wait(timeout=8)
 except:proc.kill();proc.wait()
 srv.shutdown()
