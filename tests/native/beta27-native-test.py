import os,time,subprocess,threading,ssl,http.server,urllib.request,tempfile,json,ctypes,signal
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
base=Path(tempfile.mkdtemp(prefix='jelajah-beta25-dummy-'));db=base/'.pki/nssdb';db.mkdir(parents=True)
# Generate and trust a CA solely inside the temporary test NSS database.
subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(base/'ca.key'),'-out',str(base/'ca.pem'),'-days','1','-subj','/CN=Jelajah Dummy Test CA','-addext','basicConstraints=critical,CA:TRUE'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
subprocess.run(['openssl','req','-newkey','rsa:2048','-nodes','-keyout',str(base/'leaf.key'),'-out',str(base/'leaf.csr'),'-subj','/CN=localhost'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
(base/'ext').write_text('subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n')
subprocess.run(['openssl','x509','-req','-in',str(base/'leaf.csr'),'-CA',str(base/'ca.pem'),'-CAkey',str(base/'ca.key'),'-CAcreateserial','-out',str(base/'leaf.pem'),'-days','1','-extfile',str(base/'ext')],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
subprocess.run(['certutil','-N','--empty-password','-d','sql:'+str(db)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
subprocess.run(['certutil','-A','-d','sql:'+str(db),'-n','Jelajah dummy CA','-t','C,,','-i',str(base/'ca.pem')],check=True)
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
def click(x,y,b=1):move(x,y);xt.XTestFakeButtonEvent(dpy,b,1,0);xt.XTestFakeButtonEvent(dpy,b,0,0);x11.XFlush(dpy)
def key(name,down=True,up=True):
 k=x11.XKeysymToKeycode(dpy,x11.XStringToKeysym(name.encode()));assert k,name
 if down:xt.XTestFakeKeyEvent(dpy,k,1,0)
 if up:xt.XTestFakeKeyEvent(dpy,k,0,0)
 x11.XFlush(dpy)
def shortcut(k):key('Control_L',up=False);key(k);key('Control_L',down=False)
def typekeys(v):
 for ch in v:key(ch);time.sleep(.055)

class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  body=('<!doctype html><title>'+self.path+'</title><style>body{font:24px system-ui;padding:42px;background:#23445a;color:white}a{color:white}</style><h1>Local test '+self.path+'</h1><a href="/adjacent">Adjacent link</a>'+('<input id="dirty">' if self.path=='/dirty' else '')).encode()
  self.send_response(200);self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(base/'leaf.pem',base/'leaf.key');srv.socket=ctx.wrap_socket(srv.socket,server_side=True);threading.Thread(target=srv.serve_forever,daemon=True).start()
origin=f'https://localhost:{srv.server_address[1]}'
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
def start(url=None):
 args=[str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--password-store=basic','--jelajah-isolated-test','--remote-debugging-port=9386']
 if url:args.append(url)
 p=subprocess.Popen(args,env=env,stdout=open(root/'beta27-electron.log','a'),stderr=subprocess.STDOUT)
 for _ in range(150):
  if p.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9386/json/version',timeout=.3).close();return p
  except:time.sleep(.2)
 raise RuntimeError('No debugger')
proc=start(origin+'/first')
try:
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9386')
  def wait(fn,sec=12):
   for _ in range(int(sec*10)):
    val=fn()
    if val:return val
    next((p for c in browser.contexts for p in c.pages if not p.is_closed()),None).wait_for_timeout(100) if any(c.pages for c in browser.contexts) else time.sleep(.1)
   raise AssertionError('condition timed out')
  def get_shell():return next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
  shell=wait(get_shell);errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  def site(url):return next((p for c in browser.contexts for p in c.pages if p.url==url),None)
  def ev(code,arg=None):return shell.evaluate(code,arg)
  def new(path): 
   ev('(url)=>addTab(normalize(url))',origin+path);wait(lambda:site(origin+path));shell.wait_for_timeout(350);return ev('active().id')
  def select(id):ev('(id)=>selectTab(id)',id);shell.wait_for_timeout(400)
  def shot(name):subprocess.run(['import','-window','root',str(root/('Jelajah-Beta27-'+name+'.png'))],check=True,env=os.environ)
  first=wait(lambda:ev('current().url')==origin+'/first' and site(origin+'/first'));first_id=ev('active().id')
  print('PASS desktop argv launch: real HTTPS view',flush=True)
  # Exact-origin site controls using native UI and permission update.
  ev('state.toolbarAutoHide=false;save();render(false)');shell.wait_for_timeout(300)
  btn=shell.locator('.site-trigger').first
  btn.click()
  def get_menu():return next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html') and p.locator('.site-controls-panel').count()),None)
  menu=wait(get_menu)
  assert menu.locator('.site-origin strong').inner_text()==origin
  assert menu.locator('.site-select-trigger').count()==5
  assert menu.locator('.site-select-items:visible').count()==0
  trigger=menu.locator('[data-site-toggle=notifications]')
  trigger.click();assert trigger.get_attribute('aria-expanded')=='true'
  assert menu.locator('.site-select-items:visible').count()==1
  menu.wait_for_timeout(300);shot('Permission-Dropdown')
  trigger.press('Escape');assert trigger.get_attribute('aria-expanded')=='false'
  trigger.press('ArrowDown');assert menu.locator('[data-site-key=notifications][data-site-value=ask]').evaluate('(e)=>document.activeElement===e')
  menu.keyboard.press('End');menu.keyboard.press('Enter')

  wait(lambda:ev('nativeJelajah.siteInfo(active().id)')['permissions']['notifications']=='block')
  assert first.evaluate('Notification.permission')=='denied'
  wait(lambda:menu.locator('[data-site-toggle=notifications]').inner_text()=='Block')
  assert menu.locator('.site-select-items:visible').count()==0
  # Last row must open inside the menu and support pointer selection as well.
  lower=menu.locator('[data-site-toggle=clipboard-read]');lower.click()
  opts=menu.locator('#site-choice-clipboard-read');assert opts.is_visible()
  a=opts.bounding_box();b=menu.locator('.menu-panel').bounding_box()
  assert a['y']>=b['y'] and a['y']+a['height']<=b['y']+b['height']+2
  opts.locator('[data-site-value=block]').click()
  wait(lambda:ev('nativeJelajah.siteInfo(active().id)')['permissions']['clipboard-read']=='block')
  wait(lambda:lower.inner_text()=='Block')
  lower.click();opts.locator('[data-site-value=ask]').click()
  wait(lambda:ev('nativeJelajah.siteInfo(active().id)')['permissions']['clipboard-read']=='ask')
  assert ev('JelajahLucide.version')=='1.96.0'
  assert ev("Array.from(document.querySelectorAll('svg')).every(x=>x.hasAttribute('data-lucide'))")
  print('PASS Lucide SVG coverage and accessible permission dropdown keyboard selection',flush=True)

  shell.wait_for_timeout(400);shot('Site-Controls')
  ev('closeMenus()');shell.wait_for_timeout(200)
  print('PASS native site panel + actual permission denial',flush=True)
  # Back/Forward belong to the sidebar, and never disappear when toolbar auto-hides.
  assert shell.locator('#webtoolbar [data-action=back]').count()==0
  backBtn=shell.locator('#sidebar .sidebar-navigation [data-action=back]')
  fwBtn=shell.locator('#sidebar .sidebar-navigation [data-action=forward]')
  collapse=shell.locator('#sidebar [data-action=collapse]')
  assert abs(backBtn.bounding_box()['y']-collapse.bounding_box()['y'])<1
  first.get_by_role('link',name='Adjacent link').click();wait(lambda:ev('current().url')==origin+'/adjacent')
  assert not backBtn.is_disabled()
  backBtn.click();wait(lambda:ev('current().url')==origin+'/first')
  assert not fwBtn.is_disabled()
  fwBtn.click();wait(lambda:ev('current().url')==origin+'/adjacent')
  shot('Sidebar-navigation')
  collapse.click();assert ev('state.collapsed') and shell.locator('#sidebar .sidebar-navigation').count()==0
  ox,oy=ev('[window.screenX,window.screenY]'); c=shell.locator('#sidebar .tab-row.active').bounding_box();move(ox+600,oy+400);shell.wait_for_timeout(450);move(ox+c['x']+c['width']/2,oy+c['y']+c['height']/2);shell.wait_for_timeout(500);print('hover diagnostic',ev('[hoverOpen,hoverReentryBlocked,overlayKind,toolbarEditing,findOpen,commandOpen,!!hoverTimer]'),flush=True)
  wait(lambda:ev('hoverOpen'))
  h=wait(lambda:next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html') and p.locator('.sidebar-navigation').count()),None))
  h.locator('.sidebar-navigation [data-action=back]').click();wait(lambda:ev('current().url')==origin+'/first')
  wait(lambda:site(origin+'/first'))
  r=shell.locator('#page').bounding_box();click(ox+r['x']+r['width']*.6,oy+r['y']+r['height']*.6)
  key('Alt_L',up=False);key('Right');key('Alt_L',down=False);wait(lambda:ev('current().url')==origin+'/adjacent')
  r=shell.locator('#page').bounding_box();click(ox+r['x']+r['width']*.6,oy+r['y']+r['height']*.6)
  key('Alt_L',up=False);key('Left');key('Alt_L',down=False);wait(lambda:ev('current().url')==origin+'/first')
  ev('closeHover();state.collapsed=false;save();render(false)')
  print('PASS native sidebar back/forward, folded hover controls, Alt+Left/Right',flush=True)
  second_id=new('/second')
  third_id=new('/third')
  select(first_id)
  # Ctrl+Tab initiated on native web page, not chrome.
  box=shell.locator('#page').bounding_box();ox,oy=ev('[window.screenX,window.screenY]');click(ox+box['x']+box['width']*.6,oy+box['y']+box['height']*.6)
  shortcut('Tab');wait(lambda:ev('active().id')==third_id);shell.wait_for_timeout(400);print('MRU first',ev('[active().id,state.mru[state.space],mruCycle]'),first_id,third_id,flush=True)
  shortcut('Tab');shell.wait_for_timeout(450);print('MRU second',ev('[active().id,state.mru[state.space],mruCycle]'),flush=True);wait(lambda:ev('active().id')==first_id)
  print('PASS native Ctrl+Tab MRU',flush=True)
  ev('([id,url])=>openLinkInSplit(id,url)',[first_id,origin+'/adjacent']);wait(lambda:site(origin+'/adjacent'))
  assert len(ev('Tiles.ids(liveSplit())'))==2
  shot('Split-Link')
  ev('endSplit()')
  ev('(id)=>moveTabTo(id,"Work")',second_id)
  assert ev('(id)=>state.tabs.find(t=>t.id===id).space',second_id)=='Work'
  ev('(url)=>nativeJelajah.copy(url)',origin+'/pasted');shell.wait_for_timeout(250);assert ev('nativeJelajah.readClipboard()')==origin+'/pasted';ev('pasteGo()');shell.wait_for_timeout(500);print('paste url',ev('current().url'),flush=True);wait(lambda:site(origin+'/pasted'))
  print('PASS workspace move, split link, Paste & Go',flush=True)
  plain=new('/plain')
  pinned=new('/pinned');ev('(id)=>togglePin(id)',pinned)
  dirty=new('/dirty');site(origin+'/dirty').locator('#dirty').fill('unsaved local fixture')
  active=new('/active');shell.wait_for_timeout(500)
  assert ev('nativeJelajah.memoryInfo()')['enabled'] is False
  ev('nativeJelajah.memoryEnable(true)');ev('nativeJelajah.memorySweep()')
  wait(lambda:ev('(id)=>state.tabs.find(t=>t.id===id).sleeping===true',plain))
  assert site(origin+'/plain') is None
  assert site(origin+'/pinned') is not None
  assert site(origin+'/dirty').locator('#dirty').input_value()=='unsaved local fixture'
  assert site(origin+'/active') is not None
  select(plain);wait(lambda:site(origin+'/plain'));wait(lambda:not ev('(id)=>state.tabs.find(t=>t.id===id).sleeping',plain))
  ev('openInternal("settings")');shell.wait_for_timeout(300);shot('Settings');shell.locator('.memory-card').scroll_into_view_if_needed();shell.wait_for_timeout(300);shot('Memory-Workspace');shell.locator('[data-action=filter-update]').click();wait(lambda:ev('!!blockerState.filterUpdatedAt'),35);assert next(base.rglob('filter-cache.json')).stat().st_size>1000000;print('PASS live official filter refresh via Settings',flush=True)
  print('PASS actual inactive renderer discard/reload, pinned/dirty/active exclusions',flush=True)
  ev('state.theme="dark";save()');shell.wait_for_timeout(1500)
  backup=next(base.rglob('session-backup.json'));saved=json.loads(backup.read_text())
  assert saved['theme']=='dark' and any(t['id']==plain for t in saved['tabs'])
  ev('localStorage.removeItem("jelajah.native.v1")');assert not errors,errors
  # Abruptly stop the disposable process; persistent marker remains unclean.
  proc.kill();proc.wait(timeout=8)
 # Restart using the same disposable profile, verify fallback session.
 proc=start()
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9386');shell=wait(get_shell)
  wait(lambda:ev('typeof state!=="undefined" && state.tabs.some(t=>t.id==='+json.dumps(plain)+')'))
  assert ev('uncleanSession') and ev('state.theme')=='dark'
  print('PASS crash marker and independent session backup restore',flush=True)
finally:
 if proc.poll() is None:
  proc.terminate()
  try:proc.wait(timeout=8)
  except:proc.kill();proc.wait()
 srv.shutdown()
