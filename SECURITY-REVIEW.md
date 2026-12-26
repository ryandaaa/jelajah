# Beta 25 security & privacy review

This is a limited implementation review and regression test, not a security
audit, certification, or guarantee of Chromium/Chrome security parity.

- Runtime pinned to official Electron 45.8.2 (Chromium 156.0.8078.159).
  The source build verifies the published archive hash. This was the current
  stable version at the time of this build (25 December 2026); keep it patched.
  See https://releases.electronjs.org/?channel=stable and
  https://www.electronjs.org/docs/latest/tutorial/security.
- Website WebContents are sandboxed with context isolation, no Node integration,
  no webview tag, web security enabled, and insecure content disabled. Browser
  chrome IPC checks the sender and exact main-frame file URL. The dedicated
  overlay accepts a bounded interface payload. Remote website inputs are not
  trusted application instructions.
- Site permissions are separately persisted for exact HTTPS origins; unknown
  permissions and cross-origin web frames are denied. Camera and microphone
  decisions are separate. The user chooses allow, block or not now. Device
  access, notification delivery and real desktop prompts remain hardware/OS
  compatibility tests. Reset is not revocation of an already-open capture stream;
  reload that site to end its current session.
- The experimental local vault uses AES-256-GCM and Electron safeStorage to wrap
  its key; on Linux it requires a supported secret-service/keyring and refuses
  basic_text. Controlled tests verify authenticated encryption, failure-closed
  behavior, exact-origin isolated fill, ambiguous-form rejection and no automatic
  submission. Actual GNOME Keyring unlock/save/relaunch was unavailable in the
  build environment. Test with disposable credentials before importing any
  real passwords. Never share the exported CSV or vault file.
- Workspace backups are local JSON, limited to workspace names, current tab
  URLs, titles, pin/zoom/mute state and split structure. They omit passwords,
  cookies, extensions, history and sessions. URLs can contain personal query
  parameters or tokens; inspect before sharing. Crash backups additionally
  contain browser session state and browsing history under the local profile;
  these are not encrypted. They are not cloud backup or sync.
- Filter refresh is user initiated, downloads only the two fixed official
  EasyList/EasyPrivacy HTTPS endpoints without cookies, validates length and
  syntax, parses the replacement and caches a checksum. Failures keep the old
  filter engine. The local checksum detects corruption; HTTPS is the origin
  authentication, not a separately signed filter distribution. See
  https://easylist.to/pages/about.html.
- Memory saver defaults OFF. Visible, active, pinned, audio/media, downloading,
  loading, and detected unsaved forms are excluded. The top-level DOM probe
  conservatively skips embedded media and editable/complex pages but cannot
  detect every type of SPA state; use with care.
- Extensions are partial Electron compatibility, not full Chrome extension
  compatibility; declarativeNetRequest, Widevine and automatic extension updates
  are not supported. User-initiated desktop notification and MPRIS integration
  are best-effort. There is no auto-updater, telemetry, cloud account or sync.
- Desktop URL association is registered but Jelajah does not set itself as
  default. Single-instance lock is used in normal launches. The isolated
  test-only switch requires an explicit remote-debugging port; do not launch
  that way for regular browsing.

## Beta 31 follow-up: privacy boundaries

Private windows use distinct in-memory Electron partitions and separate
process-level temporary directories. The regular profile is not reused.
Private browsing does not hide activity from websites, the network, OS-level
monitoring, or deliberate downloads. Normal exit removes temporary runtime
metadata; abrupt crashes may leave process metadata, not a recoverable
Jelajah private browsing session. Cookie clearing uses Electron's documented
registrable-domain scope, with explicit confirmation. This is an implementation
review, not an independent security audit.

## Beta 32 follow-up: local file viewer

Only user-dropped files on trusted browser chrome are accepted. An ephemeral
random origin serves the exact selected HTML/PDF/image from an isolated
in-memory session; normal website cookies and permissions are unavailable,
other file paths cannot be requested, and HTTP(S)/file network requests are
blocked in that viewer. File entries are sanitized out of saved session data.
This is not a general arbitrary-file browser. Native DevTools are only opened
on explicit user commands; production does not enable a remote debug port.

## Beta 38 — experimental Web Push

Opt-in regular Linux profile only. Scope-bound subscriptions, existing website notification permission and encrypted local keyring storage. The internal debugger has no exposed listener in normal launches; native notifications use the originating worker identity. The external Mozilla service receives connection and channel metadata. This is an experimental compatibility layer, not audited or full browser Push API parity. See [Web Push details](docs/WEB-PUSH.md).

## Beta 41 — external audit remediation

- Updated yauzl 3.2.0 to 3.2.1 for [CVE-2026-31988](https://github.com/advisories/GHSA-gmq8-994r-jv83). The locked npm production graph is audited at build time.
- Explicit history removal and all-history clearing commit both recovery copies synchronously. Ordinary rotation filters the older snapshot against current history; migration repairs previous history when the primary is readable. The legacy renderer localStorage session is migrated then removed; it cannot supersede the new authoritative store even if the primary is corrupt. Metadata-only updates cannot recreate a removed history row. Open tabs, tab navigation stacks, recently closed tabs, bookmarks and site data are intentionally kept, and revisiting a site can create a new row. This is logical deletion, not forensic erasure of filesystem blocks or Chromium database journals, OS backups, or external traces.
- Main-branch packages now receive keyless GitHub/Sigstore provenance with a dedicated job and verification against the exact repository/workflow/commit. Pull requests do not issue provenance. Platform signing and notarization remain separate, and the hosted runner/OS packages are not hermetically pinned. See [verification](docs/BUILD-VERIFICATION.md).

## Beta 42 — workspace backup integrity

The workspace exporter and importer now share the browser's 40-workspace,
300-tab and 16 MiB transfer limits. Export validates the representation the
importer will accept before offering to save it; the effective tab count
includes the fallback home tab for empty workspaces. Reserved prototype
property names, duplicate case-insensitive workspace names, invalid URLs,
over-capacity and oversized transfers are rejected. Import can add an entire
backup without truncation, or explicitly restore by replacing open workspace
layouts after a second native confirmation. The replacement keeps the user's
history, bookmarks, downloads, site data and vault; unsaved page changes and
recently closed tabs are not retained. There is no automatic destructive
replacement. The workspace file does not include history/cookies/passwords,
extension pages or local file paths.

### Display capture

Electron 45 exposes screen/window capture as a separate permission, not
camera or microphone. Exact active HTTPS top-level origin only; every
request requires a native per-request approval, not a saved Allow setting.
For modern getDisplayMedia, a fresh matching frame consent and user gesture
are required and the user explicitly selects the source (on Linux PipeWire
the desktop portal may perform the first selection). Only video is granted
by this picker. Legacy desktop getUserMedia constraints share the same
Electron permission identifier and bypass the modern source picker, so the
initial warning explicitly identifies that limitation and asks for one-time
consent. No unprompted screen/audio access is granted. No source list or
thumbnails are exposed to websites. Stop sharing through the website/OS or
close the tab. Wayland compatibility requires a working PipeWire/portal
backend, and is device-tested separately.
