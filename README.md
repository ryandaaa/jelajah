<div align="center">
  <img src="debian/usr/share/icons/hicolor/scalable/apps/jelajah.svg" width="76" alt="Jelajah icon" />
  <h1>Jelajah</h1>
  <p><strong>A browser. It browses.</strong></p>
  <p>A local-first desktop browser with room for the web.</p>
  <p><sub>Beta 44 &nbsp; | &nbsp; Electron 45.8.2 / Chromium</sub></p>
  <p><a href="#download"><strong>Download</strong></a> &nbsp;&nbsp; <a href="#features">Features</a> &nbsp;&nbsp; <a href="#build-from-source">Build</a> &nbsp;&nbsp; <a href="#privacy-and-limitations">Limits</a></p>
  <img src="docs/images/home.png" width="100%" alt="Jelajah New Tab with the Lavender canvas, local bookmarks and recently visited sites" />
  <sub>Actual app screenshot with disposable example data.</sub>
</div>

## The browser, without the clutter

Jelajah combines an Arc-inspired vertical sidebar with Dwindle-inspired split panes, a local profile, and a quiet browsing interface.

<h2 id="features">Features</h2>

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Room for the web</h3>
      A collapsible vertical sidebar with workspaces, pinned tabs, multi-select, recent-tab switching and a command palette. Zen mode and fullscreen put the page first.
    </td>
    <td width="50%" valign="top">
      <h3>Split the way you work</h3>
      Recursive tiling with independent Chromium views, draggable dividers and temporary single-pane focus. Drag tabs from the regular or hover sidebar.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Local by default</h3>
      History, bookmarks, preferences and open workspaces stay on your device. No account or cloud sync. Private windows use isolated, memory-only sessions.
    </td>
    <td valign="top">
      <h3>Less noise</h3>
      EasyList and EasyPrivacy network filtering, optional YouTube-specific filtering, an opt-in memory saver and a local renderer task manager.
    </td>
  </tr>
</table>

- Find in page, downloads, reader mode, local PDF and pane capture, picture-in-picture, session recovery and workspace backups.
- Custom search engines, clean URL copying, tab rename and multi-select, keyboard shortcuts, per-site zoom and independent UI scale.
- Onest typography, local Lucide icons, light/dark canvas washes, and a new-tab page that refuses to take itself too seriously.

<table>
  <tr>
    <td width="50%"><img src="docs/images/settings.png" alt="Full-width settings in dark mode" width="100%" /><br /><sub>Settings</sub></td>
    <td width="50%"><img src="docs/images/navigation.png" alt="Chromium web content with sidebar navigation" width="100%" /><br /><sub>Sidebar navigation</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/bookmarks.png" alt="Local bookmarks" width="100%" /><br /><sub>Bookmarks</sub></td>
    <td width="50%"><img src="docs/images/tasks.png" alt="Local renderer task manager" width="100%" /><br /><sub>Task manager</sub></td>
  </tr>
</table>

[More screenshots](docs/images) and the [development history](docs/DEVELOPMENT-HISTORY.md) are available in the repository.

<h2 id="download">Download</h2>

<p>Open the latest successful <a href="https://github.com/ryandaaa/jelajah/actions/workflows/build-desktop.yml">Bundle desktop workflow run</a> and select the artifact for your platform. These are experimental CI builds, not published GitHub Releases. Workflow artifacts are retained for 14 days and may require GitHub sign-in.</p>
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

<p>Source is separated into main-process services, shared browser policy, trusted renderer code, ordered styles, and local assets. Unit fixtures live in <code>tests/unit/</code>; actual Electron fixture regressions live in <code>tests/native/</code>. See <a href="docs/SOURCE-LAYOUT.md">source layout and testing</a> before changing a browser boundary.</p>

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

## Credits

Jelajah uses Electron and Chromium, Ghostery's adblocker, EasyList, EasyPrivacy, Onest, Lucide and yauzl. See the bundled [third-party notices and upstream licenses](debian/usr/share/doc/jelajah/THIRD_PARTY_NOTICES). Design references: [Gotion Native](https://github.com/ryandaaa/gotion-native) and [TASTE.md](https://github.com/ryandaaa/taste). No project-level license has been declared.

## Rumpun Suite

Jelajah is part of an independent family of desktop applications with [Nada](https://github.com/ryandaaa/nada), [Tonton](https://github.com/ryandaaa/tonton) and [Baca](https://github.com/ryandaaa/baca).
