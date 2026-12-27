"""Real X11 input regression for untrusted page draggable CSS under Linux client frame.
Set EXPECT_FIXED=0 only for reproducing the pre-fix bug.
"""
import os, time, subprocess, tempfile, urllib.request, http.server, threading, ctypes
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get("JELAJAH_TEST_PKG",ROOT/"stage/opt/jelajah"))
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=b'''<!doctype html><title>Guest drag fixture</title><style>body{margin:0;background:#20242a;color:white}header{height:64px;display:flex;align-items:center;gap:8px;padding:0 16px;background:#333;-webkit-app-region:drag!important;app-region:drag!important}button{height:36px;width:110px}main{padding:16px}</style><header><button id="switch">Switch</button><button id="search">Search</button><button id="collapse">Collapse</button></header><main><button id="normal">Normal</button><input id="input"></main><script>window.clicks=[];document.addEventListener('click',e=>clicks.push(e.target.id));</script>'''
  self.send_response(200);self.end_headers();self.wfile.write(data)
 def log_message(self,*a):pass
httpd=http.server.ThreadingHTTPServer(("127.0.0.1",0),Handler)
threading.Thread(target=httpd.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{httpd.server_address[1]}/"
x11=ctypes.CDLL("libX11.so.6");xt=ctypes.CDLL("libXtst.so.6")
x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
d=x11.XOpenDisplay(None);assert d
x11.XFlush.argtypes=[ctypes.c_void_p]
xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
def click(x,y):
 xt.XTestFakeMotionEvent(d,-1,int(x),int(y),0);x11.XFlush(d);time.sleep(.2)
 xt.XTestFakeButtonEvent(d,1,1,0);xt.XTestFakeButtonEvent(d,1,0,0);x11.XFlush(d);time.sleep(.2)
with tempfile.TemporaryDirectory(prefix="jelajah-guest-drag-") as directory:
 env=dict(os.environ,HOME=directory,XDG_CONFIG_HOME=directory+"/config",XDG_CACHE_HOME=directory+"/cache",XDG_DATA_HOME=directory+"/data")
 args=[str(pkg/"electron"),"--disable-setuid-sandbox","--disable-gpu","--jelajah-isolated-test","--remote-debugging-port=9393","--jelajah-window-frame=client"]
 p=subprocess.Popen(args,env=env,stdout=open(ROOT/"guest-drag.log","w"),stderr=subprocess.STDOUT)
 try:
  for _ in range(120):
   try:urllib.request.urlopen("http://127.0.0.1:9393/json/version",timeout=.3).close();break
   except:time.sleep(.2)
  else:raise AssertionError("No debugger")
  with sync_playwright() as pw:
   b=pw.chromium.connect_over_cdp("http://127.0.0.1:9393")
   for _ in range(120):
    shell=next((p for c in b.contexts for p in c.pages if p.url.endswith("chrome.html")),None)
    if shell:break
    time.sleep(.1)
   assert shell
   shell.wait_for_selector("#main-address");shell.wait_for_timeout(480)
   shell.locator("#main-address").fill(url);shell.locator("#main-address").press("Enter");shell.wait_for_timeout(1000)
   guest=next(p for c in b.contexts for p in c.pages if p.url==url)
   for scale in (1,1.1,1.25,1.5):
    shell.evaluate(f"setUiScale({scale})");shell.wait_for_timeout(350)
    origin=shell.evaluate("({x:screenX,y:screenY,page:browserRect(document.querySelector('#page'))})")
    print("geometry",scale,origin,"style",guest.evaluate("getComputedStyle(document.querySelector('header')).webkitAppRegion"),flush=True)
    guest.evaluate("clicks=[]")
    for name in ("switch","search","collapse","normal"):
     r=guest.locator("#"+name).bounding_box()
     click(origin["x"]+origin["page"]["x"]+r["x"]+r["width"]/2,origin["y"]+origin["page"]["y"]+r["y"]+r["height"]/2)
    observed=guest.evaluate("clicks")
    print("actual clicks",scale,observed,flush=True)
    if os.environ.get("EXPECT_FIXED","1")=="1":assert observed==["switch","search","collapse","normal"],observed
   if os.environ.get("EXPECT_FIXED","1")=="1":
    # A site can set the property dynamically with author !important after load.
    guest.evaluate("""document.querySelector('#search').style.setProperty('-webkit-app-region','drag','important')""")
    assert guest.evaluate("getComputedStyle(document.querySelector('#search')).webkitAppRegion")!="drag"
    guest.reload();guest.wait_for_selector("#switch");guest.wait_for_timeout(500)
    r=guest.locator("#switch").bounding_box()
    click(origin["x"]+origin["page"]["x"]+r["x"]+r["width"]/2,origin["y"]+origin["page"]["y"]+r["y"]+r["height"]/2)
    assert guest.evaluate("clicks")==["switch"]
    print("PASS dynamic author CSS + reload",flush=True)
    assert shell.evaluate("getComputedStyle(document.querySelector('#window-titlebar')).webkitAppRegion")=="drag"
    print("PASS trusted titlebar keeps native drag region",flush=True)
 finally:
  if p.poll() is None:p.terminate()
  try:p.wait(timeout=8)
  except:p.kill();p.wait()
httpd.shutdown()
