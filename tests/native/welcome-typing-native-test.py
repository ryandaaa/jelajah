import os,pathlib,tempfile,subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[2]
pkg=pathlib.Path(os.environ.get("JELAJAH_TEST_PKG",str(root/'stage/opt/jelajah')))
base=pathlib.Path(tempfile.mkdtemp(prefix='jelajah-welcome-test-'));port=9392
env=dict(os.environ,HOME=str(base),XDG_CONFIG_HOME=str(base/'config'),XDG_CACHE_HOME=str(base/'cache'),XDG_DATA_HOME=str(base/'data'))
proc=subprocess.Popen([str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--password-store=basic','--jelajah-isolated-test',f'--remote-debugging-port={port}'],env=env,stdout=(root/'welcome-typing-electron.log').open('w'),stderr=subprocess.STDOUT)
try:
 for _ in range(150):
  if proc.poll() is not None:raise RuntimeError('App exited')
  try:urllib.request.urlopen(f'http://127.0.0.1:{port}/json/version',timeout=.2).close();break
  except:time.sleep(.1)
 with sync_playwright() as pw:
  browser=pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}')
  for _ in range(100):
   shell=next((p for c in browser.contexts for p in c.pages if p.url.endswith('chrome.html')),None)
   if shell:break
   time.sleep(.1)
  assert shell
  shell.emulate_media(reduced_motion='no-preference')
  orig=shell.evaluate('active().id')
  shell.evaluate('addTab()')
  tid=shell.evaluate('active().id')
  title=shell.locator('.welcome-title');typed=shell.locator('.welcome-text')
  full=title.get_attribute('aria-label');assert full
  height=title.bounding_box()['height']
  initial=typed.inner_text();assert len(initial)<len(full),(initial,full)
  shell.wait_for_timeout(300);mid=typed.inner_text();assert len(mid)>len(initial) and len(mid)<len(full),(initial,mid,full)
  assert abs(title.bounding_box()['height']-height)<1
  subprocess.run(['import','-window','root',str(root/'Jelajah-Beta28-Typing.png')],check=True)
  shell.wait_for_function('(full)=>document.querySelector(".welcome-text").textContent===full',arg=full)
  assert abs(title.bounding_box()['height']-height)<1
  assert shell.locator('.welcome-caret').evaluate('e=>getComputedStyle(e).animationName')=='welcome-blink'
  shell.evaluate('(id)=>selectTab(id)',orig);shell.evaluate('(id)=>selectTab(id)',tid)
  assert typed.inner_text()==full and not title.evaluate('e=>e.classList.contains("is-typing")')
  shell.emulate_media(reduced_motion='reduce');shell.evaluate('addTab()')
  assert title.get_attribute('aria-label')==typed.inner_text()
  assert shell.locator('.welcome-caret').evaluate('e=>getComputedStyle(e).animationName')=='none'
  print('PASS per-tab typewriter progress, stable heading height, blinking caret, no retyping, reduced motion',flush=True)
finally:
 proc.terminate()
 try:proc.wait(timeout=5)
 except subprocess.TimeoutExpired:proc.kill();proc.wait()
