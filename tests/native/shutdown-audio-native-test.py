"""Actual native media teardown. All audio is a synthetic diagnostic, not music."""
import ctypes,re,math, struct, tempfile, pathlib, threading, http.server, urllib.request, subprocess, time, os, wave, io, json
from playwright.sync_api import sync_playwright, Error
root=pathlib.Path(__file__).resolve().parents[2]
pkg=pathlib.Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
wav=io.BytesIO()
with wave.open(wav,'wb') as f:
 f.setnchannels(1);f.setsampwidth(2);f.setframerate(8000)
 f.writeframes(b''.join(struct.pack('<h',round(1800*math.sin(2*math.pi*440*i/8000))) for i in range(16000)))
data=wav.getvalue()
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/tone.wav':
   content=data;typ='audio/wav'
  else:
   content=b"""<!doctype html><meta charset="utf-8"><title>Media diagnostic</title><button id="play" onclick="document.querySelector('audio').play(); if(navigator.mediaSession)navigator.mediaSession.metadata=new MediaMetadata({title:'Diagnostic tone',artist:'Local test'})">Play diagnostic audio</button><audio loop src="/tone.wav"></audio><button id="leave" onclick="location.href='/other'">Try navigate</button>"""
   typ='text/html'
  self.send_response(200);self.send_header('Content-Type',typ);self.send_header('Content-Length',len(content));self.end_headers();self.wfile.write(content)
 def log_message(self,*args):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{srv.server_address[1]}'
port=9390
def start(base,log):
 env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
 proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--password-store=basic','--jelajah-isolated-test',f'--remote-debugging-port={port}'],env=env,stdout=log.open('w'),stderr=subprocess.STDOUT)
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('app exited before ready: '+log.read_text()[-2000:])
  try:urllib.request.urlopen(f'http://127.0.0.1:{port}/json/version',timeout=.2).close();return proc
  except:time.sleep(.12)
 raise AssertionError('no CDP')
def close_native_window():
 # Send the exact X11 window-manager close message to the isolated window.
 # No WM is needed in Xvfb; this follows Electron's normal native close path.
 tree=subprocess.check_output(['xwininfo','-root','-tree'],text=True)
 matches=[int(m.group(1),16) for m in re.finditer(r'\s+(0x[0-9a-fA-F]+) "([^"\n]*Jelajah)"',tree)]
 assert matches,tree[-2000:]
 wid=matches[0]
 proto=subprocess.check_output(['xprop','-id',hex(wid),'WM_PROTOCOLS'],text=True)
 assert 'WM_DELETE_WINDOW' in proto,proto
 X=ctypes.CDLL('libX11.so.6')
 X.XOpenDisplay.argtypes=[ctypes.c_char_p];X.XOpenDisplay.restype=ctypes.c_void_p
 X.XInternAtom.argtypes=[ctypes.c_void_p,ctypes.c_char_p,ctypes.c_int];X.XInternAtom.restype=ctypes.c_ulong
 class ClientMessage(ctypes.Structure):
  _fields_=[('type',ctypes.c_int),('serial',ctypes.c_ulong),('send_event',ctypes.c_int),('display',ctypes.c_void_p),('window',ctypes.c_ulong),('message_type',ctypes.c_ulong),('format',ctypes.c_int),('data',ctypes.c_long*5)]
 class Event(ctypes.Union):_fields_=[('xclient',ClientMessage),('pad',ctypes.c_long*24)]
 X.XSendEvent.argtypes=[ctypes.c_void_p,ctypes.c_ulong,ctypes.c_int,ctypes.c_long,ctypes.POINTER(Event)]
 X.XFlush.argtypes=[ctypes.c_void_p];X.XCloseDisplay.argtypes=[ctypes.c_void_p]
 d=X.XOpenDisplay(None);assert d
 e=Event();e.xclient.type=33;e.xclient.display=d;e.xclient.window=wid;e.xclient.message_type=X.XInternAtom(d,b'WM_PROTOCOLS',0);e.xclient.format=32;e.xclient.data[0]=X.XInternAtom(d,b'WM_DELETE_WINDOW',0);e.xclient.data[1]=0
 assert X.XSendEvent(d,wid,0,0,ctypes.byref(e));X.XFlush(d);X.XCloseDisplay(d)
