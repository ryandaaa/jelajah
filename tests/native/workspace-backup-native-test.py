"""Native restore confirmation + real IPC and persisted state; only file chooser is fixture-stubbed."""
import ctypes,json,os,shutil,subprocess,tempfile,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
port=9432
x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6')
x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
x11.XStringToKeysym.argtypes=[ctypes.c_char_p];x11.XStringToKeysym.restype=ctypes.c_ulong
x11.XKeysymToKeycode.argtypes=[ctypes.c_void_p,ctypes.c_ulong];x11.XKeysymToKeycode.restype=ctypes.c_ubyte
x11.XFlush.argtypes=[ctypes.c_void_p];xt.XTestFakeKeyEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
d=x11.XOpenDisplay(None);assert d
def key(name,down=True,up=True):
    k=x11.XKeysymToKeycode(d,x11.XStringToKeysym(name.encode()));assert k,name
    if down:xt.XTestFakeKeyEvent(d,k,1,0)
    if up:xt.XTestFakeKeyEvent(d,k,0,0)
    x11.XFlush(d);time.sleep(.08)
def answer():key('Tab');key('Return');time.sleep(1)
def ready(fn,seconds=15):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        try:
            if (v:=fn()):return v
        except Exception:pass
        time.sleep(.15)
    raise AssertionError('condition did not resolve')
def backup(n,spaces):
    return {'format':'jelajah-workspaces','version':1,'spaces':[{'name':f'Fixture {i}','tabs':[{'id':f'tab{j}','entry':{'kind':'home','url':'jelajah://home','title':'New tab'},'pinned':False} for j in range(i,n,spaces)],'activeId':f'tab{i}','split':None} for i in range(spaces)]}
with tempfile.TemporaryDirectory(prefix='jelajahwb-') as base, sync_playwright() as pw:
    home=Path(base);env=dict(os.environ,HOME=base,XDG_CONFIG_HOME=base+'/config',XDG_CACHE_HOME=base+'/cache',XDG_DATA_HOME=base+'/data')
    (home/'config').mkdir()
    small=home/'small.json';small.write_text(json.dumps(backup(101,1)))
    full=home/'full.json';full.write_text(json.dumps(backup(300,40)))
    # The cloud Xvfb has no usable GTK file-chooser focus. Stub only the
    # OS file chooser in a PRIVATE disposable copy, keeping native warning
    # dialogs, actual IPC file parsing and the production renderer intact.
    # Do not ship this fixture as the application.
    staged=home/'runtime';staged.mkdir()
    for pth in pkg.iterdir():
        if pth.name=='electron':
            try: os.link(pth,staged/pth.name)
            except OSError:shutil.copy2(pth,staged/pth.name)
        elif pth.name!='resources':(staged/pth.name).symlink_to(pth.resolve(),target_is_directory=pth.is_dir())
    (staged/'resources').mkdir()
    shutil.copytree((pkg/'resources/app').resolve(),staged/'resources/app')
    selection=home/'selection.txt'
    main=staged/'resources/app/main.cjs'
    text=main.read_text();needle="app.setName('Jelajah');"
    text=text.replace(needle,"dialog.showOpenDialog=async()=>({canceled:false,filePaths:[require('node:fs').readFileSync(process.env.JELAJAH_TEST_WORKSPACE_SELECTION,'utf8')]});"+needle,1)
    main.write_text(text);env['JELAJAH_TEST_WORKSPACE_SELECTION']=str(selection)
    args=[str(staged/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test',f'--remote-debugging-port={port}']
    p=subprocess.Popen(args,env=env,stdout=open(root/'workspace-backup-electron.log','w'),stderr=subprocess.STDOUT)
    try:
        ready(lambda:urllib.request.urlopen(f'http://127.0.0.1:{port}/json/version',timeout=.4).status==200)
        b=pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}')
        shell=ready(lambda:next((p for c in b.contexts for p in c.pages if p.url.endswith('chrome.html')),None))
        shell.wait_for_selector('#main-address')
        def chooser(path):
            shell.evaluate("openInternal('settings')")
            selection.write_text(str(path))
            shell.locator('[data-action=workspace-import]').click();time.sleep(.8)
        chooser(small);answer()
        ready(lambda:shell.evaluate('state.tabs.length===103 && state.spaces.length===3'),10)
        print('PASS actual Settings import: 101-tab workspace added in full.',flush=True)
        before=shell.evaluate('state.tabs.length')
        chooser(full);answer();key('Escape');time.sleep(.6)
        assert shell.evaluate('state.tabs.length')==before
        print('PASS replace confirmation cancellation retains all prior workspaces.',flush=True)
        chooser(full);answer();answer()
        ready(lambda:shell.evaluate('state.tabs.length===300 && state.spaces.length===40'),10)
        stateFile=ready(lambda:next(home.rglob('session-backup.json'),None))
        restored=json.loads(stateFile.read_text())
        assert len(restored['tabs'])==300 and len(restored['spaces'])==40
        assert shell.evaluate("state.spaces.every(s=>s.startsWith('Fixture '))")
        print('PASS full restore: 300 tabs, 40 workspaces, no silent truncation.',flush=True)
    finally:
        if p.poll() is None:p.terminate();p.wait(timeout=10)
