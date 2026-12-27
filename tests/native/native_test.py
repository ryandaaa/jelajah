import ctypes,os,sys,time,subprocess,threading,http.server,socketserver,json,urllib.request,tempfile,base64
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6')
x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
dpy=x11.XOpenDisplay(None);assert dpy
xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
x11.XFlush.argtypes=[ctypes.c_void_p]
def native_click(x,y):
 xt.XTestFakeMotionEvent(dpy,-1,round(x),round(y),0);xt.XTestFakeButtonEvent(dpy,1,1,0);xt.XTestFakeButtonEvent(dpy,1,0,0);x11.XFlush(dpy)
def center(box):
 return (box['x']+box['width']/2,box['y']+box['height']/2)
def coords(p):
 return {a:center(p.locator(sel).first.bounding_box()) for a,sel in [('collapse','.sidebar-top [data-action=collapse] svg'),('tab','.tab-row.active .tab-icon'),('new','.newtab svg'),('history','.side-footer [data-action=history] svg'),('settings','.side-footer [data-action=settings] svg')]}

def lanes(p):
 return p.evaluate("Array.from(document.querySelectorAll('.sidebar .tab-select[data-tab]')).map(n=>{let r=n.querySelector('.tab-icon').getBoundingClientRect();return {id:n.dataset.tab,x:r.x+r.width/2,y:r.y+r.height/2}})")
def equal_lanes(a,b):
 assert len(a)==len(b),(a,b)
 for first,second in zip(a,b):
  assert first['id']==second['id'] and abs(first['x']-second['x'])<.25 and abs(first['y']-second['y'])<.25,(first,second)
def check_actions(p):
 row=p.locator('.sidebar .tab-row.active')
 row.locator('.tab-select').hover()
 assert row.locator('.row-action').count()==2
 assert row.locator('.row-action').evaluate_all("els=>els.every(e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(e).borderTopWidth==='0px')")
 for sel in ['[data-tab-menu]','[data-close-tab]']:
  row.locator(sel).hover()
  assert row.locator(sel).evaluate("e=>getComputedStyle(e).backgroundColor")!='rgba(0, 0, 0, 0)'
  other='[data-close-tab]' if sel=='[data-tab-menu]' else '[data-tab-menu]'
  assert row.locator(other).evaluate("e=>getComputedStyle(e).backgroundColor")=='rgba(0, 0, 0, 0)'
 row.locator('.tab-select').hover()
pkg=root/'stage/opt/jelajah'
hits=[]
png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAM0lEQVR4nO3OQQEAMAjEsGPOJmx2sTFk8EkNNHVf/yx2NucAAAAAAAAAAAAAAAAAAABJMpMrAuMwRuunAAAAAElFTkSuQmCC')
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  hits.append(self.path)
  if self.path=='/slow':time.sleep(2.2)
  if self.path=='/favicon.png':body=png;ctype='image/png'
  else:body=b'<!doctype html><meta charset="utf-8"><link rel="icon" type="image/png" href="/favicon.png"><title>Jelajah Long Favicon Test Article with a very long title</title><style>body{background:#fff;color:#222;font:24px system-ui;margin:60px}h1{font-size:42px}</style><h1>Jelajah local page</h1><p>Real Chromium view. Sidebar hover should cover this page without resizing it.</p><a href="/second">Second article</a>';ctype='text/html'
  self.send_response(200);self.send_header('Content-Type',ctype);self.end_headers();self.wfile.write(body)
 def log_message(self,*a):pass
