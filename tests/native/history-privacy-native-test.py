"""Disposable native profile: remove a history row, recover from a crash, clear all."""
import ctypes
import http.server
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import time
import urllib.request
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[2]
pkg=Path(os.environ.get('JELAJAH_TEST_PKG',str(root/'stage/opt/jelajah')))
class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body=f'<html><title>Fixture {self.path}</title><h1>{self.path}</h1></html>'.encode()
        self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(body)
    def log_message(self,*args): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Fixture)
threading.Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
port=9431
def ready(fn,seconds=15):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        try:
            if (v:=fn()):return v
        except Exception:pass
        time.sleep(.15)
    raise AssertionError('condition did not resolve')

with tempfile.TemporaryDirectory(prefix='jelajah-history-') as base, sync_playwright() as pw:
    home=Path(base);env=dict(os.environ,HOME=base,XDG_CONFIG_HOME=base+'/config',XDG_CACHE_HOME=base+'/cache',XDG_DATA_HOME=base+'/data')
    (home/'config').mkdir()
    args=[str(pkg/'electron'),'--disable-setuid-sandbox','--disable-gpu','--jelajah-isolated-test',f'--remote-debugging-port={port}']
    def launch():
        p=subprocess.Popen(args,env=env,stdout=open(root/'history-privacy-electron.log','a'),stderr=subprocess.STDOUT)
        try:
            ready(lambda: urllib.request.urlopen(f'http://127.0.0.1:{port}/json/version',timeout=.4).status==200)
            b=pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}')
            shell=ready(lambda:next((p for c in b.contexts for p in c.pages if p.url.endswith('chrome.html')),None))
            shell.wait_for_selector('#main-address');return p,b,shell
        except Exception:p.kill();p.wait();raise
    p,b,shell=launch()
    try:
        for label in ('erase','keep'):
            field=shell.locator('#main-address');field.fill(origin+'/'+label);field.press('Enter')
            ready(lambda:shell.evaluate('current().url')==origin+'/'+label)
            ready(lambda:next((q for c in b.contexts for q in c.pages if q.url==origin+'/'+label),None))
            shell.wait_for_timeout(500)
        shell.evaluate("openInternal('history')")
        ready(lambda:shell.locator('.history-row').count()==2)
        shell.wait_for_timeout(1200)
        primary=ready(lambda:next(home.rglob('session-backup.json'),None))
        previous=primary.with_name('session-backup.previous.json')
        def entries(path):return [v['url'] for v in json.loads(path.read_text())['history']]
        assert origin+'/erase' in entries(primary) and origin+'/keep' in entries(primary)
        old=primary.read_text()
        # Actual remove row control, not a direct store invocation.
        row=shell.locator('.history-row').filter(has_text='Fixture /erase')
        row.locator('[data-remove]').click()
        assert origin+'/erase' not in entries(primary) and origin+'/erase' not in entries(previous)
        assert origin+'/keep' in entries(primary) and origin+'/keep' in entries(previous)
        assert shell.locator('.history-row').count()==1
        assert shell.evaluate("localStorage.getItem('jelajah.native.v1')===null")
        print('PASS History row deletion commits both snapshots immediately.',flush=True)
        # Simulate a leftover legacy renderer copy, and primary corruption.
        shell.evaluate("(old)=>localStorage.setItem('jelajah.native.v1',old)",old)
        shell.wait_for_timeout(300)
        p.kill();p.wait()
        primary.write_text('corrupt')
        p,b,shell=launch()
        ready(lambda:shell.locator('.history-row').count()==1)
        assert shell.evaluate('state.history.map(x=>x.url)')==[origin+'/keep']
        assert shell.evaluate("localStorage.getItem('jelajah.native.v1')===null")
        print('PASS forced crash/corrupt primary: removed row did not resurrect.',flush=True)
        # A real clear-all button and the native confirmation. XTest uses a
        # private virtual display only, never a user desktop.
        x11=ctypes.CDLL('libX11.so.6');xt=ctypes.CDLL('libXtst.so.6')
        x11.XOpenDisplay.argtypes=[ctypes.c_char_p];x11.XOpenDisplay.restype=ctypes.c_void_p
        x11.XStringToKeysym.argtypes=[ctypes.c_char_p];x11.XStringToKeysym.restype=ctypes.c_ulong
        x11.XKeysymToKeycode.argtypes=[ctypes.c_void_p,ctypes.c_ulong];x11.XKeysymToKeycode.restype=ctypes.c_ubyte
        x11.XFlush.argtypes=[ctypes.c_void_p];xt.XTestFakeKeyEvent.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_int,ctypes.c_ulong]
        d=x11.XOpenDisplay(None);assert d
        def press(key):
            k=x11.XKeysymToKeycode(d,x11.XStringToKeysym(key.encode()));assert k
            xt.XTestFakeKeyEvent(d,k,1,0);xt.XTestFakeKeyEvent(d,k,0,0);x11.XFlush(d);time.sleep(.15)
        shell.locator('[data-action=history-clear-all]').click()
        time.sleep(.8);press('Tab');press('Return')
        ready(lambda:shell.evaluate('state.history.length===0'),5)
        assert entries(primary)==[] and entries(previous)==[]
        print('PASS clear-all via native confirmation; both history copies empty.',flush=True)
    finally:
        if p.poll() is None:p.terminate();p.wait(timeout=10)
