"""Actual desktop shell tests on disposable local HTML/image/PDF/media fixtures."""
import os,time,subprocess,threading,http.server,urllib.request,tempfile,json,ctypes,math,struct,wave,io,base64
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
root=Path(__file__).resolve().parents[2];pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
base=Path(tempfile.mkdtemp(prefix='jelajah-beta32-'));(base/'Downloads').mkdir();(base/'config').mkdir();(base/'config'/'user-dirs.dirs').write_text('XDG_DOWNLOAD_DIR="$HOME/Downloads"\n')
art=Image.new('RGB',(100,100),(18,140,215));art.save(base/'art.png');art.save(base/'fixture.pdf','PDF')
html=base/'fixture.html';html.write_text('<!doctype html><meta charset="utf-8"><title>Local HTML</title><h1>Local HTML fixture</h1><script>window.localRan=true;</script>')
b=io.BytesIO()
with wave.open(b,'wb') as w:
 w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b''.join(struct.pack('<h',int(1000*math.sin(2*math.pi*310*i/8000))) for i in range(8000*12)))
audio=b.getvalue();img=(base/'art.png').read_bytes()
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path.startswith('/tone.wav'):payload=audio;mime='audio/wav'
  elif self.path.startswith('/art.png'):payload=img;mime='image/png'
  elif self.path=='/download':payload=b'local sound test';mime='application/octet-stream'
  else:payload=b'''<!doctype html><title>Desktop fixture</title><link rel="icon" href="/art.png"><h1>Desktop fixture</h1><audio id="a" src="/tone.wav" controls loop></audio><button id="play" onclick="document.querySelector('audio').play()">Play fixture</button><a id="dl" href="/download">Download test</a><script>navigator.mediaSession.metadata=new MediaMetadata({title:'Fixture Audio',artist:'Local test',artwork:[{src:location.origin+'/art.png',sizes:'100x100',type:'image/png'}]})</script>''';mime='text/html'
  size=len(payload);r=self.headers.get('Range');code=200;span=None
  if self.path.startswith('/tone.wav') and r and r.startswith('bytes='):
   l,_,h=r[6:].partition('-');start=int(l or 0);end=min(int(h) if h else size-1,size-1);payload=payload[start:end+1];code=206;span=f'bytes {start}-{end}/{size}'
  self.send_response(code);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(payload)))
  if self.path.startswith('/tone.wav'):self.send_header('Accept-Ranges','bytes')
  if span:self.send_header('Content-Range',span)
  if self.path=='/download':self.send_header('Content-Disposition','attachment; filename="fixture-sound.txt"')
  self.end_headers();self.wfile.write(payload)
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_address[1]}/'
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
p=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9378'],env=env,stdout=open(root/'beta32-electron.log','w'),stderr=subprocess.STDOUT)
x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6');x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p;dpy=x11.XOpenDisplay(None);assert dpy
x11.XStringToKeysym.argtypes=[ctypes.c_char_p];x11.XStringToKeysym.restype=ctypes.c_ulong;x11.XKeysymToKeycode.argtypes=[ctypes.c_void_p,ctypes.c_ulong];x11.XKeysymToKeycode.restype=ctypes.c_uint
x11.XFlush.argtypes=[ctypes.c_void_p];xt.XTestFakeKeyEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong];xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong];xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
def code(n):return x11.XKeysymToKeycode(dpy,x11.XStringToKeysym(n.encode()))
def chord(*names):
 keys=[code(n) for n in names]
 for k in keys:xt.XTestFakeKeyEvent(dpy,k,1,0)
 for k in reversed(keys):xt.XTestFakeKeyEvent(dpy,k,0,0)
 x11.XFlush(dpy)
def wait(fn,sec=10):
 for _ in range(sec*10):
  try:
   r=fn()
   if r:return r
  except Exception:pass
  if globals().get('shell'):shell.wait_for_timeout(100)
  else:time.sleep(.1)
 raise AssertionError('condition timed out')
