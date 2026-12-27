"""Real getDisplayMedia from an isolated local HTTPS page on a virtual display."""
import ctypes,http.server,os,ssl,subprocess,tempfile,threading,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
port=9433
x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6')
x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
x11.XStringToKeysym.argtypes=[ctypes.c_char_p];x11.XStringToKeysym.restype=ctypes.c_ulong
x11.XKeysymToKeycode.argtypes=[ctypes.c_void_p,ctypes.c_ulong];x11.XKeysymToKeycode.restype=ctypes.c_ubyte
x11.XFlush.argtypes=[ctypes.c_void_p];xt.XTestFakeKeyEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeMotionEvent.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_ulong]
xt.XTestFakeButtonEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
d=x11.XOpenDisplay(None);assert d
def key(name):
    k=x11.XKeysymToKeycode(d,x11.XStringToKeysym(name.encode()));assert k
    xt.XTestFakeKeyEvent(d,k,1,0);xt.XTestFakeKeyEvent(d,k,0,0);x11.XFlush(d);time.sleep(.15)
def accept():key('Tab');key('Return');time.sleep(.75)
def ready(fn,seconds=15):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        try:
            if (v:=fn()):return v
        except Exception:pass
        time.sleep(.15)
    raise AssertionError('condition did not resolve')
class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body=b"""<html><title>Local display capture fixture</title><body><button id='go'>Share display</button><script>window.result='idle';document.getElementById('go').onclick=async()=>{window.result='pending';try{const s=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});window.stream=s;window.result=s.getVideoTracks()[0]?.readyState||'no-video'}catch(e){window.result=e.name+': '+e.message}}</script></body></html>"""
        self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(body)
    def log_message(self,*args):pass
with tempfile.TemporaryDirectory(prefix='jelajah-screen-') as base,sync_playwright() as pw:
    home=Path(base);db=home/'.pki/nssdb';db.mkdir(parents=True)
    def cmd(*args):subprocess.run(args,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    cmd('openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(home/'ca.key'),'-out',str(home/'ca.pem'),'-days','1','-subj','/CN=Isolated Jelajah Test CA','-addext','basicConstraints=critical,CA:TRUE')
    cmd('openssl','req','-newkey','rsa:2048','-nodes','-keyout',str(home/'leaf.key'),'-out',str(home/'leaf.csr'),'-subj','/CN=localhost')
    (home/'ext').write_text('subjectAltName=DNS:localhost\nbasicConstraints=critical,CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n')
    cmd('openssl','x509','-req','-in',str(home/'leaf.csr'),'-CA',str(home/'ca.pem'),'-CAkey',str(home/'ca.key'),'-CAcreateserial','-out',str(home/'leaf.pem'),'-days','1','-extfile',str(home/'ext'))
    cmd('certutil','-N','--empty-password','-d','sql:'+str(db));cmd('certutil','-A','-d','sql:'+str(db),'-n','isolated test CA','-t','C,,','-i',str(home/'ca.pem'))
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Fixture);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(home/'leaf.pem',home/'leaf.key');server.socket=ctx.wrap_socket(server.socket,server_side=True);threading.Thread(target=server.serve_forever,daemon=True).start();url=f'https://localhost:{server.server_port}/'
    env=dict(os.environ,HOME=base,XDG_CONFIG_HOME=base+'/config',XDG_CACHE_HOME=base+'/cache',XDG_DATA_HOME=base+'/data')
    p=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test',f'--remote-debugging-port={port}',url],env=env,stdout=open(root/'screen-share-electron.log','w'),stderr=subprocess.STDOUT)
    try:
        ready(lambda:urllib.request.urlopen(f'http://127.0.0.1:{port}/json/version',timeout=.4).status==200)
        b=pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}')
        shell=ready(lambda:next((p for c in b.contexts for p in c.pages if p.url.endswith('chrome.html')),None));shell.wait_for_selector('#main-address');shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter');page=ready(lambda:next((p for c in b.contexts for p in c.pages if p.url==url),None))
        page.wait_for_selector('#go');assert page.evaluate('isSecureContext')
        def click_share():
            r=page.locator('#go').bounding_box();xy=page.evaluate('[screenX,screenY]');print('guest origin',xy,r,flush=True)
            page.locator('#go').click();time.sleep(.5)
        click_share();key('Escape')
        ready(lambda:page.evaluate("window.result.startsWith('NotAllowedError')"),8)
        print('PASS explicit Cancel denies real getDisplayMedia.',flush=True)
        click_share();accept()
        time.sleep(1.5)
        subprocess.run(['import','-window','root',str(root/'.build/screen-picker.png')],check=False)
        accept()
        result=ready(lambda:page.evaluate("window.result==='pending'?false:window.result"),12)
        print('Actual capture result:',result,flush=True)
        assert result=='live',result
        assert page.evaluate("window.stream.getAudioTracks().length===0")
        page.evaluate("window.stream.getTracks().forEach(t=>t.stop())")
        print('PASS actual video frame source granted after both confirmations, no audio.',flush=True)
    finally:
        if p.poll() is None:p.terminate();p.wait(timeout=10)
