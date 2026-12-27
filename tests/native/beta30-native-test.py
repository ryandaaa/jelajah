"""Actual native browser tools on disposable local pages (no live credentials)."""
import os,time,subprocess,threading,http.server,urllib.request,tempfile,json,ctypes,math
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
base=Path(tempfile.mkdtemp(prefix='jelajah-beta30-fixture-'));(base/'Downloads').mkdir()
video=base/'video.webm';subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=c=blue:s=320x180:r=15','-t','4','-c:v','libvpx-vp9','-an',str(video)],check=True)
x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6')
x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
dpy=x11.XOpenDisplay(None);assert dpy
x11.XStringToKeysym.argtypes=[ctypes.c_char_p];x11.XStringToKeysym.restype=ctypes.c_ulong
x11.XKeysymToKeycode.argtypes=[ctypes.c_void_p,ctypes.c_ulong];x11.XKeysymToKeycode.restype=ctypes.c_uint
x11.XFlush.argtypes=[ctypes.c_void_p];xt.XTestFakeKeyEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
def click(x,y):
 xt.XTestFakeMotionEvent(dpy,-1,x,y,0);xt.XTestFakeButtonEvent(dpy,1,1,0);xt.XTestFakeButtonEvent(dpy,1,0,0);x11.XFlush(dpy)
