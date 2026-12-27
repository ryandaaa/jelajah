"""Real Chromium sidebar favicon, CDN SVG, fallback ICO and navigation races."""
import os,time,subprocess,threading,tempfile,http.server,ssl,urllib.request,base64,io
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
root=Path(__file__).resolve().parents[2]
pkg=root/'stage/opt/jelajah'
svg=b'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#22c55e"/></svg>'
img=Image.new('RGBA',(32,32),(240,100,20,255)); b=io.BytesIO();img.save(b,format='ICO');ico=b.getvalue()
hits=[]
with tempfile.TemporaryDirectory(prefix='jelajah-icon-') as profile:
 p=Path(profile); cert=p/'test.crt';key=p/'test.key'
 subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=page.example','-addext','subjectAltName=DNS:page.example,DNS:cdn.example','-keyout',str(key),'-out',str(cert)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
 pub=subprocess.check_output(['openssl','x509','-in',str(cert),'-pubkey','-noout'])
 import hashlib
 pin=base64.b64encode(hashlib.sha256(subprocess.check_output(['openssl','pkey','-pubin','-outform','der'],input=pub)).digest()).decode()
 class H(http.server.BaseHTTPRequestHandler):
  def do_GET(self):
   hits.append((self.headers.get('Host'),self.path,self.headers.get('Cookie'),self.headers.get('Referer')))
   if self.path=='/icon.svg':body=svg;mime='image/svg+xml'
   elif self.path=='/slow.svg':time.sleep(2);body=svg;mime='image/svg+xml'
   elif self.path=='/missing.svg':self.send_error(404);return
   elif self.path=='/favicon.ico':body=ico;mime='application/octet-stream'
   else:
    link={'/cdn':f'<link rel="icon" href="https://cdn.example:{port}/icon.svg">','/bad':'<link rel="icon" href="/missing.svg">','/slow':'<link rel="icon" href="/slow.svg">','/inline':'<link rel="icon" href="data:image/svg+xml;base64,'+base64.b64encode(svg).decode()+'">'}.get(self.path,'')
    body=('<!doctype html><title>Icon '+self.path+'</title>'+link+'<h1>Icon fixture</h1>').encode();mime='text/html'
   self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(body)));self.end_headers()
   try:self.wfile.write(body)
   except (BrokenPipeError,ConnectionResetError):pass
  def log_message(self,*a):pass
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(cert,key);server.socket=ctx.wrap_socket(server.socket,server_side=True);threading.Thread(target=server.serve_forever,daemon=True).start();port=server.server_address[1]
 env=dict(os.environ,HOME=profile,XDG_CONFIG_HOME=profile+'/config',XDG_CACHE_HOME=profile+'/cache',XDG_DATA_HOME=profile+'/data')
 proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9397','--no-proxy-server','--host-resolver-rules=MAP page.example 127.0.0.1, MAP cdn.example 127.0.0.1','--ignore-certificate-errors-spki-list='+pin],env=env,stdout=open(root/'favicon-native.log','w'),stderr=subprocess.STDOUT)
 try:
  for _ in range(150):
   if proc.poll() is not None:raise RuntimeError('App exited')
   try:urllib.request.urlopen('http://127.0.0.1:9397/json/version',timeout=.3).close();break
   except:time.sleep(.2)
  else:raise RuntimeError('No debugger')
  with sync_playwright() as pw:
   browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9397')
   shell=next(p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html'));shell.wait_for_selector('#main-address')
   def nav(path):
    url=f'https://page.example:{port}'+path
    shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter')
    shell.wait_for_function('(u)=>current().url===u && current().title==="Icon "+new URL(u).pathname',arg=url,timeout=15000)
   def icon(color):
    for _ in range(150):
     raw=shell.evaluate('current().favicon||null')
     if raw:
      i=Image.open(io.BytesIO(base64.b64decode(raw.split(',')[1]))).convert('RGB')
      if i.getpixel((12,12))==color:
       assert shell.locator('#sidebar [data-tab="'+shell.evaluate('active().id')+'"] .tab-icon img').get_attribute('src')==raw
       return
     shell.wait_for_timeout(100)
    raise AssertionError(('wrong or missing icon',shell.evaluate('current()'),hits))
   nav('/cdn');icon((34,197,94));print('CDN SVG sidebar OK',flush=True)
   nav('/bad');icon((240,100,20));print('broken icon falls back to root ICO',flush=True)
   nav('/inline');icon((34,197,94));print('inline SVG sidebar OK',flush=True)
   nav('/plain');icon((240,100,20));print('no declaration falls back to root ICO',flush=True)
   nav('/slow');nav('/plain2');icon((240,100,20));shell.wait_for_timeout(2600);icon((240,100,20));print('stale navigation icon ignored',flush=True)
   assert any('cdn.example' in h and path=='/icon.svg' and cookie is None and referer is None for h,path,cookie,referer in hits),hits
   print('PASS actual shell and sidebar, credentialless CDN, SVG, ICO, fallback and race',flush=True)
 finally:
  proc.terminate()
  try:proc.wait(5)
  except:proc.kill()
  server.shutdown()
