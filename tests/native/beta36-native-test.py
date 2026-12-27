"""Real Linux mouse navigation/menus and streaming download fixture."""
import os,time,subprocess,threading,tempfile,http.server,urllib.request,ctypes
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6')
x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
d=x11.XOpenDisplay(None);assert d
x11.XFlush.argtypes=[ctypes.c_void_p]
xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
def click(x,y,button=1,repeat=1):
 xt.XTestFakeMotionEvent(d,-1,round(x),round(y),0);x11.XFlush(d);time.sleep(.12)
 for _ in range(repeat):
  xt.XTestFakeButtonEvent(d,button,1,0);x11.XFlush(d);time.sleep(.07);xt.XTestFakeButtonEvent(d,button,0,0);x11.XFlush(d);time.sleep(.04)
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/download':
   size=8*1024*1024;self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Disposition','attachment; filename="speed-fixture.bin"');self.send_header('Content-Length',str(size));self.end_headers()
   try:
    for _ in range(size//65536):
     self.wfile.write(b'x'*65536);self.wfile.flush();time.sleep(.07)
   except (BrokenPipeError,ConnectionResetError):pass
   return
  body=('<!doctype html><title>Fixture '+self.path+'</title><body style="background:#24435b;color:white"><h1>'+self.path+'</h1>'+''.join('<a style="color:white;margin-right:20px" href="/'+i+'">Open '+i+'</a>' for i in 'abcd')+'<a style="color:white" href="/download">Get file</a></body>').encode()
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_address[1]}'
def test(client):
 with tempfile.TemporaryDirectory(prefix='jelajah36-') as base:
  home=Path(base);(home/'Downloads').mkdir();(home/'config').mkdir();(home/'config/user-dirs.dirs').write_text('XDG_DOWNLOAD_DIR="$HOME/Downloads"\n')
  env=dict(os.environ,HOME=base,XDG_CONFIG_HOME=base+'/config',XDG_CACHE_HOME=base+'/cache',XDG_DATA_HOME=base+'/data')
  args=[str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9396']
  if client:args.append('--jelajah-window-frame=client')
  p=subprocess.Popen(args,env=env,stdout=open(root/('beta36-'+str(client)+'.log'),'w'),stderr=subprocess.STDOUT)
  try:
   for _ in range(120):
    try:urllib.request.urlopen('http://127.0.0.1:9396/json/version',timeout=.3).close();break
    except:time.sleep(.2)
   else:raise AssertionError('No debugger')
   with sync_playwright() as pw:
    b=pw.chromium.connect_over_cdp('http://127.0.0.1:9396')
    def wait(fn,seconds=10):
     for _ in range(seconds*10):
      try:
       r=fn()
       if r:return r
      except Exception:pass
      pages=[p for c in b.contexts for p in c.pages if not p.is_closed()]
      if pages:pages[0].wait_for_timeout(100)
      else:time.sleep(.1)
     raise AssertionError('condition timed out')
    shell=wait(lambda:next((p for c in b.contexts for p in c.pages if p.url.endswith('chrome.html')),None))
    errors=[];shell.on('pageerror',lambda e:errors.append(str(e)));shell.wait_for_selector('#main-address');shell.wait_for_timeout(300)
    def ev(expr,arg=None):return shell.evaluate(expr,arg)
    def page(path):return next((p for c in b.contexts for p in c.pages if p.url==origin+path),None)
    def overlay():return next(p for c in b.contexts for p in c.pages if p.url.endswith('overlay.html'))
    def toastview():return next((p for c in b.contexts for p in c.pages if p.url.endswith('download-toast.html')),None)
    def real_click(locator,button=1,repeat=1):
     r=locator.bounding_box();x,y=ev('[screenX,screenY]');click(x+r['x']+r['width']/2,y+r['y']+r['height']/2,button,repeat)
    shell.locator('#main-address').fill(origin+'/a');shell.locator('#main-address').press('Enter');wait(lambda:page('/a'));page('/a').wait_for_selector('h1')
    for prev,next_ in [('/a','b'),('/b','c'),('/c','d')]:
     page(prev).get_by_role('link',name='Open '+next_).click();wait(lambda:ev('current().url')==origin+'/'+next_ and page('/'+next_));page('/'+next_).wait_for_selector('h1')
    assert ev('active().pos')>=3
    real_click(shell.locator('#sidebar .sidebar-navigation [data-action=back]'),3)
    wait(lambda:ev("menuFor?.startsWith('navigation:')") and overlay().locator('.navigation-history-row').count()>=3)
    print('history back',overlay().locator('.navigation-history-row strong').all_text_contents(),flush=True)
    assert overlay().locator('.navigation-history-row strong').first.inner_text()=='Fixture /c'
    shell.wait_for_timeout(250)
    if client:subprocess.run(['import','-window','root',str(root/'Beta36-Back-History.png')],check=True)
    overlay().locator('.navigation-history-row').filter(has_text='Fixture /a').click();wait(lambda:ev('current().url')==origin+'/a' and page('/a'))
    page('/a').wait_for_selector('h1')
    real_click(shell.locator('#sidebar .sidebar-navigation [data-action=forward]'),3)
    wait(lambda:overlay().locator('.navigation-history-row strong').first.inner_text()=='Fixture /b')
    overlay().locator('.navigation-history-row').filter(has_text='Fixture /c').click();wait(lambda:ev('current().url')==origin+'/c' and page('/c'))
    print('PASS actual history stack jump back and forward',client,flush=True)
    shell.locator('#sidebar [data-action=collapse]').click();shell.wait_for_timeout(350)
    nav=shell.locator('#webtoolbar .toolbar-navigation');assert nav.is_visible()
    assert nav.bounding_box()['x']<shell.locator('#webtoolbar .address').bounding_box()['x']
    real_click(nav.locator('[data-action=back]'),3)
    wait(lambda:ev("menuFor?.startsWith('navigation:')") and overlay().locator('.navigation-history-row strong').first.inner_text()=='Fixture /b')
    overlay().locator('.navigation-history-row').filter(has_text='Fixture /b').click();wait(lambda:ev('current().url')==origin+'/b')
    ev('state.toolbarAutoHide=true;save();render(false);focusAddress()')
    wait(lambda:overlay().locator('.toolbar-navigation').count() and ev('autoToolbarOpen'))
    overlay().locator('.toolbar-navigation [data-action=forward]').click(button='right')
    wait(lambda:ev("menuFor?.startsWith('navigation:')") and overlay().locator('.navigation-history-row strong').first.inner_text()=='Fixture /c')
    overlay().locator('.navigation-history-row').filter(has_text='Fixture /c').click();wait(lambda:ev('current().url')==origin+'/c')
    ev('state.toolbarAutoHide=false;state.collapsed=false;closeMenus();save();render(false)');shell.wait_for_timeout(300)
    # Right-click twice in the same sidebar location. No hide/show/replaced menu.
    r=shell.locator('#sidebar').bounding_box();x,y=ev('[screenX,screenY]');click(x+r['x']+14,y+r['y']+r['height']*.62,3)
    wait(lambda:ev("menuFor==='sidebar-context'") and overlay().locator('.sidebar-context-marker').count())
    overlay().evaluate("window.menuNode=document.querySelector('.menu-panel')")
    click(x+r['x']+14,y+r['y']+r['height']*.62,3,2);shell.wait_for_timeout(350)
    assert ev("menuFor==='sidebar-context'") and overlay().evaluate("menuNode===document.querySelector('.menu-panel')")
    ev('closeMenus()');shell.wait_for_timeout(200)
    # Tab options: accidental rapid duplicate click may not close a new menu.
    btn=shell.locator('#sidebar .tab-row.active [data-tab-menu]')
    row=btn.locator('..');row.hover();shell.wait_for_timeout(100)
    real_click(btn,1,2);wait(lambda:ev("menuFor===active().id"));shell.wait_for_timeout(250)
    assert ev("menuFor===active().id");ev('closeMenus()')
    print('PASS repeated sidebar right click & quick double options click stable',flush=True)
    # Same-document history must never leave the guest concealed by a skeleton.
    page('/c').evaluate("history.pushState({},'', '#same-document')")
    wait(lambda:ev('current().url')==origin+'/c#same-document')
    ev('back(-1)');wait(lambda:ev('current().url')==origin+'/c' and page('/c'))
    page('/c').wait_for_selector('h1');shell.wait_for_timeout(300)
    print('PASS same-document back stack',flush=True)
    ev('nativeJelajah.downloadAsk(false)');page('/c').get_by_role('link',name='Get file').click()
    wait(lambda:toastview() and toastview().locator('#file-name').inner_text()=='speed-fixture.bin');start=time.monotonic();shell.wait_for_timeout(350)
    assert toastview().locator('.download-start-toast').is_visible()
    if client:subprocess.run(['import','-window','root',str(root/'Beta36-Downloading-Toast.png')],check=True)
    wait(lambda:ev("downloadState.rows.some(r=>r.state==='progressing'&&r.speedMbps>0)"))
    # Switching to Downloads does not cancel or fake the measurement.
    ev('openDownloads()');wait(lambda:shell.locator('.download-meta').count()>0 and 'Mbps' in shell.locator('.download-meta').first.inner_text())
    print('speed UI',shell.locator('.download-meta').first.inner_text(),flush=True)
    if client:shell.wait_for_timeout(300);subprocess.run(['import','-window','root',str(root/'Beta36-Download-Speed.png')],check=True)
    wait(lambda:toastview() is None,6)
    assert 2.8<=time.monotonic()-start<=5.5
    wait(lambda:ev("downloadState.rows.some(r=>r.state==='completed')"),12)
    assert not ev("downloadState.rows.some(r=>r.state==='completed'&&r.speedMbps!=null)")
    print('PASS real download start toast expires; measured Mbps; complete state clean',flush=True)
    ev("openInternal('settings')")
    wait(lambda:shell.locator('[data-default-page-zoom]').count())
    for theme in ('light','dark'):
     ev("(theme)=>{state.theme=theme;document.documentElement.dataset.theme=theme;render(true)}",theme)
     shell.wait_for_timeout(300)
     for sel in ('[data-default-page-zoom]','[data-default-engine]'):
      box=shell.locator(sel)
      style=box.evaluate("(e)=>({appearance:getComputedStyle(e).appearance,pad:getComputedStyle(e).paddingRight,pos:getComputedStyle(e).backgroundPosition})")
      assert style['appearance']=='none' and style['pad']=='40px' and '14px' in style['pos'],style
     if client and theme=='dark':
      shell.locator('[data-default-page-zoom]').scroll_into_view_if_needed()
      shell.wait_for_timeout(250);subprocess.run(['import','-window','root',str(root/'Beta36-Dropdown.png')],check=True)
    print('PASS optically inset selects in light and dark',flush=True)
    assert not errors,errors
  finally:
   if p.poll() is None:p.terminate()
   try:p.wait(timeout=8)
   except:p.kill();p.wait()
test(True);test(False);srv.shutdown()
