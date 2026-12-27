import ctypes,os,time,subprocess,threading,http.server,urllib.request,tempfile,io,wave,json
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
def click(x,y):move(x,y);xt.XTestFakeButtonEvent(dpy,1,1,0);xt.XTestFakeButtonEvent(dpy,1,0,0);x11.XFlush(dpy)
def key(name,down=True,up=True):
 k=x11.XKeysymToKeycode(dpy,x11.XStringToKeysym(name.encode()));assert k,name
 if down:xt.XTestFakeKeyEvent(dpy,k,1,0)
 if up:xt.XTestFakeKeyEvent(dpy,k,0,0)
 x11.XFlush(dpy)
def shortcut(k):
 key('Control_L',up=False);key(k);key('Control_L',down=False)
def typing(s):
 for c in s:key(c);time.sleep(.045)

# Silent audio fixture only; no streamed music or protected recordings.
wav=io.BytesIO()
with wave.open(wav,'wb') as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(8000);f.writeframes(bytes(8000*2*10))
wavebytes=wav.getvalue()
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/silent.wav':body=wavebytes;typ='audio/wav'
  else:
   typ='text/html';body=b"""<!doctype html><meta charset=utf-8><title>Local media fixture</title>
<style>body{background:#25435b;color:white;font:24px system-ui;padding:50px}button{font:inherit;margin:5px;padding:12px}</style>
<h1>Local media fixture</h1><img id='cover' width='1' height='1' src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2264%22 height=%2264%22%3E%3Crect width=%2264%22 height=%2264%22 fill=%22%237b96a5%22/%3E%3Ccircle cx=%2232%22 cy=%2232%22 r=%2220%22 fill=%22%23e6c99c%22/%3E%3C/svg%3E'><audio src='/silent.wav' loop controls></audio><button onclick="document.querySelector('audio').play()">Start</button><button aria-label="Previous track" onclick="track(-1)">Previous</button><button aria-label="Next track" onclick="track(1)">Next</button><p id="n"></p>
<script>let n=1;function track(x){n+=x;document.getElementById('n').textContent=n;navigator.mediaSession.metadata=new MediaMetadata({title:'Track '+n,artist:'Local fixture',artwork:[{src:document.getElementById('cover').src,sizes:'64x64'}]})}track(0)</script>"""
  self.send_response(200);self.send_header('Content-Type',typ);self.send_header('Content-Length',len(body));self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_address[1]}/'
