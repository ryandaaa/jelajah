"""Real Electron page zoom regression. Fresh local origins and an isolated profile."""
import os, time, tempfile, subprocess, threading, http.server, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/redirect':
   self.send_response(302);self.send_header('Location',other+'/landed');self.end_headers();return
  body=f'''<!doctype html><script>window.firstDPR=devicePixelRatio</script><title>Zoom {self.path}</title><h1>Zoom fixture</h1><a id="cross" href="{other if self.headers.get('Host','').startswith('127.') else origin}/linked">Cross origin</a>'''.encode()
  self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('0.0.0.0',0),Handler)
origin=f'http://127.0.0.1:{server.server_port}'
other=f'http://localhost:{server.server_port}'
threading.Thread(target=server.serve_forever,daemon=True).start()
with tempfile.TemporaryDirectory(prefix='jelajah-zoom-') as base:
 env=dict(os.environ,HOME=base,XDG_CONFIG_HOME=base+'/config',XDG_CACHE_HOME=base+'/cache',XDG_DATA_HOME=base+'/data')
 args=[str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9403']
 p=subprocess.Popen(args,env=env,stdout=open(root/'.build/zoom-native.log','w'),stderr=subprocess.STDOUT)
 try:
  for _ in range(120):
   try:urllib.request.urlopen('http://127.0.0.1:9403/json/version',timeout=.3).close();break
   except:time.sleep(.2)
  else:raise AssertionError('No debugger')
  with sync_playwright() as pw:
   b=pw.chromium.connect_over_cdp('http://127.0.0.1:9403')
   def find(url):
    return next((p for c in b.contexts for p in c.pages if p.url==url),None)
   def wait(fn,seconds=20):
    for _ in range(seconds*10):
     try:
      r=fn()
      if r:return r
     except Exception:pass
     pages=[q for c in b.contexts for q in c.pages if not q.is_closed()]
     if pages:pages[0].wait_for_timeout(100)
     else:time.sleep(.1)
    raise AssertionError('condition timed out: '+str([q.url for c in b.contexts for q in c.pages]))
   shell=wait(lambda:next((p for c in b.contexts for p in c.pages if p.url.endswith('chrome.html')),None))
   shell.wait_for_selector('#main-address');shell.wait_for_timeout(400)
   errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
   ev=shell.evaluate
   def page(url):
    q=wait(lambda:find(url));q.wait_for_selector('h1');return q
   def zoom(q,expected,label):
    q.wait_for_load_state('domcontentloaded');q.wait_for_timeout(350)
    actual=q.evaluate('({first:window.firstDPR,now:devicePixelRatio})')
    print(label,actual,'expected',expected,flush=True)
    assert abs(actual['now']-expected)<.03,(label,actual)
   def address(url):
    shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter')
   ev("openInternal('settings')")
   shell.locator('[data-default-page-zoom]').select_option('1.5')
   wait(lambda:ev('state.defaultPageZoom===1.5'))
   ev('addTab()');address(origin+'/first')
   a=ev('active().id');first=page(origin+'/first')
   zoom(first,1.5,'first navigation') 
   first.locator('#cross').click();linked=page(other+'/linked')
   zoom(linked,1.5,'cross-origin link')
   ev('changeZoom(1)');override=ev('currentZoom()');zoom(linked,override,'tab override')
   address(origin+'/redirect');landed=page(other+'/landed')
   zoom(landed,override,'redirect preserves override')
   ev('addTab()');address(other+'/second');b_id=ev('active().id');second=page(other+'/second')
   zoom(second,1.5,'second tab same origin with default')
   zoom(landed,override,'background same-origin tab unaffected')
   ev('(id)=>selectTab(id)',a);zoom(landed,override,'switch to override')
   ev('changeZoom(0,true)');zoom(landed,1.5,'reset to default')
   ev('nativeJelajah.reload(active().id,true)');landed.wait_for_load_state('load');zoom(landed,1.5,'hard reload')
   ev("openInternal('settings')");shell.locator('[data-default-page-zoom]').select_option('1.25')
   wait(lambda:ev('state.defaultPageZoom===1.25'));zoom(landed,1.25,'live default update');zoom(second,1.25,'other tab default update')
   ev('(id)=>selectTab(id)',b_id);zoom(second,1.25,'switch after setting change')
   # A fresh native view inside Dwindle shares the origin, not the zoom.
   ev('(url)=>openLinkInSplit(active().id,url)',other+'/split')
   split=page(other+'/split');zoom(split,1.25,'fresh Dwindle pane')
   ev('changeZoom(1)');zoom(split,1.5,'Dwindle pane override')
   zoom(second,1.25,'neighbor pane unaffected')
   assert not errors,errors
   print('PASS native zoom navigation, redirect, same-origin isolation, override, reset, reload, settings and Dwindle',flush=True)
 finally:
  p.terminate()
  try:p.wait(timeout=8)
  except:p.kill();p.wait()
server.shutdown()
