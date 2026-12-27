import os,sys,time,subprocess,json,urllib.request,tempfile,base64,ctypes,re
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=root/'stage/opt/jelajah'
base=Path(tempfile.mkdtemp(prefix='jelajah-beta6-visual-'))
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
profile=base/'config/Jelajah'
key='4132c117-4368-40c5-b851-368c79d486c2'
folder=profile/'managed-extensions'/key
folder.mkdir(parents=True)
(folder/'manifest.json').write_text(json.dumps({'manifest_version':3,'name':'Local test extension','version':'1.0.0','description':'Local test only','icons':{'32':'icon.png'},'action':{'default_popup':'popup.html'}}))
(folder/'popup.html').write_text('<!doctype html><title>Local extension popup</title><p>Local test extension works.</p>')
png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAM0lEQVR4nO3OQQEAMAjEsGPOJmx2sTFk8EkNNHVf/yx2NucAAAAAAAAAAAAAAAAAAABJMpMrAuMwRuunAAAAAElFTkSuQmCC'
(folder/'icon.png').write_bytes(base64.b64decode(png))
(profile/'jelajah-settings.json').write_text(json.dumps({'registry':[{'id':'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','key':key,'name':'Local test extension','version':'1.0.0','enabled':True,'permissions':[],'popup':'popup.html','error':'','source':'folder'}],'prefs':{'blocker':True,'allowSites':[]}}))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9351'],env=env,stdout=open(root/'visual-native.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited '+str(proc.returncode))
  try:urllib.request.urlopen('http://127.0.0.1:9351/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9351')
  for _ in range(50):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.15)
  assert shell;errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  x11=ctypes.CDLL('libX11.so.6')
  x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
  display=x11.XOpenDisplay(None);assert display
  x11.XMoveResizeWindow.argtypes=[ctypes.c_void_p,ctypes.c_ulong,ctypes.c_int,ctypes.c_int,ctypes.c_uint,ctypes.c_uint]
  x11.XFlush.argtypes=[ctypes.c_void_p]
  tree=subprocess.check_output(['xwininfo','-root','-tree'],text=True)
  match=re.search(r'(0x[0-9a-f]+) "Jelajah[^"]*".*?1320x820',tree)
  assert match,tree
  window=int(match.group(1),16)
  def size(w,h):
   x11.XMoveResizeWindow(display,window,0,0,w,h);x11.XFlush(display)
   shell.wait_for_timeout(350)
   got=shell.evaluate('[innerWidth,innerHeight]')
   assert abs(got[0]-w)<8 and abs(got[1]-h)<8,(w,h,got)
  def screenshot(name):
   shell.evaluate('document.activeElement?.blur()')
   shell.mouse.move(850,730)
   shell.wait_for_timeout(160)
   shell.screenshot(path=str(root/('Jelajah-Beta6-Visual-'+name+'.png')),animations='disabled')
  size(1440,900)
  assert shell.locator('.home-bookmarks .empty').inner_text()=='Nothing worth remembering?'
  assert shell.locator('.open-recents .empty').inner_text()=='No witnesses.'
  # Representative fixture data is confined to this temporary QA profile.
  fixture={'bookmarks':[
   ['Jelajah','https://github.com/ryandaaa/jelajah'],['CSS grid layout','https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout'],['Human Interface Guidelines','https://developer.gnome.org/hig/'],['BrowserWindow','https://electronjs.org/docs/latest/api/browser-window'],
   ['Gotion native desktop interface','https://github.com/ryandaaa/gotion-native'],['A longer note about responsive layouts and accessible native applications','https://example.com/notes']],
   'history':[['rfzd, antisirkel – harapan dan impian','https://music.youtube.com/'],['uBlock Origin Lite','https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh'],['UltraExplorer – Google Search','https://google.com/search?q=UltraExplorer'],['ryandaaa / gotion-native','https://github.com/ryandaaa/gotion-native'],['Documentation','https://electronjs.org/docs/'],['Older record, no recorded visit date','https://example.com/old']]}
  shell.evaluate("""(f)=>{const toEntry=([title,url])=>({title,url,kind:'external',icon:'globe',desc:new URL(url).hostname});state.bookmarks=f.bookmarks.map(toEntry);state.history=f.history.map((x,i)=>({...toEntry(x),...(i<5?{visitedAt:Date.now()-i*24*60*60*1000}:{})}));save();render(true)}""",fixture)
  head=shell.locator('.search-card h1').inner_text()
  oldid=shell.evaluate('active().id')
  shell.locator('.sidebar [data-action=settings]').click()
  for theme in ('light','dark'):
   if shell.evaluate('state.theme')!=theme:shell.get_by_role('switch',name='Dark mode').click()
   for wash in ('plain','lavender','mist','forest','sunset','ocean','apricot'):
    shell.locator('[data-wash-select='+wash+']').click()
    assert shell.evaluate('document.documentElement.dataset.wash')==wash
    assert shell.locator('[data-wash-select='+wash+']').get_attribute('aria-pressed')=='true'
   shell.locator('[data-wash-select=lavender]').click()
   screenshot('Settings-'+theme.capitalize())
  old=shell.evaluate('blockerState.enabled')
  shell.get_by_role('switch',name='Block ads and trackers').click();shell.wait_for_timeout(300)
  assert shell.evaluate('blockerState.enabled')!=old
  shell.get_by_role('switch',name='Block ads and trackers').click();shell.wait_for_timeout(300)
  assert shell.evaluate('blockerState.enabled')==old
  shell.locator('[data-local=guide]').click();shell.wait_for_timeout(500)
  assert shell.locator('.version-list').inner_text().find('0.1.0-beta6')>=0
  assert shell.locator('.version-list').inner_text().find('45.8.2')>=0
  screenshot('About-Dark')
  shell.locator('.sidebar [data-action=history]').click()
  assert shell.locator('.history-group').count()==6
  assert shell.locator('time').count()==5
  assert shell.locator('.history-group').last.inner_text().find('date unavailable')>=0
  shell.locator('[data-filter-field=history]').fill('nothinghere')
  assert shell.locator('#browse-results').inner_text()=='Apparently, that never happened.'
  shell.locator('[data-filter-field=history]').fill('')
  screenshot('History-Dark')
  shell.locator('.sidebar [data-action=library]').click()
  shell.wait_for_timeout(200)
  assert shell.locator('.site-card').count()==6
  screenshot('Bookmarks-Dark')
  shell.locator('.sidebar [data-action=extensions]').click()
  shell.wait_for_timeout(600)
  assert shell.locator('.extension-card').count()==1,shell.locator('#page').inner_text()
  assert shell.locator('.extension-card img').count()==1
  assert 'Enabled' in shell.locator('.extension-card').inner_text()
  screenshot('Extensions-Dark')
  shell.locator('[data-extension-toggle]').click()
  shell.wait_for_timeout(350)
  assert 'Disabled' in shell.locator('.extension-card').inner_text()
  shell.locator('[data-extension-toggle]').click()
  shell.wait_for_timeout(500)
  assert 'Enabled' in shell.locator('.extension-card').inner_text()
  shell.locator('[data-extension-popup]').click();shell.wait_for_timeout(700)
  pop=next((p for c in browser.contexts for p in c.pages if 'chrome-extension://' in p.url),None)
  assert pop and 'Local test extension works.' in pop.locator('body').inner_text()
  pop.close()
  shell.locator('.sidebar [data-action=settings]').click()
  shell.get_by_role('switch',name='Dark mode').click()
  shell.locator('.sidebar [data-action=new]').click()
  # Capture and validate one real new tab, stable across state changes.
  head=shell.locator('.search-card h1').inner_text();newid=shell.evaluate('active().id')
  for w,h in ((1366,768),(1440,900),(1920,1080),(900,640)):
   size(w,h)
   for collapsed in (False,True):
    if shell.evaluate('state.collapsed')!=collapsed:shell.locator('.sidebar [data-action=collapse]').click();shell.wait_for_timeout(260)
    assert shell.locator('.search-card h1').inner_text()==head
    assert shell.evaluate("document.querySelector('#page').scrollWidth<=document.querySelector('#page').clientWidth+1")
    heading=shell.locator('.search-card h1').bounding_box()
    assert heading['height']<=145,heading
    assert shell.locator('.home-layout').count()==1
    if w==1440 and not collapsed:screenshot('Home-Light')
  if shell.evaluate('state.collapsed'):shell.locator('.sidebar [data-action=collapse]').click()
  size(1440,900)
  shell.evaluate("addTab(pageRef('settings'))")
  shell.get_by_role('switch',name='Dark mode').click()
  shell.locator('.sidebar [data-tab="'+newid+'"]').click()
  assert shell.locator('.search-card h1').inner_text()==head
  screenshot('Home-Dark')
  shell.reload();shell.wait_for_timeout(350)
  assert shell.locator('.search-card h1').inner_text()==head
  assert shell.evaluate('state.bookmarks.length')==6
  assert shell.evaluate('state.history.length')==6
  assert not errors,errors
  print('PASS actual window sizes 1366×768, 1440×900, 1920×1080, 900×640 (expanded/collapsed); real themes and all seven washes; stable per-tab headline and profile reload; history groups/unknown legacy dates; data; extension icon/toggle/popup; real blocker setting; About versions; no renderer errors.',flush=True)
finally:
 proc.terminate()
 try:proc.wait(5)
 except:proc.kill()