def run(mode,round):
 base=pathlib.Path(tempfile.mkdtemp(prefix='jelajah-shutdown-fixture-'))
 log=root/f'shutdown-{mode}-{round}.log';proc=start(base,log)
 try:
  with sync_playwright() as pw:
   browser=pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}')
   def wait(fn,sec=10):
    for _ in range(int(sec*10)):
     result=fn()
     if result:return result
     pages=[p for c in browser.contexts for p in c.pages if not p.is_closed()]
     if pages:pages[0].wait_for_timeout(100)
     else:time.sleep(.1)
    raise AssertionError('timed out')
   shell=wait(lambda:next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None))
   def add(path):
    url=origin+path
    shell.evaluate('(url)=>addTab(normalize(url))',url)
    p=wait(lambda:next((p for c in browser.contexts for p in c.pages if p.url==url),None))
    p.locator('#play').click();tid=shell.evaluate('active().id')
    wait(lambda:shell.evaluate('(id)=>audioMeta.get(id)?.audible===true',tid))
    wait(lambda:shell.evaluate('(id)=>mediaSessions.some(m=>m.id===id&&m.playing)',tid))
    assert not p.evaluate("document.querySelector('audio').paused")
    return tid,p
   a,p=add('/first')
   if mode=='background':
    b,q=add('/second')
    assert shell.evaluate('(id)=>audioMeta.get(id)?.audible===true',a)
    shell.evaluate('openInternal("settings")');shell.wait_for_timeout(200)
    assert not p.evaluate("document.querySelector('audio').paused")
    assert not q.evaluate("document.querySelector('audio').paused")
   elif mode=='beforeunload':
    p.evaluate("window.addEventListener('beforeunload',e=>{e.preventDefault();e.returnValue=''})")
    # Exercise the browser's actual canceled navigation when the page objects
    # to unloading. If Chromium presents a dialog, explicitly choose Stay.
    def stay(d):
     try:d.dismiss()
     except Error:pass
    p.on('dialog',stay)
    p.locator('#leave').click(no_wait_after=True);p.wait_for_timeout(450)
    assert p.url==origin+'/first',p.url
    assert not p.evaluate("document.querySelector('audio').paused")
    assert shell.evaluate('(id)=>audioMeta.get(id)?.audible===true',a)
    print('PASS local beforeunload cancellation preserved playback',flush=True)
   elif mode=='close-tab':
    shell.evaluate('(id)=>closeTab(id)',a)
    wait(lambda:not shell.evaluate('(id)=>state.tabs.some(t=>t.id===id)',a))
    wait(lambda:not shell.evaluate('(id)=>mediaSessions.some(m=>m.id===id)',a))
    shell.wait_for_timeout(350)
    assert proc.poll() is None
    a,p=add('/reopened')
   print(f'{mode} round {round}: audio was active before close',flush=True)
   close_native_window()
  try:code=proc.wait(timeout=9)
  except subprocess.TimeoutExpired:
   raise AssertionError('browser did not exit after close\n'+log.read_text()[-1800:])
  text=log.read_text()
  assert code==0,(code,text[-2200:])
  assert not any(x in text for x in ['Uncaught Exception','A JavaScript error occurred in the main process','Cannot read properties of undefined','Object has been destroyed']),text[-2200:]
  marker=next(base.rglob('session-marker.json'))
  assert json.loads(marker.read_text())['clean'] is True
  print(f'PASS {mode} round {round}: exit 0; no main-process crash; clean session marker',flush=True)
 finally:
  if proc.poll() is None:
   proc.terminate()
   try:proc.wait(timeout=3)
   except subprocess.TimeoutExpired:proc.kill();proc.wait()
try:
 for mode in os.environ.get('JELAJAH_SHUTDOWN_MODES','active,background,close-tab,beforeunload').split(','):
  for round in range(1,int(os.environ.get('JELAJAH_SHUTDOWN_ROUNDS','2'))+1):run(mode,round)
finally:srv.shutdown()
