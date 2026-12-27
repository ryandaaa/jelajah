import math,ctypes,os,sys,time,subprocess,threading,http.server,socketserver,json,urllib.request,tempfile,base64
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
root=Path(__file__).resolve().parents[2]
pkg=root/'stage/opt/jelajah'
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
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_address[1]}/'
base=Path(tempfile.mkdtemp(prefix='jelajah-beta9-split-'));env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9357'],env=env,stdout=open(root/'tiling-native.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9357/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9357')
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
   p=root/('Jelajah-Beta15-'+name+'.png');subprocess.run(['import','-window','root',str(p)],check=True)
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
  navigate('left');left=shell.evaluate('active().id')
  shell.locator('.sidebar [data-action=new]').click();navigate('right');right=shell.evaluate('active().id')
  shell.locator('.sidebar [data-action=new]').click();navigate('third');third=shell.evaluate('active().id')
  shell.locator(f'.sidebar [data-tab="{left}"]').click();shell.wait_for_timeout(450)
  assert shell.evaluate("getComputedStyle(document.querySelector('.webview')).borderTopWidth==='0px'&&getComputedStyle(document.querySelector('.webview')).borderBottomWidth==='0px'&&getComputedStyle(document.querySelector('.webview')).borderRightWidth==='0px'&&getComputedStyle(document.querySelector('.webview')).borderLeftWidth==='1px'")
  assert shell.evaluate("getComputedStyle(document.querySelector('.workspace')).paddingRight==='0px'") and rect('#page')['y']>=49
  single=screenshot('Single')
  box=rect('#page');im=Image.open(single).convert('RGB');ox,oy=offset();x,y=round(ox+box['x']),round(oy+box['y'])
  assert im.getpixel((x,y)) == (37,67,91),('toolbar owns outer top-left corner',im.getpixel((x,y)))
  assert im.getpixel((x+15,y+15)) == (37,67,91)
  assert im.getpixel((round(ox+box['x']+box['width'])-1,y)) == (37,67,91), 'right corner must stay square'
  assert im.getpixel((x,round(oy+box['y']+box['height'])-1)) != (37,67,91), 'bottom-left corner'
  assert shell.evaluate("getComputedStyle(document.querySelector('.webview')).borderTopLeftRadius")== '12px'

  drag(right,rect('#page'),.92,.5,'Drop-Helper')
  assert shell.locator('.tile-slot').count()==2
  assert shell.evaluate('JelajahTiling.ids(liveSplit())')==[left,right]
  check_colors(screenshot('Split'),[(left,(37,67,91)),(right,(105,85,71))])
  # Drag third tab to the top of the right pane: one left tile and
  # two vertically stacked right tiles, not equal grid columns.
  drag(third,slot(right),.5,.07,'Nested-Helper')
  assert shell.locator('.tile-slot').count()==3
  assert shell.evaluate('JelajahTiling.ids(liveSplit())')==[left,third,right]
  assert shell.evaluate('liveSplit().axis')=='x' and shell.evaluate('liveSplit().second.axis')=='y'
  check_colors(screenshot('Dwindle'),[(left,(37,67,91)),(right,(105,85,71)),(third,(49,104,76))])
  assert abs(slot(right)['y']-(slot(third)['y']+slot(third)['height'])-1)<.1
  assert abs(slot(third)['x']-(slot(left)['x']+slot(left)['width'])-1)<.1
  assert round(rect('[data-divider-path="r"]')['width'])==1
  assert round(rect('[data-divider-path="r1"]')['height'])==1
  assert shell.evaluate("getComputedStyle(document.querySelector('.tab-row.split-member:not(.active)')).boxShadow")=='none'
  assert shell.evaluate("getComputedStyle(document.querySelector('.tab-row.active')).backgroundColor")=='rgb(222, 222, 225)'
  # Before resizing/moving, the nested three-tile view is the approved reference.
  shell.locator('.sidebar [data-action=collapse]').click();shell.wait_for_timeout(450)
  original={i:slot(i) for i in [left,third,right]};screenshot('Nested-Collapsed')
  # Use a real X11 pointer for both entering and leaving the native overlay.
  move(*global_point(rect('.sidebar .tab-row.active')));shell.wait_for_timeout(700)
  assert shell.evaluate('hoverOpen') and all(slot(i)==b for i,b in original.items())
  ox,oy=offset();move(ox+120,oy+420);shell.wait_for_timeout(200)
  assert shell.evaluate('hoverOpen');screenshot('Nested-Hover')
  # Actual native pointer crossing the overlay's right edge dismisses it.
  ox,oy=offset();move(ox+500,oy+350);shell.wait_for_timeout(500)
  assert not shell.evaluate('hoverOpen') and all(slot(i)==b for i,b in original.items()),(shell.evaluate('hoverOpen'),{i:slot(i) for i in original})
  shell.locator('.sidebar [data-action=collapse]').click();shell.wait_for_timeout(450)

  assert abs(slot(right)['x']-slot(third)['x'])<1
  # Real native mouse focus and keyboard cycling through tiles.
  click(*global_point(slot(right),.65,.7));shell.wait_for_timeout(300);assert shell.evaluate('active().id')==right
  assert shell.locator('#main-address').input_value()==url+'right'
  click(*global_point(slot(left),.65,.7));shell.wait_for_timeout(300);assert shell.evaluate('active().id')==left
  shell.keyboard.press('Control+Shift+F6');shell.wait_for_timeout(300);assert shell.evaluate('active().id')==third
  # Physical resize root horizontal divider and nested vertical divider.
  d=rect('[data-divider-path="r"]');a=global_point(d,0,.5);move(*a);button(1);time.sleep(.12)
  for k in range(1,11):move(a[0]+k*9,a[1]);time.sleep(.03)
  button(0);shell.wait_for_timeout(350);assert shell.evaluate('liveSplit().ratio')>.55
  d=rect('[data-divider-path="r1"]');a=global_point(d,.5,0);move(*a);button(1);time.sleep(.12)
  for k in range(1,11):move(a[0],a[1]+k*7);time.sleep(.03)
  button(0);shell.wait_for_timeout(350);assert shell.evaluate('liveSplit().second.ratio')>.55
  b=shell.evaluate('liveSplit().second.ratio');shell.locator('[data-divider-path="r1"]').focus();shell.locator('[data-divider-path="r1"]').press('ArrowUp');shell.wait_for_timeout(250);assert shell.evaluate('liveSplit().second.ratio')<b
  check_colors(screenshot('Resized'),[(left,(37,67,91)),(right,(105,85,71)),(third,(49,104,76))])
  # Move an existing tile to a different edge; no duplicate native content.
  drag(third,slot(left),.06,.5)
  assert shell.locator('.tile-slot').count()==3
  assert shell.evaluate('JelajahTiling.ids(liveSplit())')==[third,left,right]
  assert len(set(shell.evaluate('JelajahTiling.ids(liveSplit())')))==3
  # Navigate only focused native site.
  click(*global_point(slot(right),.65,.7));shell.wait_for_timeout(200)
  count=hits.count('/left');navigate('right-next');assert hits.count('/left')==count
  assert shell.locator('.tile-slot').count()==3
  # Sidebar collapse and hover retain tiling and exact native page bounds.
  shell.locator('.sidebar [data-action=collapse]').click();shell.wait_for_timeout(400)
  assert shell.locator('.tile-slot').count()==3
  before=slot(left);shell.locator('.sidebar .tab-row.active').hover();shell.wait_for_timeout(500)
  assert shell.evaluate('hoverOpen') and slot(left)==before
  screenshot('Tiled-Hover')
  shell.evaluate('closeHover(false)');shell.wait_for_timeout(200)
  shell.locator('.sidebar [data-action=collapse]').click();shell.wait_for_timeout(300)
  # Opening unrelated tab suspends and reselecting resumes, profile reload persists.
  shell.locator('.sidebar [data-action=new]').click();shell.wait_for_timeout(350)
  assert shell.locator('.tile-slot').count()==0;home=shell.evaluate('active().id')
  shell.locator(f'.sidebar [data-tab="{left}"]').click();shell.wait_for_timeout(350)
  assert shell.locator('.tile-slot').count()==3
  shell.reload();shell.wait_for_timeout(650);assert shell.locator('.tile-slot').count()==3
  # Closing a tile collapses its branch; closing second returns to full panel.
  shell.locator(f'.sidebar [data-tab="{left}"]').hover();shell.wait_for_timeout(200);shell.locator(f'.sidebar [data-close-tab="{left}"]').click();shell.wait_for_timeout(450)
  assert shell.locator('.tile-slot').count()==2
  shell.locator(f'.sidebar [data-tab="{third}"]').hover();shell.wait_for_timeout(200);shell.locator(f'.sidebar [data-close-tab="{third}"]').click();shell.wait_for_timeout(450)
  assert shell.evaluate('active().id')==right and not shell.evaluate('liveSplit()')
  assert shell.locator(f'.sidebar [data-tab="{home}"]').count()==1
  assert shell.locator('.tile-slot').count()==0
  assert not errors,errors
  print('PASS native drag-drop helper, recursive Dwindle three panes, focus, keyboard, nested resize, move tile, independent nav, collapse/hover, suspend/resume/persistence, branch collapse, left-only border',flush=True)
finally:
 proc.terminate()
 try:proc.wait(5)
 except:proc.kill()
 srv.shutdown()
