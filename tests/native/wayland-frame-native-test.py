"""Force Linux client frame in X11 as a portable native GUI regression test."""
import os, time, subprocess, tempfile, urllib.request, http.server, threading, ctypes
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get("JELAJAH_TEST_PKG",ROOT/"stage/opt/jelajah"))
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=b'<!doctype html><title>Client frame test</title><body style="background:#25435b;color:white"><h1>Local website</h1></body>'
  self.send_response(200);self.end_headers();self.wfile.write(data)
 def log_message(self,*a):pass
httpd=http.server.ThreadingHTTPServer(("127.0.0.1",0),Handler)
threading.Thread(target=httpd.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{httpd.server_address[1]}/"
def test(enable):
 with tempfile.TemporaryDirectory(prefix="jelajah-frame-") as directory:
  env=dict(os.environ,HOME=directory,XDG_CONFIG_HOME=directory+"/config",XDG_CACHE_HOME=directory+"/cache",XDG_DATA_HOME=directory+"/data")
  args=[str(pkg/"electron"),"--disable-setuid-sandbox","--disable-gpu","--jelajah-isolated-test","--remote-debugging-port=9392"]
  if enable: args+=["--jelajah-window-frame=client"]
  p=subprocess.Popen(args,env=env,stdout=open(ROOT/("frame-"+str(enable)+".log"),"w"),stderr=subprocess.STDOUT)
  try:
   for _ in range(120):
    try: urllib.request.urlopen("http://127.0.0.1:9392/json/version",timeout=.3).close();break
    except:time.sleep(.2)
   else:raise AssertionError("No debugger")
   with sync_playwright() as pw:
    b=pw.chromium.connect_over_cdp("http://127.0.0.1:9392")
    for _ in range(120):
     shell=next((p for c in b.contexts for p in c.pages if p.url.endswith("chrome.html")),None)
     if shell:break
     time.sleep(.1)
    assert shell
    shell.wait_for_selector("#main-address");shell.wait_for_timeout(480)
    shell.locator("#main-address").fill(url);shell.locator("#main-address").press("Enter");shell.wait_for_timeout(900)
    assert shell.evaluate("window.nativeJelajah.clientFrame()")==enable
    for scale in (1,1.1,1.25,1.5):
     shell.evaluate(f"setUiScale({scale})");shell.wait_for_timeout(350)
     metrics=shell.evaluate("""({h:innerHeight,root:browserRect(document.querySelector('#shell')),frame:browserRect(document.querySelector('#window-titlebar')),page:browserRect(document.querySelector('#page')),wco:navigator.windowControlsOverlay?.visible})""")
     print(enable,scale,metrics,flush=True)
     expected=32 if enable else 0
     assert abs(metrics["root"]["y"]-expected)<1.5, metrics
     assert abs(metrics["root"]["y"]+metrics["root"]["height"]-metrics["h"])<1.5,metrics
     assert metrics["page"]["y"]>=expected-1.5
     if enable: assert metrics["wco"] or shell.locator(".fallback-close").is_visible()
    if enable:
     shell.evaluate("setUiScale(1);openPalette()");shell.wait_for_timeout(450)
     overlay=next(p for c in b.contexts for p in c.pages if p.url.endswith("overlay.html"))
     print("overlay height",overlay.evaluate("innerHeight"),flush=True)
     assert abs(overlay.evaluate("innerHeight")-(shell.evaluate("innerHeight")-32))<2
     subprocess.run(["import","-window","root",str(ROOT/"Wayland-fallback-X11.png")],check=True)
     shell.evaluate("closePalette(false)");shell.wait_for_timeout(300)
     shell.evaluate("state.collapsed=true;render(false)");shell.wait_for_timeout(350)
     shell.evaluate("openHover()");shell.wait_for_timeout(450)
     assert abs(overlay.evaluate("innerHeight")-(shell.evaluate("innerHeight")-32))<2
     shell.evaluate("closeHover(false);state.collapsed=false;render(false)");shell.wait_for_timeout(350)
     print("PASS hover sidebar respects title strip",flush=True)
     shell.evaluate("state.theme='dark';document.documentElement.dataset.theme=state.theme;syncWindowTheme();render(true)");shell.wait_for_timeout(500)
     assert shell.evaluate("getComputedStyle(document.getElementById('window-titlebar')).backgroundColor")=='rgb(28, 28, 30)'
     subprocess.run(["import","-window","root",str(ROOT/"Wayland-fallback-dark-X11.png")],check=True)
     # Fullscreen must not reserve the title bar, if the window manager supports it.
     shell.evaluate("window.nativeJelajah.fullscreen()");shell.wait_for_timeout(350)
     if shell.evaluate("window.nativeJelajah.fullscreenInfo()"):
      assert shell.locator("#window-titlebar").is_hidden()
      assert abs(shell.locator("#shell").bounding_box()["y"])<1.5
      shell.evaluate("window.nativeJelajah.fullscreen()");shell.wait_for_timeout(350)
      assert shell.locator("#window-titlebar").is_visible()
      print("PASS fullscreen titlebar hide/restore",flush=True)
     else:print("LIMITATION: fullscreen compositor unavailable",flush=True)
     if shell.evaluate("navigator.windowControlsOverlay?.visible"):
      origin=shell.evaluate("[screenX,screenY,innerWidth]")
      x11=ctypes.CDLL("libX11.so.6");xt=ctypes.CDLL("libXtst.so.6")
      x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
      d=x11.XOpenDisplay(None);assert d
      x11.XFlush.argtypes=[ctypes.c_void_p]
      xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong]
      xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
      xt.XTestFakeMotionEvent(d,-1,int(origin[0]+origin[2]-22),int(origin[1]+16),0)
      xt.XTestFakeButtonEvent(d,1,1,0);xt.XTestFakeButtonEvent(d,1,0,0);x11.XFlush(d)
      print("Clicked native WCO close",flush=True)
     else:
      try:shell.locator(".fallback-close").click()
      except Exception:pass
     p.wait(timeout=10)
     assert p.returncode==0
     print("PASS native window close",flush=True)
    else:print("PASS normal X11 untouched",flush=True)
  finally:
   if p.poll() is None:p.terminate()
   try:p.wait(timeout=8)
   except:p.kill();p.wait()
test(True)
test(False)
httpd.shutdown()