base=Path(tempfile.mkdtemp(prefix='beta17-test-'));env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'),XDG_SESSION_TYPE='x11')
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9381'],env=env,stdout=open(root/'beta17-electron.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9381/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9381')
  for _ in range(100):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.15)
  assert shell;errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  def overlay(mode):
   for _ in range(70):
    p=next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html')),None)
    if p and p.evaluate("document.getElementById('overlay-root').dataset.mode")==mode:return p
    shell.wait_for_timeout(120)
   raise AssertionError(('overlay missing',mode,errors))
  def shot(name):subprocess.run(['import','-window','root',str(root/('Jelajah-Beta17-'+name+'.png'))],check=True)
  def selection(p,id):
   return p.evaluate("id=>{let n=document.getElementById(id);return [n.value,n.selectionStart,n.selectionEnd,document.activeElement===n]}",id)
  shell.locator('#main-address').click();shell.keyboard.type('g');shell.wait_for_timeout(500)
  print('permanent completion',selection(shell,'main-address'),flush=True)
  assert selection(shell,'main-address')==['google.com',1,10,True]
  shell.keyboard.type('i');shell.wait_for_timeout(300);assert selection(shell,'main-address')==['github.com',2,10,True]
  shell.keyboard.press('Backspace');shell.wait_for_timeout(250);assert shell.locator('#main-address').input_value()=='gi'
  shell.keyboard.press('Control+a');shell.keyboard.type('g');shell.wait_for_timeout(300)
  assert selection(shell,'main-address')==['google.com',1,10,True]
  shot('Autocomplete')
  # Submit the actual completion, then immediately return to the controlled local fixture.
  shell.keyboard.press('Enter');shell.wait_for_timeout(200)
  assert shell.evaluate("current().url").startswith('https://google.com/'),shell.evaluate("current().url")
  shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter')
  shell.wait_for_timeout(750)
  page=next(p for c in browser.contexts for p in c.pages if p.url==url)
  # Cmd palette overlays a genuine site, never changes underlying page geometry.
  before=shell.locator('#page').bounding_box();ox,oy=shell.evaluate('[window.screenX,window.screenY]');click(ox+before['x']+400,oy+before['y']+300);shortcut('k')
  pal=overlay('command');pal.locator('#command-query').wait_for();shell.wait_for_timeout(250)
  assert pal.evaluate("document.activeElement?.id")=='command-query',pal.evaluate("document.activeElement?.id")
  assert shell.locator('#page').bounding_box()==before
  shot('Command-Palette-Overview')
  pal.locator('#command-query').press_sequentially('sett',delay=60);shell.wait_for_timeout(400)
  print('palette rows',pal.locator('.command-row').all_text_contents(),flush=True)
  assert pal.locator('.command-row').first.inner_text().startswith('Settings')
  shot('Command-Palette')
  pal.locator('#command-query').press('Enter');shell.wait_for_timeout(400)
  assert shell.locator('.content-page h1').inner_text()=='Settings'
  # Test the native theme hint and on-disk preference.
  shell.get_by_role('switch',name='Dark mode').click();shell.wait_for_timeout(500)
  assert shell.evaluate("document.documentElement.dataset.theme")=='dark'
  assert shell.locator('[data-action=restart-theme]').count()==1
  pref=next(base.rglob('native-theme.json'));assert json.loads(pref.read_text())=={'theme':'dark'}
  print('theme status',shell.evaluate("nativeThemeStatus"),flush=True)
  assert shell.evaluate("nativeThemeStatus.theme")=='dark'
  shot('Native-Theme')
  mediaid=shell.evaluate("state.tabs.find(t=>current(t).url==="+json.dumps(url)+").id")
  shell.locator(f'#sidebar [data-tab="{mediaid}"]').click();shell.wait_for_timeout(400)
  page.get_by_role('button',name='Start').click();shell.wait_for_timeout(1500)
  shell.locator('.mini-player').wait_for(timeout=8000)
  assert shell.locator('.mini-track strong').inner_text()=='Track 1'
  assert shell.locator('.mini-art img').count()==1
  assert shell.locator('[data-media-action=toggle]').get_attribute('aria-label')=='Pause'
  shot('Mini-Player')
  # While the source remains playing, switch to new tab; controls remain.
  shell.locator('#sidebar [data-action=new]').click();shell.wait_for_timeout(400)
  assert shell.locator('.mini-player').count()==1
  shell.locator('[data-media-action=next]').click();shell.wait_for_timeout(2100)
  assert shell.locator('.mini-track strong').inner_text()=='Track 2'
  shell.locator('[data-media-action=previous]').click();shell.wait_for_timeout(2100)
  assert shell.locator('.mini-track strong').inner_text()=='Track 1'
  shell.locator('[data-media-action=toggle]').click();shell.wait_for_timeout(1200)
  assert page.locator('audio').evaluate('x=>x.paused')
  shell.locator('[data-media-action=toggle]').click();shell.wait_for_timeout(1200)
  assert not page.locator('audio').evaluate('x=>x.paused')
  shell.locator('[data-media-action=source]').click();shell.wait_for_timeout(350)
  assert shell.evaluate('active().id')==mediaid
  shell.locator('#sidebar [data-action=collapse]').click();shell.wait_for_timeout(400)
  assert shell.locator('.media-rail').count()==1
  shell.locator('#sidebar [data-action=collapse]').click();shell.wait_for_timeout(400)
  # Auto-hide toolbar inline completion shares the same suffix behavior.
  shell.locator('#webtoolbar [data-action=toolbar-autohide]').click();shell.wait_for_timeout(400)
  shell.evaluate('focusAddress()');tb=overlay('toolbar');shell.wait_for_timeout(350)
  typing('g');shell.wait_for_timeout(450)
  print('auto completion',selection(tb,'auto-address'),flush=True)
  assert selection(tb,'auto-address')==['google.com',1,10,True]
  tb.locator('#auto-address').press('Escape');shell.wait_for_timeout(300)
  assert not shell.evaluate('autoToolbarOpen')
  shell.evaluate("closeTab("+json.dumps(mediaid)+")");shell.wait_for_timeout(550)
  assert not shell.locator('.mini-player').count()
  assert not errors,errors
  print('PASS permanent/auto inline completion, command card focus/filter/Enter, native-theme persistence, media play/pause/next/previous/source/cleanup',flush=True)
finally:
 proc.terminate()
 try:proc.wait(timeout=8)
 except:proc.kill();proc.wait()
 srv.shutdown()
