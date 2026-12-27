import ctypes,os,time,subprocess,threading,http.server,urllib.request,tempfile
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
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  body=b'<!doctype html><title>Omnibox local test</title><h1>Controlled local page</h1><p>Physical keyboard test.</p>'+(b'<script>setInterval(()=>document.title=String(Date.now()),120)</script>' if self.path=='/ticker' else b'')
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_address[1]}/start'
base=Path(tempfile.mkdtemp(prefix='jelajah-omnibox-test-'));env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9371'],env=env,stdout=open(root/'toolbar-native.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9371/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9371')
  for _ in range(100):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.15)
  assert shell
  def offset():return shell.evaluate('[window.screenX,window.screenY]')
  def native_click(p,sel):
   r=p.locator(sel).bounding_box();ox,oy=offset()
   if p!=shell and p.evaluate("document.getElementById('overlay-root').dataset.mode")=='toolbar':
    b=shell.locator('.webview').bounding_box();ox+=b['x'];oy+=b['y']
   click(ox+r['x']+r['width']*.65,oy+r['y']+r['height']/2)
  def native_move(p,sel):r=p.locator(sel).bounding_box();ox,oy=offset();move(ox+r['x']+r['width']*.5,oy+r['y']+r['height']/2)
  def state(p,id):
   return p.evaluate("""id=>{let el=document.getElementById(id);return {focus:document.hasFocus(),active:document.activeElement?.id,value:el?.value,sel:[el?.selectionStart,el?.selectionEnd],expanded:el?.getAttribute('aria-expanded')}}""",id)
  def printstate(p,id,stage):s=state(p,id);print(stage,s,flush=True);return s
  def selected(p,id,label):
   s=state(p,id);print(label,s,flush=True);assert s['active']==id and s['sel']==[0,len(s['value'])],s
  def typed(p,id,expected):
   s=state(p,id);assert s['active']==id and s['value']==expected and s['sel']==[len(expected),len(expected)],s
  def get_overlay(mode,sel):
   for _ in range(50):
    p=next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html')),None)
    if p and p.locator(sel).count() and p.evaluate("document.getElementById('overlay-root').dataset.mode")==mode:return p
    shell.wait_for_timeout(120)
   raise AssertionError(('missing overlay',mode,shell.evaluate('overlayKind'),shell.evaluate('autoToolbarOpen')))
  def rect(sel):return shell.locator(sel).bounding_box()
  def shot(name):subprocess.run(['import','-window','root',str(root/('Jelajah-Beta15-'+name+'.png'))],check=True)
  def outside():ox,oy=offset();r=rect('#page');move(ox+r['x']+r['width']*.65,oy+r['y']+r['height']*.6);shell.wait_for_timeout(350)
  def lane():
   return shell.evaluate("Array.from(document.querySelectorAll('#sidebar .tab-select[data-tab]')).map(n=>{let r=n.querySelector('.tab-icon').getBoundingClientRect();return [n.dataset.tab,r.x+r.width/2,r.y+r.height/2]})")
  shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter');shell.wait_for_timeout(700)
  assert shell.locator('#sidebar [data-omnibox]').count()==0
  assert shell.locator('#main-address').is_visible()
  assert not shell.evaluate('state.toolbarAutoHide')
  assert rect('#page')['y']>=49
  expanded=lane();shot('Permanent')
  shell.locator('#sidebar [data-action=collapse]').click();shell.wait_for_timeout(400)
  assert shell.locator('#main-address').is_visible() and lane()==expanded
  shot('Collapsed')
  # Hover uses same short tab lane, no empty address placeholder.
  native_move(shell,'.sidebar .tab-row.active');overlay=get_overlay('sidebar','.sidebar .tab-row.active')
  assert overlay.locator('[data-omnibox]').count()==0
  assert overlay.evaluate("Array.from(document.querySelectorAll('.sidebar .tab-select[data-tab]')).map(n=>{let r=n.querySelector('.tab-icon').getBoundingClientRect();return [n.dataset.tab,r.x+r.width/2,r.y+r.height/2]})")==expanded
  outside();assert not shell.evaluate('hoverOpen')
  # Permanent main toolbar turns into a floating top strip. Website is not resized when it reveals.
  native_click(shell,'#webtoolbar [data-action=toolbar-autohide]');shell.wait_for_timeout(500)
  assert shell.evaluate('state.toolbarAutoHide');old=rect('#page');assert old['y']<=1
  overlay=get_overlay('toolbar','#auto-address');shot('Auto-Revealed')
  outside();assert not shell.evaluate('autoToolbarOpen');assert rect('#page')==old;shot('Auto-Hidden')
  # Real pointer approaches the top edge of a native page.
  ox,oy=offset();move(ox+old['x']+200,oy+old['y']+3);shell.wait_for_timeout(500)
  overlay=get_overlay('toolbar','#auto-address');assert rect('#page')==old
  outside();assert not shell.evaluate('autoToolbarOpen')
  # Native page shortcut reveals and focuses; type immediately after confirming selected URL.
  ox,oy=offset();click(ox+old['x']+250,oy+old['y']+200);shortcut('l');overlay=get_overlay('toolbar','#auto-address');shell.wait_for_timeout(150)
  selected(overlay,'auto-address','auto-ctrl-l');typing('zebra');shell.wait_for_timeout(600);typed(overlay,'auto-address','zebra')
  typing('x');shell.wait_for_timeout(200);typed(overlay,'auto-address','zebrax');assert rect('#page')==old;shot('Auto-Editing')
  # Navigate to fixture only, with native Enter.
  overlay.locator('#auto-address').fill(url+'/next');key('Return');shell.wait_for_timeout(600)
  assert shell.evaluate('current().url')==url+'/next'
  assert not shell.evaluate('autoToolbarOpen')
  shortcut('l');overlay=get_overlay('toolbar','#auto-address');native_click(overlay,'[data-action=toolbar-autohide]');shell.wait_for_timeout(500)
  assert not shell.evaluate('state.toolbarAutoHide') and shell.locator('#main-address').is_visible()
  # Pinned popover operates on real tabs in this workspace, including search/unpin.
  shell.locator('#sidebar [data-action=collapse]').click();shell.wait_for_timeout(400)
  shell.evaluate("u=>{addTab(normalize(u+'/alpha'));togglePin(active().id);addTab(normalize(u+'/beta'));togglePin(active().id);addTab(normalize(u+'/ordinary'))}",url)
  shell.wait_for_timeout(500)
  assert shell.evaluate('tabs().filter(t=>t.pinned).length')==2
  assert shell.locator('#sidebar .tabs-scroll .tab-row').count()==2
  shell.locator('#sidebar [data-action=pinned-popover]').click();shell.wait_for_timeout(250)
  assert shell.locator('#pinned-query').is_visible() and shell.locator('.pinned-results .pinned-row').count()==2
  shot('Pinned')
  shell.locator('#pinned-query').fill('alpha');assert shell.locator('.pinned-results .pinned-row').count()==1
  shell.locator('.pinned-results .pinned-row .tab-select').click();shell.wait_for_timeout(300)
  assert shell.evaluate('current().url').endswith('/alpha') and not shell.evaluate('pinnedOpen')
  shell.locator('#sidebar [data-action=pinned-popover]').click();shell.locator('#pinned-query').fill('beta')
  shell.locator('.pinned-results [data-unpin-tab]').click();shell.wait_for_timeout(200)
  assert shell.evaluate('tabs().filter(t=>t.pinned).length')==1
  shell.locator('#sidebar [data-action=pinned-popover]').click();shell.wait_for_timeout(200)
  shell.locator('#sidebar [data-action=collapse]').click();shell.wait_for_timeout(400)
  native_click(shell,'#sidebar [data-action=pinned-popover]');overlay=get_overlay('sidebar','#pinned-query');shell.wait_for_timeout(200)
  assert overlay.locator('.pinned-results .pinned-row').count()==1
  overlay.locator('#pinned-query').fill('alpha');shell.wait_for_timeout(200);assert overlay.locator('.pinned-results .pinned-row').count()==1
  shot('Pinned-Collapsed')
  overlay.locator('.pinned-results .tab-select').click();shell.wait_for_timeout(300)
  assert shell.evaluate('current().url').endswith('/alpha')
  # Native three-pane geometry stays identical before/after auto-hide reveal and Ctrl+L selects the active pane.
  shell.evaluate("u=>{let first=active().id;addTab(normalize(u+'/left'));let second=active().id;tileInsert(second,first,'right');addTab(normalize(u+'/right'));let third=active().id;selectTab(second);tileInsert(third,second,'bottom')}",url);shell.wait_for_timeout(600)
  assert shell.locator('.tile-slot').count()==3
  shell.locator('#webtoolbar [data-action=toolbar-autohide]').click();shell.wait_for_timeout(400)
  before=shell.locator('.tile-slot').evaluate_all("els=>els.map(e=>{const r=e.getBoundingClientRect();return [e.dataset.paneId,r.x,r.y,r.width,r.height]})")
  outside();shortcut('l');overlay=get_overlay('toolbar','#auto-address');shell.wait_for_timeout(150)
  selected(overlay,'auto-address','dwindle-ctrl-l')
  assert overlay.locator('#auto-address').input_value()==shell.evaluate('current().url')
  assert shell.locator('.tile-slot').evaluate_all("els=>els.map(e=>{const r=e.getBoundingClientRect();return [e.dataset.paneId,r.x,r.y,r.width,r.height]})")==before
  shot('Dwindle-Auto')
  print('PASS permanent/auto-hide, actual pointer reveal, Ctrl+L select and type, pinned search/select/unpin on both modes, fixed lanes and Dwindle non-resize',flush=True)
finally:
 proc.terminate()
 try:proc.wait(5)
 except:proc.kill()
 srv.shutdown()
