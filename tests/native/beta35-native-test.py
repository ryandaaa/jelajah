"""Native Linux keyboard, MRU, zoom and loading state regression."""
import os,time,subprocess,threading,http.server,urllib.request,tempfile,ctypes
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
def click(x,y):
 xt.XTestFakeMotionEvent(dpy,-1,round(x),round(y),0);x11.XFlush(dpy);time.sleep(.12)
 xt.XTestFakeButtonEvent(dpy,1,1,0);xt.XTestFakeButtonEvent(dpy,1,0,0);x11.XFlush(dpy)
def key(name,down=True,up=True):
 k=x11.XKeysymToKeycode(dpy,x11.XStringToKeysym(name.encode()));assert k,name
 if down:xt.XTestFakeKeyEvent(dpy,k,1,0)
 if up:xt.XTestFakeKeyEvent(dpy,k,0,0)
 x11.XFlush(dpy)
def shortcut(k):key('Control_L',up=False);key(k);key('Control_L',down=False)
requests=[]
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/cache':requests.append((self.headers.get('Cache-Control'),self.headers.get('Pragma')))
  if self.path=='/slow':time.sleep(2.5)
  body=('<!doctype html><title>'+self.path+'</title><style>body{margin:0;font:22px system-ui;background:#29475a;color:white}</style><h1>'+self.path+'</h1><input id="input"><button id="test">Click</button>').encode()
  self.send_response(200);self.send_header('Cache-Control','max-age=3600');self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_address[1]}'