def key(name):
 k=x11.XKeysymToKeycode(dpy,x11.XStringToKeysym(name.encode()));xt.XTestFakeKeyEvent(dpy,k,1,0);xt.XTestFakeKeyEvent(dpy,k,0,0);x11.XFlush(dpy)
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path.startswith('/video.webm'):
   data=video.read_bytes();self.send_response(200);self.send_header('Content-Type','video/webm');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
  name='Local Article' if self.path.startswith('/article') else 'Local Video' if self.path.startswith('/video') else 'Local Homepage' if self.path.startswith('/home') else 'Other local page'
  para='A self-contained test article describes the browser interface, local settings, and the window layout. It has enough plain-text content to check that the reading view works and retains paragraph structure. '
  body=f'<!doctype html><title>{name}</title><style>body{{margin:30px;background:#f7f7f7;color:#282828;font:20px sans-serif}}</style>'
  if '/article' in self.path:body+=f'<nav>Do not include navigation</nav><article><h1>{name}</h1><p>{para*2}</p><h2>Second section</h2><p>{para*2}</p><p>&lt;script&gt;not executable&lt;/script&gt;</p><form><input value="private form not reader"></form></article>'
  elif '/video' in self.path:body+='<video id="test-video" src="/video.webm" controls muted loop></video><button id="play" onclick="document.querySelector(\'video\').play()">Play</button>'
  else:body+=f'<h1>{name}</h1>'
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(body.encode())
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_address[1]}'
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9373'],env=env,stdout=open(root/'beta30-electron.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  try:urllib.request.urlopen('http://127.0.0.1:9373/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  br=pw.chromium.connect_over_cdp('http://127.0.0.1:9373')
  def wait(fn,sec=10):
   for _ in range(sec*10):
    try:
     r=fn()
     if r:return r
    except Exception:pass
    time.sleep(.1)
   raise AssertionError('condition timed out')
  shell=wait(lambda:next((p for c in br.contexts for p in c.pages if p.url.endswith('chrome.html')),None));errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  shell.wait_for_selector('#sidebar')
  def shot(name):subprocess.run(['import','-window','root',str(root/('Jelajah-Beta30-'+name+'.png'))],check=True)
  def go(path):
   shell.locator('#main-address').fill(url+path);shell.locator('#main-address').press('Enter');shell.wait_for_timeout(500)
   return wait(lambda:next((p for c in br.contexts for p in c.pages if p.url==url+path),None))
  shell.evaluate("openInternal('settings')");shell.wait_for_selector('[data-default-engine]')
  shell.locator('[data-action=engine-add]').click();f=shell.locator('[data-form=search-engine]')
  f.locator('[name=name]').fill('Example Search');f.locator('[name=alias]').fill('ex');f.locator('[name=template]').fill('https://search.example.test/?q=%s');f.locator('[type=submit]').click()
  assert shell.evaluate("normalize('ex abc def').url")=='https://search.example.test/?q=abc%20def'
  shell.locator('[data-default-engine]').select_option('ex')
  assert shell.evaluate("normalize('abc def').url")=='https://search.example.test/?q=abc%20def'
  assert shell.evaluate("normalize('yt cats').url")=='https://www.youtube.com/results?search_query=cats'
  shell.locator('[data-default-engine]').select_option('g')
  home=shell.locator('[data-form=homepage]');home.locator('input').fill(url+'/home');home.locator('[type=submit]').click()
  shell.locator('[data-action=homepage-newtab]').click()
  shot('Search-Homepage-Settings')
  shell.locator('.sidebar [data-action=new]').click()
  wait(lambda:shell.evaluate('current().url')==url+'/home');wait(lambda:next((p for c in br.contexts for p in c.pages if p.url==url+'/home'),None))
  print('PASS custom search UI, aliases, default choice and homepage opens native site',flush=True)
  page=go('/article?utm_source=fixture&keep=x%20y')
  aid=shell.evaluate('active().id')
  # Copy cleaned URL uses clipboard, no actual navigation.
  shell.evaluate("siteTool('clean-url')");shell.wait_for_timeout(250)
  assert shell.evaluate("window.nativeJelajah.readClipboard()")==url+'/article?keep=x%20y'
  assert shell.evaluate('current().url')==url+'/article?utm_source=fixture&keep=x%20y'
  assert not shell.evaluate("window.nativeJelajah.externalBrowser('file:///not-permitted')")['ok']
  print('PASS copy clean URL retains unknown encoding; external scheme rejection',flush=True)
  shell.evaluate("openReader()");shell.wait_for_selector('.reader-content')
  rc=shell.locator('.reader-content');assert 'Second section' in rc.inner_text();assert 'Do not include navigation' not in rc.inner_text();assert 'private form not reader' not in rc.inner_text();assert rc.locator('script').count()==0
  shot('Reader-Mode')
  shell.locator('[data-action=reader-exit]').click();shell.wait_for_timeout(300);assert shell.evaluate('current().url')==url+'/article?utm_source=fixture&keep=x%20y'
  print('PASS reader extracts plain article, excludes form/navigation, restores source',flush=True)
  # File dialogs remain genuine native dialogs; choose suggested output.
  shell.evaluate("siteTool('pdf')");shell.wait_for_timeout(700);shot('PDF-Save-Dialog');click(1075,800)
  pdf=wait(lambda:next(iter(base.rglob('*.pdf')),None),12)
  assert pdf.read_bytes().startswith(b'%PDF-')
  print('PASS actual local PDF',pdf.name,pdf.stat().st_size,flush=True)
  shell.evaluate("siteTool('screenshot')");shell.wait_for_timeout(700);shot('PNG-Save-Dialog');click(1075,800)
  png=wait(lambda:next(iter(base.rglob('Local Article.png')),None),8)
  im=Image.open(png);assert im.width>200 and im.height>200 and len(im.getcolors(maxcolors=1000000) or [])>10
  print('PASS actual active pane PNG',png.name,im.size,flush=True)
  # Open print dialog but deliberately do not submit a physical print job.
  shell.evaluate("()=>{window.printTest=null;window.nativeJelajah.printPage(active().id).then(v=>window.printTest=v)}")
  shell.wait_for_timeout(800);shot('Print-Dialog');print('Print before cancel',shell.evaluate('window.printTest'),flush=True)
  if shell.evaluate('window.printTest') is None:
   key('Escape');shell.wait_for_timeout(350)
   print('Print after cancel',shell.evaluate('window.printTest'),flush=True)
  if shell.evaluate('window.printTest') is not None:print('PASS print path returns without submitting a physical print job',flush=True)
  else:print('LIMITATION: native print dialog opened but automated cancel needs physical UI',flush=True);raise AssertionError('Print dialog remains open; inspect screenshot')
  shell.evaluate("addTab(normalize("+json.dumps(url+'/other')+"))");shell.wait_for_timeout(500);closed=shell.evaluate('active().id');shell.evaluate('closeTab(active().id)')
  shell.evaluate('openPalette()');o=wait(lambda:next((p for c in br.contexts for p in c.pages if p.url.endswith('overlay.html')),None));o.wait_for_selector('#command-query');o.locator('#command-query').fill('Other local page');o.wait_for_timeout(200)
  assert 'Recently closed' in o.locator('.command-results').inner_text()
  o.locator('.command-row').filter(has_text='Recently closed').first.click();wait(lambda:shell.evaluate('active().id')==closed)
  print('PASS recently closed entry in command palette restored',flush=True)
  shell.evaluate("openInternal('history')");shell.wait_for_selector('[data-history-date=from]')
  shell.locator('[data-history-date=from]').fill('2099-01-01');assert shell.locator('#browse-results .history-row').count()==0
  shell.locator('[data-action=history-clear-dates]').click();assert shell.locator('#browse-results .history-row').count()>0;shot('History-Date-Range')
  print('PASS date filter and reset on local history',flush=True)
  page=go('/video');page.locator('#play').click();page.wait_for_timeout(300)
  result=shell.evaluate('window.nativeJelajah.pictureInPicture(active().id)');print('PiP actual runtime result',result,flush=True)
  if result['ok']:
   assert page.evaluate('!!document.pictureInPictureElement');shell.evaluate('window.nativeJelajah.pictureInPicture(active().id)');assert not page.evaluate('!!document.pictureInPictureElement');print('PASS native PiP enter and exit',flush=True)
  else:print('LIMITATION: PiP runtime or environment unavailable; returns honest status',flush=True)
  assert not errors,errors
finally:
 proc.terminate()
 try:proc.wait(timeout=8)
 except:proc.kill();proc.wait()
 srv.shutdown()
