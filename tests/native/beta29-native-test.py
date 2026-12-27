import math,ctypes,os,sys,time,subprocess,threading,http.server,socketserver,json,urllib.request,tempfile,base64
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6')
x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
dpy=x11.XOpenDisplay(None);assert dpy
xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
x11.XFlush.argtypes=[ctypes.c_void_p]
def move(x,y):xt.XTestFakeMotionEvent(dpy,-1,math.floor(x+.5),math.floor(y+.5),0);x11.XFlush(dpy)
def button(down):xt.XTestFakeButtonEvent(dpy,1,down,0);x11.XFlush(dpy)
def click(x,y):move(x,y);button(1);button(0)
hits=[]
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  hits.append(self.path)
  title='Left local website' if 'left' in self.path else 'Third local website' if 'third' in self.path else 'Right local website'
  color='#25435b' if 'left' in self.path else '#31684c' if 'third' in self.path else '#695547'
  body=f'<!doctype html><meta charset="utf-8"><title>{title}</title><style>html,body{{margin:0;height:100%;background:{color};color:white;font:24px system-ui}}main{{padding:40px}}button{{font:inherit;padding:10px}}h1{{font-size:32px}}</style><main><h1>{title}</h1><p>Real independent Chromium web view.</p><button onclick="fetch(\'/clicked-{title.split()[0]}\')">Interact</button></main>'.encode()
  if 'dirty' in self.path:body+=b'<input aria-label="Draft"><script>addEventListener("beforeunload",e=>{e.preventDefault();e.returnValue=""})</script>'
  if 'guard' in self.path:body+=b'<button id="stay" onclick="window.addEventListener(\'beforeunload\', e=>{e.preventDefault();e.returnValue=\'\'})">Stay here</button>'
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_address[1]}/'
base=Path(tempfile.mkdtemp(prefix='jelajah-beta9-split-'));env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9369'],env=env,stdout=open(root/'beta29-native-electron.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9369/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9369')
  for i in range(60):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.15)
  assert shell;errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  def navigate(path):
   shell.locator('#main-address').fill(url+path);shell.locator('#main-address').press('Enter')
   shell.wait_for_selector('#loading-track:not(.is-loading)',timeout=8000)
   shell.wait_for_timeout(600)
   assert shell.evaluate('current().url')==url+path,(path,shell.evaluate('current().url'))
  def screenshot(name):
   shell.wait_for_timeout(200)
   p=root/('Jelajah-Beta29-'+name+'.png');subprocess.run(['import','-window','root',str(p)],check=True)
   return p
  def offset():return shell.evaluate('[window.screenX,window.screenY]')
  def rect(sel):return shell.locator(sel).bounding_box()
  def global_point(b,x=.5,y=.5):ox,oy=offset();return ox+b['x']+b['width']*x,oy+b['y']+b['height']*y
  def slot(id):return rect('.tile-slot[data-pane-id="'+id+'"]')
  def pixel(path,b,x=.6,y=.7):
   im=Image.open(path).convert('RGB');xx,yy=global_point(b,x,y);return im.getpixel((round(xx),round(yy)))
  def check_colors(path,items):
   for id,color in items:
    b=slot(id);pix=pixel(path,b)
    assert all(abs(a-c)<=4 for a,c in zip(pix,color)),(id,pix,color,b,offset())
  def drag(id,target,x=.92,y=.5,preview=None):
   b=rect(f'.sidebar [data-tab="{id}"]');start=global_point(b,.3,.5);end=global_point(target,x,y)
   move(*start);button(1);time.sleep(.12)
   for k in range(1,16):move(start[0]+(end[0]-start[0])*k/15,start[1]+(end[1]-start[1])*k/15);time.sleep(.03)
   shell.wait_for_timeout(300)
   pending=shell.evaluate("tileDrag?.target")
   print('drop helper',pending,flush=True)
   assert pending,pending
   if preview:
    path=screenshot(preview)
    print('helper image',path,flush=True)
    # Compare the actual composited preview center to the original page's
    # known solid test color; native helper must visibly alter it.
    rb=pending['rect'];px=pixel(path,rb,.8,.8)
    assert px not in [(37,67,91),(105,85,71),(49,104,76)],px
   button(0);shell.wait_for_timeout(650)
  def wait(fn,seconds=8):
   for _ in range(seconds*10):
    if fn():return
    shell.wait_for_timeout(100)
   raise AssertionError('condition timed out: '+str(shell.evaluate('[hoverOpen,overlayKind,hoverTileDrag,tileDrag]')))
  navigate('left');left=shell.evaluate('active().id')
  shell.locator('.sidebar [data-action=new]').click();navigate('right');right=shell.evaluate('active().id')
  shell.locator('.sidebar [data-action=new]').click();navigate('third');third=shell.evaluate('active().id')
  shell.locator(f'.sidebar [data-tab="{left}"]').click();shell.wait_for_timeout(300)
  shell.evaluate('setUiScale(1.1);state.collapsed=true;save();render(false)');shell.wait_for_timeout(350)
  def open_hover(id):
   # Cross the real native window from the page into the collapsed rail.
   b=rect('#page');move(*global_point(b,.7,.7));shell.wait_for_timeout(300)
   move(*global_point(rect(f'.sidebar [data-tab="{id}"]'),.5,.5))
   wait(lambda:shell.evaluate('hoverOpen'))
   h=next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html')),None)
   wait(lambda:h.evaluate("document.getElementById('overlay-root').dataset.mode")=='sidebar')
   shell.wait_for_timeout(250)
   return h
  def hover_drag(id,target,x=.92,y=.5,preview='Hover-drag-helper'):
   h=open_hover(id)
   b=h.locator(f'.sidebar [data-tab="{id}"]').bounding_box();assert b
   ox,oy=offset();start=(ox+b['x']+b['width']*.35,oy+b['y']+b['height']/2)
   end=global_point(target,x,y)
   move(*start);button(1);shell.wait_for_timeout(120)
   for k in range(1,30):
    move(start[0]+(end[0]-start[0])*k/29,start[1]+(end[1]-start[1])*k/29);shell.wait_for_timeout(28)
   wait(lambda:shell.evaluate('hoverTileDrag?.target!=null'))
   print('hover target',shell.evaluate('hoverTileDrag.target'),flush=True)
   helper=next((p for c in browser.contexts for p in c.pages if p.url.endswith('split-preview.html')),None)
   assert helper
   wait(lambda:helper.locator('#edge').inner_text()=='Split '+shell.evaluate('hoverTileDrag.target.edge'))
   shell.wait_for_timeout(350)
   path=screenshot(preview)
   rb=shell.evaluate('hoverTileDrag.target.rect');px=pixel(path,rb,.8,.8)
   assert px not in [(37,67,91),(105,85,71),(49,104,76)],px
   button(0);shell.wait_for_timeout(550)
   assert shell.evaluate('hoverTileDrag===null && !hoverOpen')
  hover_drag(right,rect('#page'),.92,.5,'Hover-Dwindle')
  hover_drag(third,slot(right),.5,.07,'Nested-Dwindle')
  tree=shell.evaluate('JSON.stringify(storedSplit())')
  shell.evaluate('closeHover();state.collapsed=false;save();render(false)');shell.wait_for_timeout(300)
  x11.XStringToKeysym.argtypes=[ctypes.c_char_p];x11.XStringToKeysym.restype=ctypes.c_ulong
  x11.XKeysymToKeycode.argtypes=[ctypes.c_void_p,ctypes.c_ulong];x11.XKeysymToKeycode.restype=ctypes.c_uint
  xt.XTestFakeKeyEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
  def kcode(name):return x11.XKeysymToKeycode(dpy,x11.XStringToKeysym(name.encode()))
  def key(name):
   k=kcode(name);xt.XTestFakeKeyEvent(dpy,k,1,0);xt.XTestFakeKeyEvent(dpy,k,0,0);x11.XFlush(dpy)
  def chord():
   a,b,c=map(kcode,['Control_L','Shift_L','m'])
   for k in (a,b,c):xt.XTestFakeKeyEvent(dpy,k,1,0)
   for k in (c,b,a):xt.XTestFakeKeyEvent(dpy,k,0,0)
   x11.XFlush(dpy)
  # Native website shortcut toggles focus mode without changing the saved tree.
  page=next(p for c in browser.contexts for p in c.pages if p.url==url+'third')
  click(*global_point(slot(third),.8,.8));shell.wait_for_timeout(200);chord()
  wait(lambda:shell.evaluate('focusedTile?.id')==third)
  assert shell.evaluate('JSON.stringify(storedSplit())')==tree and shell.locator('.tile-slot').count()==0
  screenshot('Focus-Tile')
  chord();wait(lambda:shell.locator('.tile-slot').count()==3)
  assert shell.evaluate('JSON.stringify(storedSplit())')==tree
  print('PASS native focus tile and restore exact nested tree',flush=True)
  def reorder(from_id,to_id,hover=False):
   h=open_hover(from_id) if hover else shell
   a=h.locator(f'.sidebar [data-tab="{from_id}"]').bounding_box()
   b=h.locator(f'.sidebar [data-tab="{to_id}"]').bounding_box()
   start=global_point(a,.45,.5);end=global_point(b,.45,.88)
   move(*start);button(1);shell.wait_for_timeout(100)
   for k in range(1,17):move(start[0]+(end[0]-start[0])*k/16,start[1]+(end[1]-start[1])*k/16);shell.wait_for_timeout(25)
   shell.wait_for_timeout(150)
   pending=shell.evaluate(('hoverTileDrag' if hover else 'tileDrag')+'?.reorder')
   print('reorder target',pending,flush=True)
   assert pending and pending['id']==to_id,pending
   screenshot('Reorder-Hover' if hover else 'Reorder-Expanded')
   button(0);shell.wait_for_timeout(550)
   order=shell.evaluate('tabs().map(t=>t.id)')
   assert order.index(from_id)==order.index(to_id)+1,order
  reorder(left,third)
  shell.evaluate('setUiScale(1.25);state.collapsed=true;save();render(false)');shell.wait_for_timeout(350)
  reorder(right,left,True)
  assert shell.evaluate('JSON.stringify(storedSplit())')==tree
  print('PASS actual expanded and hover drag reorder; retained split tree',flush=True)
  shell.evaluate('closeHover();state.collapsed=false;setUiScale(1);save();render(false)')
  shell.wait_for_timeout(300);reorder(third,right)
  shell.evaluate('setUiScale(1.5)');shell.wait_for_timeout(300);reorder(right,third)
  shell.evaluate('setUiScale(1.25)');shell.wait_for_timeout(300)
  print('PASS drag reorder at 100% and 150%',flush=True)
  def overlay():return next(p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html'))
  def context(id):
   shell.locator(f'.sidebar [data-tab="{id}"]').click(button='right');wait(lambda:shell.evaluate('overlayKind')=='menu')
   o=overlay();o.wait_for_selector('.menu-panel');return o
  o=context(left);o.locator('[data-action=rename-tab]').click();o.wait_for_selector('#rename-tab-input')
  o.locator('#rename-tab-input').fill('Research');o.locator('#rename-tab-input').press('Enter')
  wait(lambda:shell.evaluate(f"state.tabs.find(t=>t.id==={json.dumps(left)})?.customTitle")=='Research')
  assert shell.locator(f'[data-tab="{left}"] strong').first.inner_text()=='Research'
  assert shell.evaluate(f"current(state.tabs.find(t=>t.id==={json.dumps(left)})).title")=='Left local website'
  screenshot('Renamed-Tab')
  o=context(left);o.locator('[data-action=rename-tab]').click();o.wait_for_selector('#rename-tab-input');o.locator('[data-action=reset-tab-title]').click()
  wait(lambda:shell.evaluate(f"!state.tabs.find(t=>t.id==={json.dumps(left)})?.customTitle"))
  print('PASS native rename/reset preserves website title',flush=True)
  shell.locator(f'.sidebar [data-tab="{left}"]').click(modifiers=['Control'])
  shell.locator(f'.sidebar [data-tab="{right}"]').click(modifiers=['Control'])
  assert shell.evaluate('selectedTabs.size')==2
  screenshot('Multi-Selection')
  o=context(left);assert o.locator('[data-selection-space="Work"]').count()==1
  o.locator('[data-selection-space="Work"]').click()
  wait(lambda:shell.evaluate(f"state.tabs.find(t=>t.id==={json.dumps(left)}).space==='Work' && state.tabs.find(t=>t.id==={json.dumps(right)}).space==='Work'"))
  assert shell.evaluate('selectedTabs.size')==0
  print('PASS multi-select and group move',flush=True)
  # Native dialog uses keyboard only, no test bypass.
  shell.evaluate("addTab(normalize("+json.dumps(url+'third')+"))")
  shell.wait_for_timeout(850);duplicate=shell.evaluate('active().id')
  shell.evaluate("addTab(normalize("+json.dumps(url+'right')+"))");shell.wait_for_timeout(850);other=shell.evaluate('active().id')
  shell.evaluate("togglePin("+json.dumps(other)+")");shell.wait_for_timeout(200)
  shell.evaluate("selectTab("+json.dumps(third)+")");shell.wait_for_timeout(300)
  o=context(third);o.locator('[data-action=bulk-duplicates]').click();shell.wait_for_timeout(500)
  screenshot('Duplicate-Confirmation')
  # Electron's Linux question box has Cancel focused by default. Use Tab
  # to reach the other button and activate it.
  key('Tab');key('Return')
  try:wait(lambda:shell.evaluate(f"!state.tabs.some(t=>t.id==={json.dumps(duplicate)})"),4)
  except: 
   screenshot('Dialog-After-Key');raise
  assert shell.evaluate(f"state.tabs.some(t=>t.id==={json.dumps(other)}&&t.pinned) && state.tabs.some(t=>t.id==={json.dumps(third)})")
  print('PASS duplicate confirmation, close and preserve pinned tab',flush=True)
  # Close-below must keep detected form edits and actual beforeunload guards.
  def add(path):
   shell.evaluate("addTab(normalize("+json.dumps(url+path)+"))");shell.wait_for_timeout(750);return shell.evaluate('active().id')
  clean=add('clean');dirty=add('dirty')
  w=next(p for c in browser.contexts for p in c.pages if p.url==url+'dirty')
  w.locator('input').fill('unsubmitted note');shell.wait_for_timeout(300);print('dirty fixture',w.locator('input').input_value(),w.evaluate('navigator.userActivation.hasBeenActive'),flush=True)
  guarded=add('guard')
  w=next(p for c in browser.contexts for p in c.pages if p.url==url+'guard')
  w.on('dialog',lambda d:print('guarded page beforeunload event',d.type,flush=True));w.locator('#stay').click();shell.wait_for_timeout(300);print('guard fixture activation',w.evaluate('navigator.userActivation.hasBeenActive'),flush=True)
  shell.evaluate("selectTab("+json.dumps(third)+")");shell.wait_for_timeout(250)
  o=context(third);o.locator('[data-action=bulk-below]').click();shell.wait_for_timeout(400);key('Tab');key('Return')
  wait(lambda:shell.evaluate(f"!state.tabs.some(t=>t.id==={json.dumps(clean)})"),8)
  print('protected tabs remaining',shell.evaluate('tabs().map(t=>[t.id,current(t).url,t.pinned])'),'expected',dirty,guarded,other,flush=True)
  assert shell.evaluate(f"state.tabs.some(t=>t.id==={json.dumps(dirty)})&&state.tabs.some(t=>t.id==={json.dumps(guarded)})&&state.tabs.some(t=>t.id==={json.dumps(other)}&&t.pinned)")
  print('PASS close below preserves dirty, beforeunload and pinned tabs',flush=True)
  fresh=add('fresh')
  o=context(third);o.locator('[data-action=bulk-others]').click();shell.wait_for_timeout(400);key('Return')
  shell.wait_for_timeout(300);assert shell.evaluate(f"state.tabs.some(t=>t.id==={json.dumps(fresh)})")
  o=context(third);o.locator('[data-action=bulk-others]').click();shell.wait_for_timeout(400);key('Tab');key('Return')
  wait(lambda:shell.evaluate(f"!state.tabs.some(t=>t.id==={json.dumps(fresh)})"),8)
  shell.evaluate('restoreClosedTab()');wait(lambda:shell.evaluate(f"state.tabs.some(t=>t.id==={json.dumps(fresh)})"))
  print('PASS close others cancel/confirm and restore closed tab',flush=True)
  # Ctrl-click two clean tabs, close via grouped native context.
  extra=add('extra');shell.locator(f'.sidebar [data-tab="{fresh}"]').click(modifiers=['Control'])
  shell.locator(f'.sidebar [data-tab="{extra}"]').click(modifiers=['Control'])
  o=context(fresh);o.locator('[data-action=bulk-selected]').click();shell.wait_for_timeout(400);key('Tab');key('Return')
  wait(lambda:shell.evaluate(f"!state.tabs.some(t=>[ {json.dumps(fresh)}, {json.dumps(extra)} ].includes(t.id))"),8)
  assert not errors,errors
  print('PASS multi-select close',flush=True)
finally:
 proc.terminate()
 try:proc.wait(timeout=8)
 except:proc.kill();proc.wait()
 srv.shutdown()