def run(client):
 with tempfile.TemporaryDirectory(prefix='jelajah35-') as base:
  env=dict(os.environ,HOME=base,XDG_CONFIG_HOME=base+'/config',XDG_CACHE_HOME=base+'/cache',XDG_DATA_HOME=base+'/data')
  args=[str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9394']
  if client:args.append('--jelajah-window-frame=client')
  p=subprocess.Popen(args,env=env,stdout=open(root/('beta35-'+str(client)+'.log'),'w'),stderr=subprocess.STDOUT)
  try:
   for _ in range(120):
    try:urllib.request.urlopen('http://127.0.0.1:9394/json/version',timeout=.3).close();break
    except:time.sleep(.2)
   else:raise AssertionError('No debugger')
   with sync_playwright() as pw:
    b=pw.chromium.connect_over_cdp('http://127.0.0.1:9394')
    def wait(fn,seconds=8):
     for _ in range(seconds*10):
      v=fn()
      if v:return v
      pages=[p for c in b.contexts for p in c.pages if not p.is_closed()]
      if pages:pages[0].wait_for_timeout(100)
      else:time.sleep(.1)
     raise AssertionError('condition timed out')
    shell=wait(lambda:next((p for c in b.contexts for p in c.pages if p.url.endswith('chrome.html')),None))
    shell.wait_for_selector('#main-address');shell.wait_for_timeout(500)
    errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
    def ev(expr,arg=None):return shell.evaluate(expr,arg)
    def page(path):return next((p for c in b.contexts for p in c.pages if p.url==origin+path),None)
    def overlay():return next(p for c in b.contexts for p in c.pages if p.url.endswith('overlay.html'))
    def new(path):
     ev('(url)=>addTab(normalize(url))',origin+path)
     wait(lambda:page(path));page(path).wait_for_selector('#test');shell.wait_for_timeout(250)
     return ev('active().id')
    def tabclick(id):
     loc=shell.locator('[data-tab="'+id+'"]').first
     r=loc.bounding_box();ox,oy=ev('[screenX,screenY]');click(ox+r['x']+r['width']/2,oy+r['y']+r['height']/2);shell.wait_for_timeout(250)
    a=new('/a');bb=new('/b');cc=new('/c')
    tabclick(a);assert ev('active().id')==a
    shortcut('l');wait(lambda:ev("document.activeElement.id==='main-address'&&document.activeElement.selectionEnd-document.activeElement.selectionStart===document.activeElement.value.length"));print('PASS Ctrl+L immediately after tab select',client,flush=True)
    shortcut('k');wait(lambda:ev('commandOpen') and overlay().locator('#command-query').count());print('PASS Ctrl+K from focused address',flush=True)
    shortcut('l');wait(lambda:ev("!commandOpen&&document.activeElement.id==='main-address'"));print('PASS Ctrl+L from command overlay',flush=True)
    tabclick(bb);shortcut('w');wait(lambda:ev('(id)=>!state.tabs.some(t=>t.id===id)',bb));print('PASS Ctrl+W immediately after tab select',flush=True)
    tabclick(a);assert ev('active().id')==a
    key('Control_L',up=False);key('Tab')
    wait(lambda:ev('!!mruCycle') and overlay().locator('.mru-item.selected').count())
    assert ev('active().id')==a
    print('MRU highlight',overlay().locator('.mru-item.selected').inner_text(),flush=True)
    key('Tab');wait(lambda:ev('mruCycle?.index===2'))
    if client:subprocess.Popen(['import','-window','root',str(root/'Beta35-MRU.png')])
    target=ev('mruCycle.ordered[mruCycle.index]');key('Control_L',down=False);wait(lambda:ev('active().id')==target and ev('mruCycle===null'));print('PASS Ctrl held, rotate highlight, release or timeout commits',flush=True)
    key('Control_L',up=False);key('Tab');wait(lambda:ev('!!mruCycle'));original=ev('active().id');key('Escape');key('Control_L',down=False);wait(lambda:ev('mruCycle===null'));assert ev('active().id')==original;print('PASS Escape cancels MRU',flush=True)
    ev("addTab(pageRef('settings'))");shell.wait_for_timeout(300)
    shell.locator('[data-default-page-zoom]').select_option('1.25');wait(lambda:ev('state.defaultPageZoom===1.25'))
    assert ev('currentZoom()')==1
    new('/zoom');assert ev('currentZoom()')==1.25;print('page viewport',page('/zoom').evaluate('devicePixelRatio'),flush=True)
    assert abs(page('/zoom').evaluate('devicePixelRatio')-1.25)<.05
    ev('changeZoom(1)');assert ev('currentZoom()')==1.5
    ev('changeZoom(0,true)');assert ev('currentZoom()')==1.25
    print('PASS global page zoom + override + reset',flush=True)
    ev('(url)=>addTab(normalize(url))',origin+'/slow');shell.wait_for_timeout(450)
    assert shell.locator('.loading-skeleton').is_visible()
    if client:subprocess.run(['import','-window','root',str(root/'Beta35-Skeleton.png')],check=True)
    wait(lambda:page('/slow'));page('/slow').wait_for_selector('#test')
    # Actual user pointer reaches guest once it replaces placeholder.
    r=shell.locator('#page').bounding_box();ox,oy=ev('[screenX,screenY]');box=page('/slow').locator('#input').bounding_box()
    shell.wait_for_timeout(350);click(ox+r['x']+box['x']*1.25+box['width']*1.25/2,oy+r['y']+box['y']*1.25+box['height']*1.25/2)
    wait(lambda:page('/slow').evaluate("document.activeElement.id==='input'"))
    print('PASS slow document skeleton; real guest input afterwards',flush=True)
    new('/cache');count=len(requests);shortcut('r');wait(lambda:len(requests)>count);normal=requests[-1];shell.wait_for_timeout(400)
    count=len(requests);key('Control_L',up=False);key('Shift_L',up=False);key('r');key('Shift_L',down=False);key('Control_L',down=False);wait(lambda:len(requests)>count);hard=requests[-1]
    print('reload request headers',normal,hard,flush=True)
    assert hard[0]=='no-cache' or hard[1]=='no-cache',hard
    assert normal!=hard,(normal,hard)
    print('PASS Ctrl+R normal vs Ctrl+Shift+R actual HTTP cache bypass',flush=True)
    assert not errors,errors
  finally:
   if p.poll() is None:p.terminate()
   try:p.wait(timeout=8)
   except:p.kill();p.wait()
run(True);run(False);srv.shutdown()
