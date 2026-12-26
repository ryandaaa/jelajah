<div align="center">
  <img src="debian/usr/share/icons/hicolor/scalable/apps/jelajah.svg" width="72" alt="Jelajah icon" />
  <h1>Jelajah</h1>
  <p><b>A browser. It browses.</b></p>
  <p>A quiet, local-first desktop browser with an Arc-inspired sidebar and a little bit of Dwindle.</p>
  <p>
    <a href="https://github.com/ryandaaa/jelajah/actions/workflows/build-desktop.yml"><img src="https://github.com/ryandaaa/jelajah/actions/workflows/build-desktop.yml/badge.svg" alt="Desktop builds" /></a>
    <br />
    <sub>Beta 44 · Electron 45.8.2 · Chromium</sub>
  </p>
  <p>
    <a href="#download"><b>Download</b></a> ·
    <a href="#features"><b>Features</b></a> ·
    <a href="#build-from-source"><b>Build</b></a> ·
    <a href="#privacy-and-limitations"><b>Limitations</b></a>
  </p>
  <img src="docs/images/home.png" width="100%" alt="Jelajah New Tab in the Lavender canvas with sample local bookmarks and recently opened sites" />
  <sub>Actual app screenshot with disposable example data.</sub>
</div>

<br />

<h2 id="features">Just the browser.</h2>

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>01 / Make room</h3>
      An unobtrusive vertical tab rail, local workspaces, pinned tabs, a command palette, and a sidebar that expands when needed. Reorder, rename, multi-select and safely close or merge duplicate tabs. Zen mode removes the browser chrome; F11 enables fullscreen. Ctrl+Tab opens the recent-tab switcher. Default website zoom is independent of interface scale.
    </td>
    <td width="50%" valign="top">
      <h3>02 / Split any way</h3>
      Dwindle-inspired recursive tiling with independent Chromium views. Drag a website tab from the regular or hover sidebar toward a pane, then resize its ghost divider. Temporarily focus one tile and restore the layout with Ctrl+Shift+M.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>03 / Keep it local</h3>
      Bookmarks, history, preferences and open workspaces stay on the device. No account, cloud sync or telemetry is built in. Separate private windows use memory-only browsing sessions.
    </td>
    <td valign="top">
      <h3>04 / Less noise</h3>
      EasyList and EasyPrivacy network filtering, per-site controls, optional YouTube-specific filtering and an opt-in memory saver, site-data clearing and a local renderer task manager.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>05 / Familiar essentials</h3>
      Find in page, downloads, tab mute, MRU switching, zoom, local session recovery, keyboard shortcuts and workspace backups. Custom search engines, clean URL copying, reader mode, local PDF and pane capture, optional picture-in-picture, date-filtered history, locally dropped HTML/PDF/images, and developer tools.
    </td>
    <td valign="top">
      <h3>06 / A little personality</h3>
      Onest typography, local Lucide icons, light and dark canvas washes, a typed new-tab welcome with blinking caret, a reactive dot grid, and copy that refuses to be too serious. Media artwork, seekable playback progress and an optional download sound.
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%"><img src="docs/images/settings.png" alt="Full-width Settings in dark mode" width="100%" /><br /><sub>Settings · full-width bento</sub></td>
    <td width="50%"><img src="docs/images/bookmarks.png" alt="Bookmarks with a full-width search field below the heading" width="100%" /><br /><sub>Bookmarks · search and masonry</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/history.png" alt="History with sample visits and a site filter" width="100%" /><br /><sub>History · local site filtering</sub></td>
    <td><img src="docs/images/navigation.png" alt="Real Chromium web content with back and forward controls on the sidebar" width="100%" /><br /><sub>Native web view · sidebar navigation</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/private.png" alt="Separate private browsing window, with a plain title and local privacy explanation" width="100%" /><br /><sub>Private browsing · isolated session</sub></td>
    <td><img src="docs/images/tasks.png" alt="Task manager with website and local file icons, approximate renderer memory and mini-player" width="100%" /><br /><sub>Task manager · local renderer controls</sub></td>
  </tr>
</table>

<h2 id="download">Download</h2>

<p>Open the latest successful <a href="https://github.com/ryandaaa/jelajah/actions/workflows/build-desktop.yml">Bundle desktop workflow run</a> and select the artifact for your platform. These are experimental CI builds, not automatically published releases.</p>
<table>
  <thead><tr><th>Platform</th><th>Artifact</th><th>How to use</th></tr></thead>
  <tbody>
    <tr><td>Debian / Ubuntu x64</td><td>DEB</td><td>Install with <code>sudo apt install ./jelajah_…_amd64.deb</code>.</td></tr>
    <tr><td>Fedora x64</td><td>RPM (unsigned)</td><td>Install with <code>sudo dnf install ./jelajah-…x86_64.rpm</code>.</td></tr>
    <tr><td>Linux x64</td><td>AppImage</td><td>Run <code>chmod +x Jelajah-…x86_64.AppImage</code>, then execute it. Requires compatible system libraries and unprivileged user namespaces; sandboxing remains enabled.</td></tr>
    <tr><td>Windows x64</td><td>Portable ZIP</td><td>Extract the folder; launch <code>Jelajah.exe</code>. No code-signing certificate.</td></tr>
    <tr><td>macOS Apple Silicon / Intel</td><td>App ZIP</td><td>Extract <code>Jelajah.app</code>. Ad-hoc signed, not Developer ID signed or notarized.</td></tr>
  </tbody>
