import os,time,subprocess,tempfile,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
base=Path(tempfile.mkdtemp(prefix='jelajah-dot-grid-'))
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test','--remote-debugging-port=9378'],env=env,stdout=open(root/'dot-grid-electron.log','w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen('http://127.0.0.1:9378/json/version',timeout=.3).close();break
  except:time.sleep(.2)
 else:raise RuntimeError('No debugger')
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9378')
  for _ in range(100):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.15)
  assert shell
  errors=[];shell.on('pageerror',lambda e:errors.append(str(e)))
  shell.locator('.home-dot-grid').wait_for()
  # Fixture-only test profile. Theme and canvas behavior stay entirely local.
  shell.evaluate("""()=>{state.theme='dark';document.documentElement.dataset.theme='dark';state.wash='plain';applyWash();state.toolbarAutoHide=true;state.history=[
  {kind:'external',url:'https://example.com/design',title:'Designing a quieter web'},
  {kind:'external',url:'https://example.org/notes',title:'Notes on the open web'},
  {kind:'external',url:'https://example.net/layout',title:'An interesting thing about layout'}];render(true)}""")
  shell.wait_for_timeout(400)
  box=shell.locator('.home-dot-grid').bounding_box()
  assert box['width']>500 and box['height']>400
  assert shell.evaluate("getComputedStyle(document.querySelector('.home-dot-grid')).pointerEvents")=='none'
  assert shell.evaluate("getComputedStyle(document.querySelector('.pinned-trigger .tab-icon svg')).strokeWidth")=='2.05px'
  data=lambda:shell.locator('.home-dot-grid').evaluate('n=>n.toDataURL()')
  shell.mouse.move(15,20);shell.wait_for_timeout(800);baseline=data()
  # Record paint count after first mount to prove no animation loop while idle.
  shell.evaluate("""()=>{window.dotPaints=0;let f=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...a){if(this.canvas.classList.contains('home-dot-grid'))window.dotPaints++;return f.apply(this,a)}}""")
  x=box['x']+box['width']*.78;y=box['y']+box['height']*.86
  shell.mouse.move(x,y);shell.wait_for_timeout(850)
  active=data();assert active!=baseline,'cursor must change the field'
  assert shell.evaluate('dotPaints')>0
  n=shell.evaluate('dotPaints');shell.wait_for_timeout(650);assert shell.evaluate('dotPaints')==n,'paint loop must stop while cursor is still'
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta16-Dot-Grid-Dark.png')],check=True)
  shell.mouse.move(15,20);shell.wait_for_timeout(850);assert data()==baseline,'field must return to original state'
  shell.emulate_media(reduced_motion='reduce');shell.wait_for_timeout(250);reduced=data();n=shell.evaluate('dotPaints');shell.mouse.move(x,y);shell.wait_for_timeout(600);assert data()==reduced and shell.evaluate('dotPaints')==n
  shell.emulate_media(reduced_motion='no-preference')
  shell.evaluate("""()=>{state.theme='light';document.documentElement.dataset.theme='light';state.wash='lavender';applyWash();render(false)}""");shell.wait_for_timeout(300)
  light=data();assert light!=baseline
  shell.mouse.move(15,20);shell.wait_for_timeout(100);shell.mouse.move(x,y);shell.wait_for_timeout(700)
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta16-Dot-Grid-Light.png')],check=True)
  shell.locator('#sidebar [data-action=settings]').click();shell.wait_for_timeout(400)
  assert shell.locator('.home-dot-grid').count()==0
  n=shell.evaluate('dotPaints');shell.mouse.move(x+40,y+30);shell.wait_for_timeout(400);assert shell.evaluate('dotPaints')==n
  shell.locator('#sidebar [data-action=new]').click();shell.wait_for_timeout(400)
  assert shell.locator('.home-dot-grid').count()==1
  assert not errors,errors
  print('PASS cursor-deformed dot field, idle stops painting, leave restores, reduced motion static, light/dark wash, pinned icon weight, lifecycle cleanup',flush=True)
finally:
 proc.terminate()
 try:proc.wait(timeout=8)
 except:proc.kill();proc.wait()
