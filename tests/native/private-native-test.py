"""Verify private browsing process, storage isolation, and profile cleanup."""
import argparse
import http.server
import os
import socket
import subprocess
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import Error, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument("--display", action="store_true", help="Use the current display instead of Ozone headless")
args = parser.parse_args()
PACKAGE = Path(os.environ.get("JELAJAH_TEST_PKG", str(ROOT / "stage/opt/jelajah"))).resolve()
OUT = ROOT / ".build"
OUT.mkdir(exist_ok=True)


class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = b"<!doctype html><title>Private fixture</title><h1>Private fixture</h1>"
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def debug_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def debug_url(port):
    return f"http://127.0.0.1:{port}"


def debugger_ready(port):
    try:
        with urllib.request.urlopen(debug_url(port) + "/json/version", timeout=.5) as response:
            return bool(response.read())
    except OSError:
        return False


def wait(predicate, description, pump=None, seconds=30):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        value = predicate()
        if value:
            return value
        if pump is None:
            time.sleep(.1)
        else:
            pump()
    raise AssertionError(f"Timed out: {description}")


def pages(browser):
    return [page for context in browser.contexts for page in context.pages if not page.is_closed()]


def pump(browser):
    active = pages(browser)
    if active:
        try:
            active[0].wait_for_timeout(100)
        except Error:
            if not active[0].is_closed():
                raise
    else:
        time.sleep(.1)


def find_shell(browser):
    shell = wait(lambda: next((page for page in pages(browser) if page.url.endswith("chrome.html")), None),
                 "browser shell", lambda: pump(browser))
    shell.wait_for_selector("#main-address")
    return shell


def fixture_page(browser, shell, url):
    address = shell.locator("#main-address")
    address.fill(url)
    address.press("Enter")
    page = wait(lambda: next((page for page in pages(browser) if page.url == url), None),
                "loopback guest", lambda: pump(browser))
    page.wait_for_selector("h1")
    return page


def storage(page):
    return page.evaluate("()=>[document.cookie,localStorage.getItem('test-marker')]")


def set_storage(page, value):
    page.evaluate("(value)=>{document.cookie='marker='+value;localStorage.setItem('test-marker',value)}", value)


def close_window(shell):
    # Schedule the trusted close action after evaluate returns; closing the
    # target before its response reaches CDP would be a test-side race.
    shell.evaluate("()=>{setTimeout(()=>nativeJelajah.closeWindow(),50);return true}")


def run(origin):
    normal_port, private_port = debug_port(), debug_port()
    while private_port == normal_port:
        private_port = debug_port()
    with tempfile.TemporaryDirectory(prefix="jelajah-private-fixture-") as base:
        tmp = Path(base) / "temp"
        tmp.mkdir()
        env = dict(os.environ, HOME=base, XDG_CONFIG_HOME=base + "/config", XDG_CACHE_HOME=base + "/cache",
                   XDG_DATA_HOME=base + "/data", TMPDIR=str(tmp), JELAJAH_TEST_PRIVATE_PORT=str(private_port))
        launch = [str(PACKAGE / "electron"), "--disable-setuid-sandbox", "--disable-gpu",
                  *([] if args.display else ["--ozone-platform=headless"]),
                  "--jelajah-isolated-test", f"--remote-debugging-port={normal_port}"]
        with (OUT / "private-native.log").open("w") as log, sync_playwright() as pw:
            process = subprocess.Popen(launch, env=env, stdout=log, stderr=subprocess.STDOUT)
            private_shell = None
            try:
                wait(lambda: debugger_ready(normal_port), "normal process")
                normal_browser = pw.chromium.connect_over_cdp(debug_url(normal_port))
                normal_shell = find_shell(normal_browser)
                assert not normal_shell.evaluate("nativeJelajah.privateMode()")
                normal = fixture_page(normal_browser, normal_shell, origin + "/normal")
                set_storage(normal, "normal")
                assert storage(normal) == ["marker=normal", "normal"]
                assert normal_shell.evaluate("state.history.length>0")

                previous_roots = set()
                for suffix in ("/private-one", "/private-two"):
                    assert normal_shell.evaluate("nativeJelajah.newPrivateWindow()")["ok"]
                    wait(lambda: debugger_ready(private_port), "private process")
                    child = pw.chromium.connect_over_cdp(debug_url(private_port))
                    private_shell = find_shell(child)
                    private_shell.wait_for_selector(".private-home")
                    assert private_shell.locator(".private-home-card > svg").count() == 0
                    assert private_shell.evaluate("nativeJelajah.privateMode() && state.space==='Private'")
                    assert private_shell.evaluate("nativeJelajah.sessionRead()") is None
                    assert private_shell.evaluate("localStorage.getItem('jelajah.native.v1')") is None
                    assert not private_shell.evaluate("nativeJelajah.passwordStatus()").get("available")
                    assert private_shell.evaluate("nativeJelajah.extensions()") == []
                    if not previous_roots:
                        private_shell.screenshot(path=str(OUT / "private-home.png"))
                    guest = fixture_page(child, private_shell, origin + suffix)
                    assert storage(guest) == ["", None], storage(guest)
                    assert private_shell.evaluate("state.history.length") == 0
                    set_storage(guest, "private")
                    assert storage(guest) == ["marker=private", "private"]
                    assert storage(normal) == ["marker=normal", "normal"]
                    private_root = wait(lambda: next(iter(tmp.glob("jelajah-private-*")), None), "temporary profile")
                    assert private_root not in previous_roots, "private profile was reused"
                    for name in ("session-backup.json", "downloads.json", "password-vault.enc", "jelajah-settings.json"):
                        assert not (private_root / name).exists(), f"Persisted private record: {name}"
                    previous_roots.add(private_root)
                    close_window(private_shell)
                    wait(lambda: not child.is_connected(), "private process disconnect",
                         lambda: pump(normal_browser), seconds=20)
                    wait(lambda: not private_root.exists(), "private profile cleanup", seconds=35)
                    private_shell = None
                    print("PASS isolated child, private state, profile removed:", suffix, flush=True)

                assert storage(normal) == ["marker=normal", "normal"]
                close_window(normal_shell)
                process.wait(15)
                print("PASS private close/reopen and normal state unaffected", flush=True)
            finally:
                if private_shell is not None and not private_shell.is_closed():
                    try:
                        close_window(private_shell)
                    except Error:
                        pass
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(8)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Fixture)
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    run(f"http://127.0.0.1:{server.server_port}")
finally:
    server.shutdown()
    server.server_close()
