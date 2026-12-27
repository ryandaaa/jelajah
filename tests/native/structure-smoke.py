"""Actual Electron smoke on local fixtures, no external websites or account data."""
import argparse
import http.server
import json
import os
import subprocess
import tempfile
import threading
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument("--stage", type=Path, default=ROOT / "stage/opt/jelajah")
parser.add_argument("--label", default="layout")
parser.add_argument("--guest", action="store_true", help="Also exercise real loopback website guests")
parser.add_argument("--display", action="store_true", help="Use the current display rather than Ozone headless")
args = parser.parse_args()
STAGE = args.stage.resolve()
OUT = ROOT / ".build"
OUT.mkdir(exist_ok=True)
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data = ("<!doctype html><title>Local fixture " + self.path + "</title><h1>Local fixture</h1>"
                "<p>Only a loopback HTTP page.</p>").encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def log_message(self, *args):
        pass
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"
metrics = {}
errors = []
pump = None
def wait(fn, timeout=20):
    deadline = time.monotonic() + timeout
    last = None
    while time.monotonic() < deadline:
        try:
            value = fn()
            if value:
                return value
        except Exception as exc:
            last = exc
        if pump is None:
            time.sleep(.1)
        else:
            pump()  # Dispatch CDP target events while polling for newly opened pages.
    raise AssertionError(f"condition timed out: {last}")
with tempfile.TemporaryDirectory(prefix="jelajah-structure-smoke-") as base:
    env = dict(os.environ, HOME=base, XDG_CONFIG_HOME=base+"/config", XDG_CACHE_HOME=base+"/cache", XDG_DATA_HOME=base+"/data")
    with (OUT / (args.label+"-electron.log")).open("w") as log:
        proc = subprocess.Popen([str(STAGE/"electron"), "--disable-setuid-sandbox", "--disable-gpu", *( [] if args.display else ["--ozone-platform=headless"] ),
                                 "--jelajah-isolated-test", "--remote-debugging-port=9445"], env=env, stdout=log, stderr=subprocess.STDOUT)
        try:
            wait(lambda: urllib.request.urlopen("http://127.0.0.1:9445/json/version", timeout=.5).read(), 35)
            with sync_playwright() as pw:
                browser = pw.chromium.connect_over_cdp("http://127.0.0.1:9445")
                def dispatch_targets():
                    pages = [p for c in browser.contexts for p in c.pages if not p.is_closed()]
                    if pages:
                        pages[0].wait_for_timeout(100)
                    else:
                        time.sleep(.1)
                pump = dispatch_targets
                def page(url):
                    return next((p for c in browser.contexts for p in c.pages if p.url==url), None)
                shell = wait(lambda: next((p for c in browser.contexts for p in c.pages if p.url.endswith("chrome.html")), None))
                shell.on("pageerror", lambda e: errors.append(str(e)))
                shell.wait_for_selector("#main-address", timeout=20000)
                print("Shell ready", shell.url, flush=True)
                ev = shell.evaluate
                font = ev("async()=>{await Promise.all([400,500,600,700].map(w=>document.fonts.load(w+' 16px Onest')));return [...document.fonts].filter(f=>f.family==='Onest').map(f=>[f.weight,f.status])}")
                assert len(font)==4 and all(f[1]=="loaded" for f in font),font
                metrics["fonts"] = font
                for kind in ("home","settings","history","library","downloads","tasks","extensions","passwords","guide","journal","mountain"):
                    ev("(kind)=>openInternal(kind)", kind)
                    wait(lambda: ev("current().kind") == kind)
                    shell.wait_for_timeout(250)
                    metrics[kind] = ev("""()=>{const p=document.querySelector('#page'),h=p.querySelector('h1, h2');return {
                        kind:current().kind, tag:h?.tagName||null, heading:h?.textContent?.slice(0,100)||null,
                        page: [p.clientWidth,p.clientHeight,getComputedStyle(p).backgroundColor],
                        bodyFont:getComputedStyle(document.body).fontFamily,
                        boxes:[...p.querySelectorAll('.bento-card,.utility-page,.home-layout')].slice(0,8).map(x=>[Math.round(x.getBoundingClientRect().width),Math.round(x.getBoundingClientRect().height)]),
                        imgs:[...p.querySelectorAll('img')].map(x=>[x.complete,x.naturalWidth,x.naturalHeight])}}""")
                    print("PASS local page",kind,flush=True)
                ev("openInternal('settings')")
                shell.screenshot(path=str(OUT/(args.label+"-settings.png")))
                ev("openInternal('home')")
                ev("openPalette()")
                overlay = wait(lambda: next((p for c in browser.contexts for p in c.pages if p.url.endswith("overlay.html")),None))
                wait(lambda: overlay.locator(".command-card").count())
                metrics["palette"] = overlay.locator(".command-card").count()
                ev("closePalette()")
                print("PASS actual command overlay",flush=True)
                if args.guest:
                    ev("openInternal('settings')")
                    shell.locator('[data-default-page-zoom]').select_option("1.5")
                    (OUT/(args.label+"-metrics.json")).write_text(json.dumps(metrics,indent=2))
                    ev("(url)=>addTab(normalize(url))", origin+"/first")
                    print("first requested",ev("[current().kind,current().url,active().id]"),flush=True)
                    try:
                        first=wait(lambda: page(origin+"/first"))
                    except AssertionError:
                        print("pages", [p.url for c in browser.contexts for p in c.pages], "state",ev("[current().kind,current().url, failedTabs.get(active().id)]"),flush=True)
                        raise
                    first.wait_for_selector("h1")
                    assert first.evaluate("typeof require==='undefined' && typeof process==='undefined' && typeof window.nativeJelajah==='undefined'"), "guest exposed privileged chrome objects"
                    wait(lambda: abs(first.evaluate("devicePixelRatio")-1.5)<.04)
                    first_id=ev("active().id")
                    ev("(url)=>addTab(normalize(url))", origin+"/second")
                    second=wait(lambda: page(origin+"/second"))
                    second.wait_for_selector("h1")
                    assert abs(second.evaluate("devicePixelRatio")-1.5)<.04
                    ev("changeZoom(1)")
                    wait(lambda: abs(second.evaluate("devicePixelRatio")-1.75)<.04)
                    assert abs(first.evaluate("devicePixelRatio")-1.5)<.04
                    ev("(id)=>selectTab(id)",first_id)
                    ev("(url)=>openLinkInSplit(active().id,url)",origin+"/split")
                    split=wait(lambda:page(origin+"/split"))
                    split.wait_for_selector("h1")
                    assert ev("!!liveSplit()")
                    assert abs(split.evaluate("devicePixelRatio")-1.5)<.04
                    metrics["guest"]={"zoom":first.evaluate("devicePixelRatio"),"override":second.evaluate("devicePixelRatio"),"split":split.evaluate("devicePixelRatio")}
                    print("PASS independent real guests, per-tab zoom, Dwindle",flush=True)
                    ev("endSplit();openInternal('home')")
                assert not errors,errors
                (OUT/(args.label+"-metrics.json")).write_text(json.dumps(metrics,indent=2))
                print("PASS source structure native smoke",flush=True)
        finally:
            proc.terminate()
            try: proc.wait(timeout=8)
            except subprocess.TimeoutExpired: proc.kill();proc.wait()
server.shutdown()
