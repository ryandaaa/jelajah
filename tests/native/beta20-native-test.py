import os,time,subprocess,threading,http.server,urllib.request,tempfile,ctypes,json,io,wave,hashlib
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
def click(x,y,b=1):move(x,y);xt.XTestFakeButtonEvent(dpy,b,1,0);xt.XTestFakeButtonEvent(dpy,b,0,0);x11.XFlush(dpy)
def key(name,down=True,up=True):
 k=x11.XKeysymToKeycode(dpy,x11.XStringToKeysym(name.encode()));assert k,name
 if down:xt.XTestFakeKeyEvent(dpy,k,1,0)
 if up:xt.XTestFakeKeyEvent(dpy,k,0,0)
 x11.XFlush(dpy)
def shortcut(k):key('Control_L',up=False);key(k);key('Control_L',down=False)
def typekeys(v):
 for ch in v:key(ch);time.sleep(.055)
wav=io.BytesIO()
with wave.open(wav,'wb') as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(8000);f.writeframes(bytes(160000))
sound=wav.getvalue();payload=(b'jelajah local download fixture\n'*4096)
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path.startswith('/download'):
   self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Disposition','attachment; filename="'+(self.path.rsplit('/',1)[-1] if self.path.rsplit('/',1)[-1] in ['fixture.pdf','fixture.zip','fixture.png','fixture.deb'] else 'fixture.txt')+'"');self.send_header('Content-Length',len(payload));self.end_headers()
   try:
    for i in range(0,len(payload),4096):self.wfile.write(payload[i:i+4096]);self.wfile.flush();time.sleep(.10)
   except (BrokenPipeError,ConnectionResetError):pass
   return
  if self.path=='/silence.wav':body=sound;typ='audio/wav'
  else:
   typ='text/html';body=b"""<!doctype html><title>Browser test garden</title><style>body{background:#25435b;color:white;font:24px system-ui;padding:42px}a{color:white}button{font:inherit}</style><h1>orchid garden</h1><p>Find the orchid on this page.</p><p>Another orchid grows here.</p><p>Other text.</p><audio src='/silence.wav' loop></audio><button id='play' onclick="document.querySelector('audio').play()">Play local fixture</button><p><a id='download' href='/download' download>Download fixture</a></p>"""
  self.send_response(200);self.send_header('Content-Type',typ);self.send_header('Content-Length',len(body));self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_address[1]}/'
