"""Browser-owned utility pages: actual desktop layout, disposable fixture data."""
import ctypes,os,pathlib,re,subprocess,tempfile,time,urllib.request
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[2]
pkg=pathlib.Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
base=pathlib.Path(tempfile.mkdtemp(prefix='jelajah-layout-fixture-'))
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
port=9391
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--password-store=basic','--jelajah-isolated-test',f'--remote-debugging-port={port}'],env=env,stdout=(root/'utility-layout-electron.log').open('w'),stderr=subprocess.STDOUT)
def resize(w,h):
 tree=subprocess.check_output(['xwininfo','-root','-tree'],text=True)
 m=re.search(r'\s+(0x[0-9a-fA-F]+) "([^"\n]*Jelajah)"',tree);assert m,tree[-1500:]
 X=ctypes.CDLL('libX11.so.6')
 X.XOpenDisplay.argtypes=[ctypes.c_char_p];X.XOpenDisplay.restype=ctypes.c_void_p
 X.XMoveResizeWindow.argtypes=[ctypes.c_void_p,ctypes.c_ulong,ctypes.c_int,ctypes.c_int,ctypes.c_uint,ctypes.c_uint]
 X.XFlush.argtypes=[ctypes.c_void_p];X.XCloseDisplay.argtypes=[ctypes.c_void_p]
 d=X.XOpenDisplay(None);assert d
 X.XMoveResizeWindow(d,int(m.group(1),16),8,8,w,h);X.XFlush(d);X.XCloseDisplay(d)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('app exited')
  try:urllib.request.urlopen(f'http://127.0.0.1:{port}/json/version',timeout=.2).close();break
  except:time.sleep(.1)
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}')
  for _ in range(100):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.1)
  assert shell
  errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  resize(1904,1040);shell.wait_for_timeout(450)
  shell.evaluate("""()=>{state.theme='dark';state.wash='plain';document.documentElement.dataset.theme='dark';applyWash();setUiScale(1.1);state.bookmarks=[pageRef('journal'),pageRef('guide'),...['Documentation','Design notes','Local workspace','Package reference'].map((title,i)=>({kind:'external',url:'https://example.test/bookmark/'+i,title,icon:'globe',desc:'example.test'}))];state.history=Array.from({length:12},(_,i)=>({kind:'external',url:'https://'+(i%2?'docs.example.test':'example.test')+'/entry/'+i,title:['Documentation','Design notes','Browser release','Local workspace','Package reference','Changelog'][i%6],icon:'globe',desc:'test fixture',visitedAt:Date.now()-i*3600000}));save();render(true)}""")
  shell.wait_for_timeout(350)
  def show(kind):
   shell.evaluate('(kind)=>openInternal(kind)',kind);shell.wait_for_timeout(300)
  def box(sel):
   b=shell.locator(sel).bounding_box();assert b,sel;return b
  def full(kind):
   show(kind);page=box('#page');content=box('.utility-page');assert abs(content['x']-page['x'])<2 and abs(content['width']-page['width'])<=14,(kind,content,page)
   assert shell.evaluate("document.querySelector('#page').scrollWidth<=document.querySelector('#page').clientWidth+2"),kind
   return page
  def stacked(kind,results):
   page=full(kind);title=box('.page-heading h1');search=box('.page-search');listing=box(results)
   assert search['y']>title['y']+title['height']+8 and abs(search['x']-title['x'])<2,(kind,title,search)
   assert search['width']>page['width']-120,(kind,search,page)
   assert listing['y']>search['y']+search['height']+12
  def shot(name):subprocess.run(['import','-window','root',str(root/('Beta27-Preview-'+name+'.png'))],check=True)
  page=full('settings');assert page['width']>1400,page;shot('Settings-wide')
  stacked('library','#browse-results');shot('Bookmarks-wide')
  shell.get_by_role('textbox',name='Search bookmarks').fill('Documentation');assert shell.locator('#browse-results .site-card').count()==1
  shell.get_by_role('textbox',name='Search bookmarks').fill('');assert shell.locator('#browse-results .site-card').count()==6
  stacked('history','.history-layout');shot('History-wide')
  shell.get_by_role('textbox',name='Search history').fill('Documentation');assert shell.locator('.history-row').count()==2
  shell.get_by_role('textbox',name='Search history').fill('');assert shell.locator('.history-row').count()==12
  shell.locator('[data-domain-filter="docs.example.test"]').click();assert shell.locator('.history-row').count()==6
  shell.locator('[data-domain-filter=""]').click();assert shell.locator('.history-row').count()==12
  stacked('passwords','.password-layout')
  full('downloads');full('extensions')
  show('home');assert not shell.locator('.utility-page').count()
  assert box('.home-layout')['width']<box('#page')['width']*.9
  resize(1024,768);shell.wait_for_timeout(400);shell.evaluate('setUiScale(1.25)');shell.wait_for_timeout(300)
  stacked('library','#browse-results');shot('Bookmarks-compact')
  full('settings');full('history');full('passwords')
  assert not errors,errors
  print('PASS 1904px dark / 110% and 1024px / 125%: full-width utility pages, vertical search, real filtering, no horizontal overflow; New Tab unchanged',flush=True)
finally:
 proc.terminate()
 try:proc.wait(timeout=5)
 except subprocess.TimeoutExpired:proc.kill();proc.wait()
