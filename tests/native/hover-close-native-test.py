"""Real X11 pointer regression: closing tabs does not dismiss collapsed hover rail."""
import ctypes, os, subprocess, tempfile, threading, time, http.server, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6')
x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
dpy=x11.XOpenDisplay(None);assert dpy
x11.XFlush.argtypes=[ctypes.c_void_p]
xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
def move(x,y):
 xt.XTestFakeMotionEvent(dpy,-1,round(x),round(y),0);x11.XFlush(dpy)
def press(button=1):
 xt.XTestFakeButtonEvent(dpy,button,1,0);x11.XFlush(dpy);time.sleep(.08)
 xt.XTestFakeButtonEvent(dpy,button,0,0);x11.XFlush(dpy)
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  body=f'<!doctype html><title>Fixture {self.path}</title><h1>{self.path}</h1>'.encode()
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=srv.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{srv.server_port}'
def run(scale):
 with tempfile.TemporaryDirectory(prefix='jelajah-hover-close-') as base:
  env=dict(os.environ,HOME=base,XDG_CONFIG_HOME=base+'/config',XDG_CACHE_HOME=base+'/cache',XDG_DATA_HOME=base+'/data')
  p=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9405'],env=env,stdout=open(root/'.build/hover-close.log','w'),stderr=subprocess.STDOUT)
  try:
   for _ in range(150):
    try:urllib.request.urlopen('http://127.0.0.1:9405/json/version',timeout=.3).close();break
    except:time.sleep(.2)
   else:raise AssertionError('No debugger')
   with sync_playwright() as pw:
    b=pw.chromium.connect_over_cdp('http://127.0.0.1:9405')
    def wait(fn,seconds=10):
     for _ in range(seconds*10):
      try:
       v=fn()
       if v:return v
      except Exception:pass
      pages=[q for c in b.contexts for q in c.pages if not q.is_closed()]
      if pages:pages[0].wait_for_timeout(100)
      else:time.sleep(.1)
     raise AssertionError('condition timed out')
    shell=wait(lambda:next((q for c in b.contexts for q in c.pages if q.url.endswith('chrome.html')),None))
    shell.wait_for_selector('#main-address');shell.wait_for_timeout(400)
    ev=shell.evaluate
    errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
    def point(loc,x=.5,y=.5):
     r=loc.bounding_box();ox,oy=ev('[screenX,screenY]')
     return ox+r['x']+r['width']*x,oy+r['y']+r['height']*y
    def click(loc,button=1):
     move(*point(loc));shell.wait_for_timeout(120);press(button)
    def tab(path):
     ev('(url)=>addTab(normalize(url))',origin+path)
     wait(lambda:next((q for c in b.contexts for q in c.pages if q.url==origin+path),None))
     return ev('active().id')
    shell.locator('#main-address').fill(origin+'/first');shell.locator('#main-address').press('Enter')
    wait(lambda:ev('current().url')==origin+'/first');first=ev('active().id')
    second=tab('/second');third=tab('/third');pinned=tab('/pinned');ev('(id)=>togglePin(id)',pinned);fourth=tab('/fourth')
    ev('(z)=>{setUiScale(z);state.collapsed=true;save();render(false)}',scale)
    shell.wait_for_timeout(450)
    move(*point(shell.locator('#page'),.8,.7));shell.wait_for_timeout(200)
    move(*point(shell.locator(f'#sidebar [data-tab="{third}"]')))
    wait(lambda:ev('hoverOpen'))
    h=wait(lambda:next((q for c in b.contexts for q in c.pages if q.url.endswith('overlay.html')),None))
    h.wait_for_selector('[data-mode="sidebar"] .tab-row');shell.wait_for_timeout(400)
    def present(id):return ev('(id)=>state.tabs.some(t=>t.id===id)',id)
    def closed(id):
     wait(lambda:not present(id))
     h.wait_for_timeout(450)
     assert ev('hoverOpen && overlayKind==="sidebar" && state.collapsed'),('hover closed',id,ev('[hoverOpen,overlayKind]'))
     assert h.locator(f'[data-close-tab="{id}"]').count()==0
    # The pinned popover shares the same close handler and remains available.
    click(h.locator('[data-action="pinned-popover"]'))
    h.wait_for_selector(f'.pinned-popover [data-close-tab="{pinned}"]')
    click(h.locator(f'.pinned-popover [data-close-tab="{pinned}"]'));closed(pinned)
    assert h.locator('.pinned-empty').count()==1
    click(h.locator('[data-action="pinned-popover"]'));h.wait_for_selector('.pinned-popover',state='detached')
    # Close background tab, then active tab, then its replacement, without
    # ever leaving the expanded native hover view.
    click(h.locator(f'[data-close-tab="{third}"]'));closed(third)
    click(h.locator(f'[data-close-tab="{fourth}"]'));closed(fourth)
    assert ev('active().id')==second
    click(h.locator(f'[data-close-tab="{second}"]'));closed(second)
    assert ev('active().id')==first
    # Tab context menu must dismiss just its menu, not the expanded rail.
    click(h.locator(f'[data-tab="{first}"]'),3)
    h.wait_for_selector('.hover-menu [data-action="close-selected"]')
    click(h.locator('.hover-menu [data-action="close-selected"]'));closed(first)
    assert ev('tabs().length===1 && current().kind==="home"')
    assert h.locator('.tab-row').count()==1
    # Actual pointer leaving the sidebar must still hide it.
    move(*point(shell.locator('#page'),.8,.7))
    wait(lambda:not ev('hoverOpen'))
    assert not errors,errors
    print('PASS close pinned, background, active, replacement and last tab via context menu; leave works at',scale,flush=True)
  finally:
   if p.poll() is None:p.terminate()
   try:p.wait(timeout=8)
   except:p.kill();p.wait()
run(1)
run(1.25)
srv.shutdown()