</table>
<h3>Verify before installing</h3>
<p>From Beta 41, successful main-branch builds include GitHub-backed signed build provenance for the individual packages and SHA-256 manifests. Use a recent <a href="https://cli.github.com/">GitHub CLI</a> and verify the actual downloaded file, not just its ZIP container:</p>

```sh
gh attestation verify './jelajah_0.1.0~beta44_amd64.deb' \
  --repo ryandaaa/jelajah \
  --signer-workflow ryandaaa/jelajah/.github/workflows/build-desktop.yml \
  --source-ref refs/heads/main --deny-self-hosted-runners
```

<p>Replace the filename with your package. Add <code>--source-digest COMMIT_SHA</code> to require a particular source revision. A successful check binds those exact bytes to the repository's CI identity; it is not an OS code-signing certificate, notarization, an APT repository signature, or a guarantee that the software has no vulnerabilities. Do not install if verification fails. See <a href="docs/BUILD-VERIFICATION.md">build verification</a>.</p>
<p><sub>Every artifact contains a SHA-256 checksum. Debian is the primary tested desktop. RPM, AppImage, Windows and macOS packages remain experimental until tested interactively on their target systems.</sub></p>

<h2 id="build-from-source">Build from source</h2>

<p>Requires Node.js 24, Python 3.12+ (CI pins 3.14.11), npm, and the matching native OS runner. Linux additionally needs <code>curl</code>, <code>unzip</code>, <code>dpkg-deb</code>, <code>rpm</code> (including rpmbuild), <code>rpm2cpio</code>, <code>cpio</code>, and <code>desktop-file-utils</code>.</p>

<pre><code>git clone https://github.com/ryandaaa/jelajah.git
cd jelajah
python scripts/build-platform.py</code></pre>

<p>The build script selects the native host, verifies the pinned official Electron archive, runs unit tests and syntax checks, installs locked production dependencies, validates the packaged binary, and writes the platform artifact to <code>dist/</code>.</p>

<details>
  <summary><b>Explicit targets and local checks</b></summary>
  <pre><code>python scripts/build-platform.py --target linux-x64
python scripts/build-platform.py --target win32-x64
python scripts/build-platform.py --target darwin-arm64
python scripts/build-platform.py --target darwin-x64
python scripts/build-platform.py --check-only</code></pre>
  <p>Run each target on its corresponding native host. For only the Debian package: <code>./build-deb.sh</code>.</p>
</details>

<p>On Linux Wayland, Jelajah uses Electron Window Controls Overlay and keeps a dedicated draggable title strip; X11 and other operating systems retain their window frames. If a compositor does not expose the controls, Jelajah shows a local Close window button. To override detection, launch with <code>--jelajah-window-frame=native</code> or <code>--jelajah-window-frame=client</code>.</p>

<h2>Keyboard essentials</h2>

<table>
  <tr><td><kbd>Ctrl</kbd> + <kbd>L</kbd></td><td>Focus address</td><td><kbd>Ctrl</kbd> + <kbd>K</kbd></td><td>Command palette</td></tr>
  <tr><td><kbd>Ctrl</kbd> + <kbd>T</kbd></td><td>New tab</td><td><kbd>Ctrl</kbd> + <kbd>W</kbd></td><td>Close tab</td></tr>
  <tr><td><kbd>Ctrl</kbd> + <kbd>Tab</kbd></td><td>MRU switch</td><td><kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd></td><td>Restore closed tab</td></tr>
  <tr><td><kbd>Alt</kbd> + <kbd>←</kbd> / <kbd>→</kbd></td><td>Back / forward</td><td><kbd>Ctrl</kbd> + <kbd>F</kbd></td><td>Find in page</td></tr>
  <tr><td><kbd>Ctrl</kbd> + <kbd>J</kbd></td><td>Downloads</td><td><kbd>Ctrl</kbd> + <kbd>+</kbd> / <kbd>-</kbd></td><td>Website zoom</td></tr>
</table>
<p><sub>Use the platform's Command modifier where applicable on macOS.</sub></p>

<h2 id="privacy-and-limitations">Privacy &amp; limitations</h2>
<ul>
  <li>Profile data stays local; workspace exports do not include passwords or cookies.</li>
  <li>The password vault remains experimental and Linux-only. It requires a supported unlocked OS keyring and fails closed if unavailable.</li>
  <li>Experimental Linux Web Push is off by default, requires an unlocked OS keyring and uses Mozilla Autopush while Jelajah is running. <a href="docs/WEB-PUSH.md">Setup, protocol, privacy and limitations</a>.</li>
  <li>Chrome extensions have partial Electron compatibility; DNR and Widevine are not supported by the stock runtime.</li>
  <li>Private windows isolate local session data, but do not provide anonymity; downloads remain on disk. Automatic browser security updates and full browser sync are not implemented.</li>
  <li>This is an experimental personal browser, not independently security-audited. See <a href="SECURITY-REVIEW.md">the implementation review</a>.</li>
</ul>

<details>
  <summary><b>Development history and third-party credits</b></summary>
  <p><a href="docs/DEVELOPMENT-HISTORY.md">Detailed beta changelog and test notes</a> · <a href="debian/usr/share/doc/jelajah/THIRD_PARTY_NOTICES">Third-party notices and upstream licenses</a>.</p>
  <p>Design references: <a href="https://github.com/ryandaaa/gotion-native">Gotion Native</a> and <a href="https://github.com/ryandaaa/taste">TASTE.md</a>. Runtime and third-party assets retain their upstream licenses. No project-level license has been declared yet.</p>
</details>

<br />
<div align="center"><sub>Built to browse. Not to become an ecosystem.</sub></div>
