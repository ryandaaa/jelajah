# Source layout

The Electron application remains Beta 44. Reorganization changes neither the profile schema nor the browser's public behavior, installed package name, application identity, Chromium version, or release version.

| Path | Responsibility |
| --- | --- |
| `app/main.cjs` | Electron startup, trusted IPC boundary, window and guest coordination |
| `app/main/desktop` | Native theme/frame, media controls, MPRIS, notifications and window-local shortcuts |
| `app/main/network` | Filter updates, favicon discovery, Chrome Store package validation and site compatibility |
| `app/main/extensions` | Installed extension lifecycle, explicit confirmation, registry access and sandboxed popup |
| `app/main/privacy` | Site permissions, screen sharing, password vault and private process/profile lifecycle |
| `app/main/push` | Opt-in Linux Web Push transport, store and service |
| `app/main/workspace` | Persistent browser sessions, memory saver, downloads, local files and reader tools |
| `app/shared` | Tiling and workspace validation used by both main and renderer |
| `app/renderer` | Trusted browser chrome controller, local page rendering, menus and overlay renderers |
| `app/renderer/shared` | Small renderer helpers and the generated offline Lucide subset |
| `app/styles` | Ordered CSS sections; `chrome.css` is the cascade manifest |
| `app/assets` | Offline Onest fonts, their license, original journal image data and notification cue |
| `app/filters` | Bundled filter lists |
| `tests/unit` | Node tests of policies, services and source/package resource integrity |
| `tests/native` | Actual Electron fixture tests, including X11-specific pointer cases |
| `scripts`, `debian` | Runtime verification, packaging and generated resource tooling |

The installed renderer entrypoints (`chrome.html`, `overlay.html` and related local documents) and trusted preload entrypoints stay explicit at the application root. The main process retains exact sender and main-frame origin checks; website views remain independent sandboxed WebContentsViews. The website preload path is now colocated with its compatibility logic. The trusted local pages allow local font resources, not remote fonts. Font weights are the same bytes previously embedded in the CSS. The journal data URLs retain the prior values verbatim, including the existing malformed first URL; image content is not being repaired or substituted during a source-only cleanup.

The renderer intentionally still uses deferred classic scripts so existing browser-owned state and test-visible globals keep their semantics. Local-page and context-menu declaration groups are separated without moving their state initializers or changing execution order. Avoid introducing circular ownership of the main-process registry, tab state or renderer initialization. Extension, private-window and shortcut services use explicit access to the existing state rather than duplicate copies.

CSS rules include historical overrides. Do not reorder styles without reviewing the cascade: the eight imported sections preserve the old rule order and declarations apart from the font resource paths.

## Verification

From the repository root:

```sh
python scripts/build-platform.py --check-only
node --test tests/unit/*.test.cjs
```

The platform builder checks source recursively, runs unit fixtures, and verifies the pinned runtime and dependencies inside each packaged platform bundle. Linux native regression additionally exercises the extracted package against local synthetic HTTP documents and disposable profiles. It does not visit live user sites or use any real account, extension, keyring or browser profile.

To run native tests on Linux with a virtual desktop, extract a locally built Debian package into a disposable directory, install the native test dependencies into a Python virtual environment and point the tests at that runtime:

```sh
python -m venv .build/native-venv
.build/native-venv/bin/python -m pip install -r tests/native/requirements.txt
mkdir -p .build/native-stage
dpkg-deb -x jelajah_0.1.0~beta44_amd64.deb .build/native-stage
export JELAJAH_TEST_PKG="$PWD/.build/native-stage/opt/jelajah"
xvfb-run -a -s "-screen 0 1920x1080x24" bash -c '
  openbox --sm-disable > .build/openbox.log 2>&1 &
  wm=$!
  trap "kill $wm 2>/dev/null || true" EXIT
  sleep 1
  .build/native-venv/bin/python tests/native/structure-smoke.py --stage "$JELAJAH_TEST_PKG" --display --guest
  .build/native-venv/bin/python tests/native/zoom-native-test.py
  .build/native-venv/bin/python tests/native/hover-close-native-test.py
  .build/native-venv/bin/python tests/native/private-native-test.py --display
'
```

Requires Xvfb, Xauth, Openbox, the documented Electron runtime libraries and libXtst. On Ubuntu runners that restrict unprivileged user namespaces, CI temporarily loads an AppArmor profile for the exact extracted Electron test binary, as described by [Chromium](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md), and removes it after the fixture. It does not disable the Chromium sandbox, alter global kernel settings, or change the installed application. Omit `--display` to use Ozone headless when a virtual desktop is unavailable. Passing `--guest` additionally validates real loopback guests, isolation, per-tab zoom and Dwindle. The private-window fixture also supports headless runs and checks actual child processes, normal/private storage isolation, and cleanup after two successive private launches. Headless results cannot substitute for X11 pointer or physical Wayland display testing. The isolated remote-debugging flag is for fixture tests only, never normal browsing.