srv=socketserver.TCPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_address[1]}/'
base=Path(tempfile.mkdtemp(prefix='jelajah-beta2-test-'));env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'));log=open(root/'native-beta2.log','w')
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9348'],env=env,stdout=log,stderr=log)
try:
 for _ in range(120):
  if proc.poll() is not None:raise RuntimeError('App exited '+str(proc.returncode))
  try:urllib.request.urlopen('http://127.0.0.1:9348/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9348')
  shell=None
  for _ in range(50):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.15)
  assert shell
  errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter')
  for _ in range(40):
   if '/favicon.png' in hits and shell.locator('.tab-row.active .tab-icon img').count():break
   shell.wait_for_timeout(300)
  print('hits',hits,'favicon count',shell.locator('.tab-row.active .tab-icon img').count(),flush=True)
  assert '/' in hits
  assert shell.locator('.tab-row.active .tab-icon img').count()==1
  # Delayed real navigation proves loading follows native network events.
  shell.locator('#main-address').fill(url+'slow');shell.locator('#main-address').press('Enter')
  shell.wait_for_selector('#loading-track.is-loading',timeout=5000)
  shell.wait_for_timeout(850)
  assert shell.title().startswith('Hold on, let it cook'),shell.title()
  shell.wait_for_selector('#loading-track:not(.is-loading)',timeout=10000)
  assert not shell.title().startswith('Hold on, let it cook')
  print('PASS loading start/slow phrase/stop on real HTTP',flush=True)
  shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter')
  shell.wait_for_timeout(750)
  shell.locator('#webtoolbar [data-action=bookmark]').click()
  assert shell.evaluate('state.bookmarks.some(e=>e.kind==="external")')
  active=shell.evaluate('active().id')
  old=shell.locator('.sidebar .tab-row').count()
  shell.locator('.sidebar [data-action=settings]').click()
  assert shell.locator('.sidebar .tab-row').count()==old+1
  assert shell.locator('.content-page h1').inner_text()=='Settings'
  shell.get_by_role('switch',name='Dark mode').click();assert shell.evaluate('document.documentElement.dataset.theme')=='dark'
  shell.locator(f'.sidebar [data-tab="{active}"]').click()
  assert shell.locator('#main-address').input_value()==url
  shell.locator('#main-address').fill('Jelajah Long')
  shell.wait_for_timeout(450)
  suggestions=next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html')),None)
  assert suggestions
  suggestions.wait_for_selector('.suggestion-list [data-suggestion]',timeout=5000)
  assert suggestions.locator('.suggestion-list [data-suggestion]').count()>=2
  shell.locator('#main-address').press('ArrowDown')
  shell.locator('#main-address').press('ArrowDown')
  shell.locator('#main-address').press('Enter')
  shell.wait_for_timeout(500)
  assert shell.locator('#main-address').input_value()==url
  shell.locator('.sidebar [data-action=zoom-menu]').click()
  shell.locator('#menu [data-action=zoom-in]').click()
  shell.wait_for_timeout(250)
  assert shell.evaluate('currentZoom()')==1.1
  shell.locator('.sidebar [data-action=zoom-menu]').click()
  shell.locator('#menu [data-action=zoom-reset]').click()
  assert shell.evaluate('currentZoom()')==1
  shell.wait_for_timeout(150)
  check_actions(shell)
  expanded_lanes=lanes(shell);expanded=coords(shell);expanded_width=shell.locator('.sidebar').bounding_box()['width'];print('expanded centers',expanded,flush=True)
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta15-Expanded.png')],check=True)
  shell.locator('.sidebar [data-action=collapse]').click()
  trace=shell.evaluate("new Promise(resolve=>{let snapshots=[];function frame(){snapshots.push(Array.from(document.querySelectorAll('.sidebar .tab-select[data-tab]')).map(n=>{let r=n.querySelector('.tab-icon').getBoundingClientRect();return {id:n.dataset.tab,x:r.x+r.width/2,y:r.y+r.height/2}}));if(snapshots.length<14)requestAnimationFrame(frame);else resolve(snapshots)}requestAnimationFrame(frame)})")
  for snapshot in trace:equal_lanes(expanded_lanes,snapshot)
  shell.wait_for_timeout(400)
  assert round(shell.locator('.sidebar').bounding_box()['width'])==54
  rail=coords(shell);print('rail centers',rail,flush=True)
  rail_lanes=lanes(shell);equal_lanes(expanded_lanes,rail_lanes)
  for key in ['tab','new']:assert abs(rail[key][0]-expanded[key][0])<.25 and abs(rail[key][1]-expanded[key][1])<.25,(key,rail[key],expanded[key])
  assert max(x for x,y in rail.values())-min(x for x,y in rail.values())<1.1,rail
  page_before=shell.locator('#page').bounding_box()
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta15-Rail.png')],check=True)
  shell.locator('.sidebar .tab-row.active').hover()
  shell.wait_for_timeout(500)
  assert shell.evaluate('hoverOpen')==True
  overlay=None
  for _ in range(40):
   overlay=next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html')),None)
   if overlay:break
   shell.wait_for_timeout(150)
  assert overlay,'Native overlay did not mount'
  print('overlay target',overlay.url if overlay else 'not exposed',flush=True)
  assert shell.locator('#page').bounding_box()==page_before
  
  if overlay:
   overlay.wait_for_selector('.native-overlay-root[data-mode=sidebar] .tab-row.active',timeout=5000)
   overlay.wait_for_timeout(450)
   flyout=coords(overlay);print('flyout centers',flyout,flush=True)
   equal_lanes(rail_lanes,lanes(overlay));check_actions(overlay)
   for key in expanded:assert abs(expanded[key][1]-flyout[key][1])<1.1,(key,expanded[key],flyout[key])
   for key in expanded:assert abs(expanded[key][0]-flyout[key][0])<1.1,(key,expanded[key],flyout[key])
   subprocess.run(['import','-window','root',str(root/'Jelajah-Beta15-Hover.png')],check=True)
   from PIL import Image
   pic=Image.open(root/'Jelajah-Beta15-Hover.png').convert('RGB')
   ox,oy=shell.evaluate('[window.screenX,window.screenY]'); edge=round(ox+expanded_width)
   assert pic.getpixel((edge+7,round(oy+page_before['y']+120)))==(255,255,255),('overhang must be transparent',pic.getpixel((edge+7,round(oy+page_before['y']+120))))
   assert pic.getpixel((edge,round(oy+page_before['height']+page_before['y']-1)))!=(255,255,255),'bottom curved mask'
   assert overlay.locator('.native-overlay-root[data-mode=sidebar]').count()==1
   assert overlay.evaluate("getComputedStyle(document.querySelector('.native-overlay-root')).borderRadius")=='0px'
   assert overlay.evaluate("getComputedStyle(document.querySelector('.native-overlay-root')).boxShadow")=='none'
   assert overlay.evaluate("getComputedStyle(document.querySelector('.native-overlay-root')).outlineStyle")=='none'
   assert overlay.evaluate("getComputedStyle(document.querySelector('.tab-row.active')).backgroundColor")=='rgb(68, 68, 71)'
   assert overlay.locator('.tab-row.active .tab-icon img').count()==1
   assert overlay.locator('.sidebar').bounding_box()['width']==expanded_width
   assert overlay.locator('[data-omnibox]').count()==0
   assert overlay.evaluate("getComputedStyle(document.querySelector('.sidebar .side-footer')).flexDirection")=='row'
   assert overlay.evaluate("getComputedStyle(document.querySelector('.native-overlay-root')).maskImage")!='none'
   assert overlay.evaluate('document.documentElement.dataset.theme')=='dark'
   print('PASS identical tab lanes during collapse and hover; transparent row actions unless directly hovered',flush=True)
   overlay.locator('.sidebar [data-action=settings]').click()
   shell.wait_for_timeout(250)
   assert shell.locator('.content-page h1').inner_text()=='Settings'
   assert shell.evaluate('hoverOpen')==False
   shell.locator(f'.sidebar [data-tab="{active}"]').click()
  shell.evaluate('closeHover(false)')
  shell.wait_for_timeout(150)
  shell.locator('#main-address').fill('Jelajah Long')
  shell.wait_for_timeout(300)
  assert shell.evaluate('overlayKind')=='suggestions'
  overlay.wait_for_selector('.suggestion-list',timeout=5000)
  overlay.evaluate("window.stableList=document.querySelector('.suggestion-list')")
  shell.locator('#main-address').press('Backspace')
  shell.wait_for_timeout(350)
  assert overlay.evaluate("window.stableList===document.querySelector('.suggestion-list')")
  print('PASS stable dropdown node on every character',flush=True)
  # Real desktop mouse on web contents outside suggestion overlay.
  native_click(1050,500)
  shell.wait_for_timeout(700)
  print('after real outside click:',shell.evaluate('overlayKind'),flush=True)
  assert shell.evaluate('overlayKind')==''
  shell.locator('#main-address').fill('Jelajah Long')
  shell.wait_for_timeout(400)
  assert shell.evaluate('overlayKind')=='suggestions'
  shell.locator('#main-address').press('Escape')
  shell.wait_for_timeout(250)
  assert shell.evaluate('overlayKind')==''
  shell.locator('#main-address').fill('Jelajah Long')
  shell.wait_for_timeout(250)
  shell.locator('#main-address').press('ArrowDown');shell.locator('#main-address').press('ArrowDown');shell.locator('#main-address').press('Enter')
  assert shell.locator('#main-address').input_value()==url
  shell.locator('.sidebar [data-action=collapse]').click()
  shell.wait_for_timeout(250)
  shell.locator('.sidebar [data-action=extensions]').click()
  assert shell.locator('.store-form input').count()==1
  assert shell.locator('.extension-entry [data-action=store-open]').count()==1
  assert shell.evaluate("document.documentElement.lang")=='en'
  assert shell.locator('.content-page h1').inner_text()=='Extensions'
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta15-Extensions.png')],check=True)
  shell.locator('.sidebar [data-action=settings]').click()
  assert shell.locator('.appearance-card').count()==1
  assert shell.locator('[data-wash-select]').count()==7
  shell.locator('[data-wash-select=mist]').click()
  assert shell.evaluate("document.documentElement.dataset.wash")=='mist'
  assert shell.locator('[data-wash-select=mist]').get_attribute('aria-pressed')=='true'
  shell.get_by_role('switch',name='Dark mode').click()
  shell.wait_for_timeout(200)
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta15-Settings-Light.png')],check=True)
  shell.locator('[data-wash-select=lavender]').click()
  shell.get_by_role('switch',name='Dark mode').click()
  shell.wait_for_timeout(200)
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta15-Settings-Dark.png')],check=True)
  shell.locator('.sidebar [data-action=new]').click()
  shell.wait_for_timeout(200)
  assert shell.locator('.home-layout .search-card').count()==1
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta15-Home-Dark.png')],check=True)
  shell.locator('.sidebar [data-action=settings]').click()
  shell.get_by_role('switch',name='Dark mode').click()
  shell.locator('[data-wash-select=sunset]').click()
  shell.locator('.sidebar [data-action=new]').click()
  shell.wait_for_timeout(200)
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta15-Home-Light.png')],check=True)
  shell.locator('.sidebar [data-action=history]').click()
  assert shell.locator('.history-layout').count()==1
  shell.locator('[data-filter-field=history]').fill('NONMATCH123')
  assert shell.locator('#browse-results').inner_text()=='Apparently, that never happened.'
  shell.locator('[data-filter-field=history]').fill('')
  assert shell.locator('.history-results .history-row').count()>=1
  shell.locator('[data-domain-filter=""]').click()
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta15-History.png')],check=True)
  shell.evaluate("""(u)=>{for(let i=0;i<6;i++)state.bookmarks.push({kind:'external',url:u+'qa-'+i,title:['Short note','A very long title that should wrap, demonstrating that masonry cards have their own meaningful height without decorative placeholders','Chromium documentation','A second note','A lengthy article about browser design and responsive cards with multiple words spanning several lines','Design references'][i],icon:'globe',desc:'localhost'});save()}""",url)
  shell.locator('.sidebar [data-action=library]').click()
  assert shell.locator('.masonry .site-card').count()>=7
  shell.wait_for_timeout(450)
  boxes=shell.locator('.masonry .site-card').evaluate_all('(cards)=>cards.map(c=>{let r=c.getBoundingClientRect();return [r.x,r.y,r.right,r.bottom]})')
  assert len({round(b[0]) for b in boxes})>=2,boxes
  for i,a in enumerate(boxes):
   for b in boxes[i+1:]:assert not(max(a[0],b[0])<min(a[2],b[2])-1 and max(a[1],b[1])<min(a[3],b[3])-1),(a,b)
  print('PASS real multi-column masonry; varied heights and no card overlap',flush=True)
  shell.wait_for_timeout(250)
  assert shell.locator('.masonry .site-card').first.evaluate("e=>e.style.gridRowEnd.startsWith('span ')")
  shell.locator('[data-filter-field=bookmark]').fill('NONMATCH123')
  assert shell.locator('#browse-results').inner_text()=='Nothing. Impressive.'
  shell.locator('[data-filter-field=bookmark]').fill('')
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta15-Bookmarks.png')],check=True)
  shell.locator(f'.sidebar [data-tab="{active}"]').click()
  box=shell.locator('.webview').bounding_box()
  assert abs(box['y'])<1 and abs(box['height']-shell.evaluate('innerHeight'))<2,box
  assert shell.evaluate('current().kind')=='external'
  print('PASS bento/masonry, seven washes, local search/filter, flush card and external web isolation',flush=True)
  # Simulate a previously persisted profile, preserve external URLs and custom spaces.
  shell.evaluate("""() => {state.spaces=state.spaces.map(x=>x==='Work'?'Kerja':x);if(!state.spaces.includes('Custom'))state.spaces.push('Custom');for(let t of state.tabs){if(t.space==='Work')t.space='Kerja';for(let e of t.entries)if(e.kind==='settings')e.title='Pengaturan'}if(state.activeBySpace.Work){state.activeBySpace.Kerja=state.activeBySpace.Work;delete state.activeBySpace.Work}save()}""")
  shell.reload();shell.wait_for_timeout(600)
  assert shell.evaluate("document.documentElement.dataset.wash")=='sunset'
  assert shell.evaluate("state.spaces.includes('Work')&&!state.spaces.includes('Kerja')&&state.spaces.includes('Custom')")
  assert shell.evaluate("state.tabs.flatMap(t=>t.entries).some(e=>e.kind==='external'&&e.url===%s)"%json.dumps(url))
  assert shell.evaluate("state.tabs.flatMap(t=>t.entries).filter(e=>e.kind==='settings').every(e=>e.title==='Settings')")
  print('PASS English UI and migration of built-ins with existing browser data',flush=True)
  # Stress pinned groups and an overflowing tab list: the hidden heading
  # slots and scroll offset must stay aligned, even at the very last row.
  shell.evaluate("()=>{const seed=JSON.parse(JSON.stringify(active()));for(let i=0;i<30;i++){const t=JSON.parse(JSON.stringify(seed));t.id='qa-lane-'+i;t.pinned=i<3;state.tabs.push(t)}renderChrome()}")
  shell.locator('.sidebar [data-action=collapse]').click();shell.wait_for_timeout(400)
  rail_list=shell.locator('.sidebar .tabs-scroll')
  rail_list.evaluate("e=>e.scrollTop=e.scrollHeight");shell.wait_for_timeout(200)
  expected=lanes(shell);expected_scroll=rail_list.evaluate('e=>e.scrollTop')
  row= shell.locator('.sidebar .tab-row').last.bounding_box();ox,oy=shell.evaluate('[window.screenX,window.screenY]')
  xt.XTestFakeMotionEvent(dpy,-1,round(ox+row['x']+row['width']/2),round(oy+row['y']+row['height']/2),0);x11.XFlush(dpy);shell.wait_for_timeout(750)
  overlay=None
  for _ in range(30):
   overlay=next((p for c in browser.contexts for p in c.pages if p.url.endswith('overlay.html')),None)
   if overlay:break
   shell.wait_for_timeout(150)
  assert overlay,('hover target absent',shell.evaluate('hoverOpen'),row,expected_scroll)
  overlay.wait_for_selector('.native-overlay-root[data-mode=sidebar] .tab-row')
  hover_scroll=overlay.locator('.sidebar .tabs-scroll').evaluate('e=>e.scrollTop')
  print('long list offsets',expected_scroll,rail_list.evaluate('e=>e.scrollTop'),hover_scroll,flush=True)
  equal_lanes(expected,lanes(overlay))
  assert abs(hover_scroll-expected_scroll)<1
  shell.evaluate('closeHover(false)');shell.wait_for_timeout(150)
  print('PASS pinned groups and 30-tab scroll offset continuity',flush=True)

  assert not errors,errors
  print('PASS: physical native view, favicon, tab preservation, autocomplete keyboard, zoom, hover overlay preserves page rect, compact suggestions, store importer UI',flush=True)
finally:
 proc.terminate()
 try:proc.wait(5)
 except:proc.kill()
 srv.shutdown()