base=Path(tempfile.mkdtemp(prefix='jelajah-beta20-'));(base/'Downloads').mkdir()
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--password-store=basic','--jelajah-isolated-test','--remote-debugging-port=9385'],env=env,stdout=open(root/'beta20-electron.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9385/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9385')
  for _ in range(100):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.1)
  assert shell;errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  def shot(name):subprocess.run(['import','-window','root',str(root/('Jelajah-Beta26-'+name+'.png'))],check=True)
  def overlay(mode):
   for _ in range(75):
    p=next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html')),None)
    if p and p.evaluate("document.getElementById('overlay-root').dataset.mode")==mode:return p
    shell.wait_for_timeout(120)
   raise AssertionError(('overlay',mode,errors))
  def offset():return shell.evaluate('[window.screenX,window.screenY]')
  def rect(sel):return shell.locator(sel).bounding_box()
  def click_page(x=.65,y=.7):
   b=rect('#page');ox,oy=offset();click(ox+b['x']+b['width']*x,oy+b['y']+b['height']*y)
  def wait_until(fn,seconds=10):
   for _ in range(seconds*10):
    if fn():return
    shell.wait_for_timeout(100)
   raise AssertionError('condition timed out')
  shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter');shell.wait_for_timeout(750)
  page=next(p for c in browser.contexts for p in c.pages if p.url==url);tabid=shell.evaluate('active().id')
  # Real keyboard from the native page. Underlying geometry is unchanged.
  before=rect('#page');click_page();shortcut('f');f=overlay('find');shell.wait_for_timeout(350)
  assert f.evaluate("document.activeElement.id")=='find-query'
  typekeys('orchid');wait_until(lambda:shell.evaluate('findMatches')==3)
  print('find first',shell.evaluate('[findOrdinal,findMatches]'),flush=True)
  assert f.locator('#find-query').input_value()=='orchid' and before==rect('#page')
  ordinal=shell.evaluate('findOrdinal');key('Return');wait_until(lambda:shell.evaluate('findOrdinal')!=ordinal)
  nextordinal=shell.evaluate('findOrdinal');print('find next',nextordinal,flush=True)
  assert nextordinal==ordinal%3+1
  key('Shift_L',up=False);key('Return');key('Shift_L',down=False);wait_until(lambda:shell.evaluate('findOrdinal')==ordinal)
  shot('Find-In-Page')
  key('Escape');shell.wait_for_timeout(250);assert not shell.evaluate('findOpen')
  # The audio icon represents actual native WebContents mute state.
  page.locator('#play').click();wait_until(lambda:shell.locator('.tab-audio').count()>0)
  shell.locator('.tab-audio').click();wait_until(lambda:shell.evaluate("audioMeta.get("+json.dumps(tabid)+")?.muted") is True)
  assert shell.locator('.tab-audio').get_attribute('aria-label')=='Unmute tab'
  shot('Muted-Tab')
  shell.locator('.tab-audio').click();wait_until(lambda:shell.evaluate("audioMeta.get("+json.dumps(tabid)+")?.muted") is False)
  # Right-click context menu opens at the physical cursor, not bottom.
  ox,oy=offset();b=rect('.tabs-scroll');x=ox+b['x']+20;y=oy+b['y']+180
  click(x,y,3);m=overlay('menu');shell.wait_for_timeout(250);assert m.locator('[data-action=downloads]').count()==1
  shot('Context-At-Cursor')
  # Outside pointer on a real native website must dismiss, not leave an orphan overlay.
  click_page(.85,.65);wait_until(lambda:shell.evaluate("overlayKind===''&&menuFor===null"))
  # Tab row context menu must also dismiss when a blank shell sidebar area is clicked.
  tab=shell.locator(f'#sidebar [data-tab="{tabid}"]').bounding_box()
  click(ox+tab['x']+20,oy+tab['y']+tab['height']/2,3);overlay('menu')
  wait_until(lambda:shell.evaluate("overlayKind==='menu'"))
  click(ox+28,oy+630);wait_until(lambda:shell.evaluate("overlayKind===''&&menuFor===null"))
  # Reopen sidebar context and verify a normal click on the menu still runs the action.
  click(x,y,3);m=overlay('menu');shell.wait_for_timeout(250)
  # First item should be directly below the cursor: execute it by physical click.
  old=shell.evaluate('tabs().length');click(x+28,y+21);shell.wait_for_timeout(450);assert shell.evaluate('tabs().length')==old+1
  shell.locator(f'#sidebar [data-tab="{tabid}"]').click();shell.wait_for_timeout(350)
  # Open Downloads via real Ctrl+J, opt out of save dialog in isolated test profile.
  click_page();shortcut('j');shell.wait_for_timeout(600)
  assert shell.locator('.content-page h1').inner_text()=='Downloads'
  shell.get_by_role('switch',name='Ask where to save files').click();wait_until(lambda:shell.evaluate('downloadState.ask') is False)
  shell.locator(f'#sidebar [data-tab="{tabid}"]').click();shell.wait_for_timeout(350)
  page.locator('#download').click();wait_until(lambda:shell.evaluate("downloadState.rows.some(r=>r.state==='progressing')"))
  shell.evaluate('openDownloads()');shell.wait_for_timeout(250)
  assert shell.locator('[data-download-action=cancel]').count()==1
  wait_until(lambda:shell.evaluate("downloadState.rows.some(r=>r.state==='progressing'&&r.received>0)"),5)
  shot('Download-Progress')
  shell.locator('[data-download-action=cancel]').click();wait_until(lambda:shell.evaluate("downloadState.rows.some(r=>r.state==='cancelled')"))
  shell.locator(f'#sidebar [data-tab="{tabid}"]').click();shell.wait_for_timeout(350)
  page.locator('#download').click();wait_until(lambda:shell.evaluate("downloadState.rows.some(r=>r.state==='completed')"),15)
  shell.evaluate('openDownloads()');shell.wait_for_timeout(250)
  completed=shell.evaluate("downloadState.rows.find(r=>r.state==='completed')")
  assert completed['received']==len(payload) and completed['exists'],completed
  assert Path(completed['path']).is_relative_to(base),completed['path']
  assert hashlib.sha256(Path(completed['path']).read_bytes()).digest()==hashlib.sha256(payload).digest()
  assert shell.locator('[data-download-action=open]').count()==1 and shell.locator('[data-download-action=folder]').count()==1
  shot('Downloads')
  # Real localhost downloads with disposable test bytes; icon classification uses extension.
  for name,kind in [('fixture.pdf','filePdf'),('fixture.zip','fileArchive'),('fixture.png','image'),('fixture.deb','filePackage')]:
   shell.locator(f'#sidebar [data-tab="{tabid}"]').click();shell.wait_for_timeout(250)
   page.evaluate('(name)=>{const a=document.createElement("a");a.href="/download/"+name;a.download=name;document.body.append(a);a.click();a.remove()}',name)
   wait_until(lambda:shell.evaluate('(name)=>downloadState.rows.some(r=>r.name===name&&r.state==="completed")',name),15)
   shell.evaluate('openDownloads()');shell.wait_for_timeout(200)
   row=shell.locator('.download-row').filter(has_text=name);assert row.locator('[data-file-icon]').get_attribute('data-file-icon')==kind
  shot('File-Type-Icons')

  history=next(base.rglob('downloads.json'));d=json.loads(history.read_text());assert any(r['state']=='completed' for r in d['rows']) and any(r['state']=='cancelled' for r in d['rows'])
  shell.locator(f'#sidebar [data-tab="{tabid}"]').click();shell.wait_for_timeout(350)
  shell.evaluate("setUiScale(1.25);state.collapsed=true;save();render(false)")
  shell.wait_for_timeout(450);ox,oy=offset();b=rect('.sidebar .tab-row.active');move(ox+b['x']+b['width']/2,oy+b['y']+b['height']/2)
  h=overlay('sidebar');shell.wait_for_timeout(450)
  click(ox+120,oy+330,3);wait_until(lambda:h.locator('.hover-menu[data-context-y]').count()==1)
  m=h.locator('.hover-menu').bounding_box();assert 100<m['y']<380,m
  shot('Hover-Context')
  # A click outside the nested menu, but still within the expanded hover sidebar,
  # closes the child menu while keeping the sidebar open.
  point=h.evaluate("""()=>{const menu=document.querySelector('.hover-menu').getBoundingClientRect();for(let y=230;y<innerHeight-160;y+=15){const x=100,hit=document.elementFromPoint(x,y);if(hit&&!hit.closest('button,input,.hover-menu,.media-mini,.workspace-switch')&&(y<menu.top-5||y>menu.bottom+5))return [x,y]}return null}""")
  assert point, 'no blank hover sidebar point'
  click(ox+point[0],oy+point[1]);wait_until(lambda:shell.evaluate("hoverOpen&&hoverMenu===''&&menuFor===null"))
  click(ox+120,oy+330,3);wait_until(lambda:h.locator('.hover-menu[data-context-y]').count()==1)
  click_page(.8,.7);wait_until(lambda:not shell.evaluate('hoverOpen'))
  print('PASS context menu outside-click dismiss on web page, shell sidebar, and expanded hover sidebar',flush=True)
  assert not errors,errors
  print('PASS real native Ctrl+F match count/next/previous/Esc, actual tab mute, cursor-anchored context action, Ctrl+J download progress/cancel/complete/file checksum/history',flush=True)
finally:
 proc.terminate()
 try:proc.wait(timeout=8)
 except:proc.kill();proc.wait()
 srv.shutdown()
