import os,time,subprocess,threading,ssl,http.server,urllib.request,tempfile,json
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
base=Path(tempfile.mkdtemp(prefix='jelajah-fill-dummy-'));db=base/'.pki/nssdb';db.mkdir(parents=True)
# Generate and trust a CA solely inside the temporary test NSS database.
subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(base/'ca.key'),'-out',str(base/'ca.pem'),'-days','1','-subj','/CN=Jelajah Dummy Test CA','-addext','basicConstraints=critical,CA:TRUE'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
subprocess.run(['openssl','req','-newkey','rsa:2048','-nodes','-keyout',str(base/'leaf.key'),'-out',str(base/'leaf.csr'),'-subj','/CN=localhost'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
(base/'ext').write_text('subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n')
subprocess.run(['openssl','x509','-req','-in',str(base/'leaf.csr'),'-CA',str(base/'ca.pem'),'-CAkey',str(base/'ca.key'),'-CAcreateserial','-out',str(base/'leaf.pem'),'-days','1','-extfile',str(base/'ext')],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
subprocess.run(['certutil','-N','--empty-password','-d','sql:'+str(db)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
subprocess.run(['certutil','-A','-d','sql:'+str(db),'-n','Jelajah dummy CA','-t','C,,','-i',str(base/'ca.pem')],check=True)
html=b'<!doctype html><title>Dummy login fixture</title><form method="post"><input name="email" type="email" autocomplete="username"><input name="password" type="password" autocomplete="current-password"><button>Submit</button></form>'
posts=[]
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self):self.send_response(200);self.end_headers();self.wfile.write(html)
 def do_POST(self):posts.append(self.path);self.send_response(200);self.end_headers()
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(base/'leaf.pem',base/'leaf.key');srv.socket=ctx.wrap_socket(srv.socket,server_side=True);threading.Thread(target=srv.serve_forever,daemon=True).start()
origin=f'https://localhost:{srv.server_address[1]}';url=origin+'/'
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--password-store=basic','--jelajah-isolated-test','--remote-debugging-port=9384'],env=env,stdout=open(root/'password-fill-electron.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(120):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9384/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9384')
  for _ in range(100):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.1)
  shell.locator('#main-address').fill(url);shell.locator('#main-address').press('Enter')
  for _ in range(50):
   page=next((p for c in browser.contexts for p in c.pages if p.url==url),None)
   if page and page.locator('input[name=password]').count():break
   shell.wait_for_timeout(120)
  else:raise AssertionError('HTTPS fixture not loaded with isolated CA')
  cdp=page.context.new_cdp_session(page);tree=cdp.send('Page.getFrameTree');world=cdp.send('Page.createIsolatedWorld',{'frameId':tree['frameTree']['frame']['id'],'worldName':'jelajah-password-isolated-test'})['executionContextId']
  def fill(expected):
   code=subprocess.check_output(['node','-e','process.stdout.write(require(process.argv[1]).source(process.argv[2],"dummy@example.test","dummy-only-secret"))',str(pkg/'resources/app/main/privacy/password-fill.cjs'),expected],text=True)
   return cdp.send('Runtime.evaluate',{'expression':code,'contextId':world,'returnByValue':True})['result']['value']
  assert fill('https://wrong.example.test') is False
  assert not page.locator('input[name=password]').input_value()
  page.evaluate("document.querySelector('form').action='https://wrong.example.test/login'")
  assert fill(origin) is False
  assert not page.locator('input[name=password]').input_value()
  page.evaluate("document.querySelector('form').action=location.href")
  assert fill(origin) is True
  assert page.locator('input[name=email]').input_value()=='dummy@example.test'
  assert page.locator('input[name=password]').input_value()=='dummy-only-secret'
  assert not posts,'never auto-submit'
  page.evaluate("document.querySelector('input[type=password]').value='';const n=document.createElement('input');n.type='password';document.querySelector('form').append(n)")
  assert fill(origin) is False
  assert not page.locator('input[name=password]').input_value()
  print('PASS actual isolated HTTPS DOM fill, exact origin, same-origin form, ambiguous form refusal, no automatic submit',flush=True)
finally:
 proc.terminate()
 try:proc.wait(timeout=8)
 except:proc.kill();proc.wait()
 srv.shutdown()