try:
 wait(lambda:urllib.request.urlopen('http://127.0.0.1:9378/json/version',timeout=.3),25)
 with sync_playwright() as pw:
  br=pw.chromium.connect_over_cdp('http://127.0.0.1:9378');shell=wait(lambda:next((p for c in br.contexts for p in c.pages if p.url.endswith('chrome.html')),None));errors=[];shell.on('pageerror',lambda e:errors.append(str(e)));shell.wait_for_selector('#main-address');shell.wait_for_timeout(700)
  def shot(n):subprocess.run(['import','-window','root',str(root/('Jelajah-Beta32-'+n+'.png'))],check=True)
  def view(u):return next((v for c in br.contexts for v in c.pages if v.url==u),None)
  def click_page():
   b=shell.locator('#page').bounding_box();x,y=shell.evaluate('[window.screenX,window.screenY]');xt.XTestFakeMotionEvent(dpy,-1,round(x+b['x']+b['width']*.8),round(y+b['y']+b['height']*.8),0);xt.XTestFakeButtonEvent(dpy,1,1,0);xt.XTestFakeButtonEvent(dpy,1,0,0);x11.XFlush(dpy)
  shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter');shell.wait_for_timeout(700);page=wait(lambda:view(url));page.wait_for_selector('h1');site=shell.evaluate('active().id')
  old=shell.locator('#page').bounding_box();click_page();chord('Control_L','Shift_L','F11');wait(lambda:shell.evaluate('zenMode'))
  new=shell.locator('#page').bounding_box();assert new['width']>old['width']+100 and new['x']<5
  shot('Zen')
  chord('Control_L','l');wait(lambda:shell.evaluate('autoToolbarOpen'));o=wait(lambda:next((p for c in br.contexts for p in c.pages if p.url.endswith('overlay.html')),None));o.wait_for_selector('#auto-address');assert o.locator('#auto-address').input_value()==url
  chord('Escape');shell.wait_for_timeout(200);click_page();chord('Control_L','Shift_L','F11');wait(lambda:not shell.evaluate('zenMode'))
  print('PASS native Zen enter/exit, full width, Ctrl+L transient address',flush=True)
  click_page();chord('F11');shell.wait_for_timeout(500);actual=shell.evaluate('window.nativeJelajah.fullscreenInfo()');print('native F11 actual state',actual,flush=True)
  if actual:chord('F11');wait(lambda:not shell.evaluate('window.nativeJelajah.fullscreenInfo()'));print('PASS native fullscreen and exit',flush=True)
  else:print('LIMITATION: Xvfb has no fullscreen-capable window manager',flush=True)
  # Developer tools are an in-process native window, no new debug listen port.
  shell.evaluate('devTools()');wait(lambda:shell.evaluate('(id)=>window.nativeJelajah.devToolsInfo(id)',site),8);shot('DevTools');shell.evaluate('devTools()');wait(lambda:not shell.evaluate('(id)=>window.nativeJelajah.devToolsInfo(id)',site));print('PASS native DevTools open and close',flush=True)
  shell.evaluate('newBrowserTab()');shell.wait_for_timeout(350)
  cdp=br.contexts[0].new_cdp_session(shell)
  def drop(path):
   data={'items':[],'files':[str(path)],'dragOperationsMask':1}
   for t in ('dragEnter','dragOver','drop'):cdp.send('Input.dispatchDragEvent',{'type':t,'x':80,'y':160,'data':data})
   wait(lambda:shell.evaluate("current().kind==='local-file' && current().title==="+json.dumps(path.name)))
   shell.wait_for_timeout(600);return wait(lambda:view(shell.evaluate('current().url')))
  local=drop(html);local.wait_for_selector('h1');assert local.evaluate('window.localRan') is True;shot('Local-HTML')
  shell.wait_for_timeout(1200)
  for f in base.rglob('session-backup*.json'):
   assert 'fixture.html' not in f.read_text()
  assert shell.evaluate("localStorage.getItem('jelajah.native.v1')===null")
  image=drop(base/'art.png');assert image.evaluate('document.contentType')=='image/png';shot('Local-Image')
  pdf=drop(base/'fixture.pdf');assert pdf.evaluate('document.contentType')=='application/pdf';shell.wait_for_timeout(3000);shot('Local-PDF');pix=Image.open(root/'Jelajah-Beta32-Local-PDF.png').convert('RGB');blue=sum(1 for r,g,b in pix.getdata() if abs(r-18)<20 and abs(g-140)<20 and abs(b-215)<20);print('PDF actual blue pixels',blue,flush=True);assert blue>500,'PDF content not visible'
  print('PASS native file drag HTML, image, PDF accepted; selected paths not persisted',flush=True)
  shell.evaluate('(id)=>selectTab(id)',site);shell.wait_for_timeout(350);page=wait(lambda:view(url));page.locator('#play').click();wait(lambda:shell.evaluate("mediaSessions.some(x=>x.title==='Fixture Audio'&&x.art)"),8)
  m=shell.evaluate("mediaSessions.find(x=>x.title==='Fixture Audio')");im=Image.open(io.BytesIO(base64.b64decode(m['art'].split(',')[1]))).convert('RGB');assert im.getpixel((30,30))==(18,140,215)
  wait(lambda:shell.locator('[data-media-seek]').count()>0);shell.locator('[data-media-action=toggle]').click();wait(lambda:page.evaluate('document.querySelector("audio").paused'));slider=shell.locator('[data-media-seek]');print('media seekable',m['duration'],m['seekable'],page.evaluate('(()=>{const a=document.querySelector("audio");return [Array.from({length:a.seekable.length},(_,i)=>[a.seekable.start(i),a.seekable.end(i)]),a.currentTime]})()'),flush=True);slider.focus();slider.press('Home');shell.wait_for_timeout(350)
  for i in range(4):slider.press('ArrowRight');shell.wait_for_timeout(350);print('seek progress',slider.input_value(),page.evaluate('document.querySelector("audio").currentTime'),flush=True)
  print('seek end',shell.evaluate('mediaSessions.map(({id,position,duration,seekable})=>({id,position,duration,seekable}))'),page.evaluate('document.querySelector("audio").currentTime'),flush=True);wait(lambda:abs(page.evaluate('document.querySelector("audio").currentTime')-4)<1)
  shot('Mini-Player-Art-Seek');print('PASS artwork exact image pixels and native seek from mini player',flush=True)
  shell.evaluate("openDownloads()");shell.wait_for_selector('[data-action=download-sound]');assert shell.evaluate('!state.downloadSound')
  shell.locator('[data-action=download-sound]').click();shell.wait_for_timeout(300);assert shell.evaluate('state.downloadSound&&downloadSoundAudio!==null')
  shell.evaluate("()=>{window.soundPlays=0;downloadSoundAudio.addEventListener('play',()=>window.soundPlays++)}");shell.evaluate("window.nativeJelajah.downloadAsk(false)")
  shell.evaluate('(id)=>selectTab(id)',site);shell.wait_for_timeout(300);page.locator('#dl').click();wait(lambda:shell.evaluate('window.soundPlays>0'),10)
  assert (base/'Downloads'/'fixture-sound.txt').exists()
  print('PASS opt-in local notification sound on real completed download',flush=True)
  shell.evaluate("openInternal('tasks')");shell.wait_for_selector('.tasks-page');wait(lambda:shell.locator(f'.task-open[data-tab="{site}"] img').count()==1);shot('Task-Manager-Favicon');print('PASS task manager uses actual website favicon',flush=True)
  assert not errors,errors
finally:
 p.terminate()
 try:p.wait(timeout=8)
 except:p.kill();p.wait()
 srv.shutdown()
