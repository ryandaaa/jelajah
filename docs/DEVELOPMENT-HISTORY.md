# Jelajah

> Historical test paths below refer to the named beta revisions. For the current directory layout and commands, see [SOURCE-LAYOUT.md](SOURCE-LAYOUT.md).

A local-first, experimental Chromium-based desktop browser for Linux, with
an Arc-inspired sidebar, Dwindle-style split panes, local workspaces, themes,
bookmarks, history, downloads, and network filtering. No cloud accounts,
analytics, or synchronization. Full Chrome extension and DRM compatibility
are not guaranteed. Incognito sessions are not implemented yet.

**Current build: Beta 27** — full-width utility pages and stacked search,
sidebar navigation controls, and safe shutdown during background playback.
This is an experimental browser, not a security-audited daily-driver.
See SECURITY-REVIEW.md and the existing build/test notes below.


Editable release source; production source, filter snapshots and npm
lockfile from this beta. No node_modules, vendor binaries, profiles, or credentials.

Build on Debian 13 amd64: install Node/npm, curl, unzip and dpkg-dev, then
run ./build-deb.sh. The script downloads the pinned official Electron archive,
verifies SHA-256, installs locked npm dependencies without lifecycle scripts,
and creates a Debian package. The script is syntax-checked; rebuilding may
change timestamps and package hash. Native tests use a controlled local HTTP
server; native_test.py expects an extracted .deb in stage and an existing Xvfb
Display (requires Playwright Python package and ImageMagick import).

Beta 2 preserves Beta 1 browser data and adds UI animations, hovering overlay,
favicons, local autocomplete, per-tab zoom, non-destructive built-in tab
navigation, signed CRX3 import. Extension API coverage remains limited.
Direct Chrome Web Store import fetches only an official Google endpoint,
checks developer and production publisher proofs and exact extension ID,
safely extracts a bounded archive, then asks for permission. Does not emulate
unsupported Chrome DNR APIs. No automatic extension updates. No user
credentials or accounts required for the import path. Real system/network
behavior still requires testing on the user's Debian PC.

Experimental browser, not security reviewed or a sensitive daily driver.

Beta 3: official Store redirects use Node Fetch so the 30x Location is
available for explicit validation. Electron runtime downloaded and verified
uBlock Origin Lite from the real official CDN; test-only consent was simulated,
not production. Unsupported DNR APIs remain unsupported. Collapsed rail and
hover panel use exactly matching tab and footer centers, autocomplete retains
the original popup while typing and dismisses on native page focus, and the
loading track follows real loading events. The title bar shows a playful phrase
only for longer loads, with no artificial delay. Native QA uses X11/XTest for
outside clicks (libX11 and libXtst) and a controlled delayed HTTP response.

Beta 4: all browser-owned UI, accessible control names, menus, built-in
pages, installer dialogs, errors, and loading messages are English. The
Jelajah name and profile stay unchanged; legacy built-in labels and default
Work space migrate without deleting history, bookmarks, tabs, or settings.
External website and extension languages are independently controlled by
their providers.

Beta 5: neutral Bento cards and responsive Masonry grids for browser-owned
pages. Canvas washes use color stops and hues from Ryanda's gotion-native
internal/app/wash.go (bd24d2727d7d17ac3872b37aa41289237b1ab7c5). Six colored
options plus Plain persist in local browser state and support light and dark
mode; external pages are isolated and unaffected. New installs have empty
history and bookmarks, no fictional sample data; existing records are not
deleted. External website card touches the top and bottom of the window,
with only a reserved 2px native-loading track. All previous Beta 4 fixes
remain, including signed Store packages and the DNR limitation.

## Beta 6 – Professional interface. Unprofessional thoughts.

Approved open-canvas home: two neutral surfaces on the left, chronological
recent sites directly on the right canvas; no redundant destination shortcuts.
A local curated pool of 97 headlines (general, self-aware developer humor,
and eligible local time / tab count jokes) is sampled once per home tab and
stored with its tab. No external API, inference, browsing contents, or telemetry
is consulted. History groups newly visited sites by their real visit dates;
legacy records with unknown dates are explicitly labeled, never fabricated.
Bookmarks retain intrinsic-height masonry. Settings group appearance and
privacy/navigation; extension management starts with installed items. About
reads actual runtime versions via trusted IPC. Extension compatibility warnings
and permissions are unchanged. Native ad blocking remains EasyList/EasyPrivacy
network filtering; uBlock Origin Lite's DNR API is not supported.

Run `node --test personality.test.cjs` for local selection tests. Extract the
built package into `stage`, then run `native_test.py` and `visual_test.py` on
an Xvfb display at least 1920x1080 (Playwright, X11, XTest, xwininfo,
ImageMagick). Visual fixtures are confined to temporary test profiles and
not shipped as actual browser records. The test-only launch flags are not
used in the installed browser.

## Beta 7 — Experimental Aggressive YouTube blocking

Enabled by default if the existing master blocker is enabled. Settings →
Privacy has an independent toggle. Disable Aggressive mode or the master
blocker to remove active local hooks and stop additional network filtering.
Reload YouTube/YT Music tabs after any change for clean initial player data.

- Existing EasyList/EasyPrivacy network filtering is preserved. Additional
  narrow ad endpoint/domain blocking is restricted to YouTube top-level web
  pages. It does not block googlevideo.com or the YouTube player API.
- A bundled sandboxed, context-isolated preload invokes Electron's
  `contextBridge.executeInMainWorld` before the site's inline scripts. The
  module prunes known ad fields from player-shaped JSON, actual player endpoint
  JSON/XHR and early initial player response; unrelated JSON is left alone.
  No external scripts, remote payloads, telemetry, Node or arbitrary IPC are
  exposed to sites. No certificate validation or webSecurity changes.
- A site-scoped fallback observes ad state in the actual video player, clicks
  available skip controls, otherwise mutes/accelerates/seeks seekable ad
  segments. It restores the previous mute/rate when the ad exits, or on
  disable; normal content is not intentionally altered. This is not a claim
  of guaranteed ad-free playback. Server-side ad insertion or player updates
  can defeat these techniques; disable the experimental toggle if needed.
- This is original local code informed by the following public references,
  not a bundled copy of those extensions or their runtime configuration:
  n2ynzero/YouTube-Desktop-App (MIT), anto0102/Emy (MIT),
  MartinBraquet/youtube-adblock (Unlicense), pear-devs/pear-desktop PR #4690
  (open proposal). Official Electron context isolation/contextBridge docs:
  https://www.electronjs.org/docs/latest/api/context-bridge/
  https://www.electronjs.org/docs/latest/tutorial/context-isolation
  `executeInMainWorld` is experimental; verified in the pinned runtime.

Validation: `node --test youtube-guard.test.cjs`; `youtube_native_test.py`
uses a loopback HTTPS fixture containing synthetic player JSON and a simulated
video element, with test-only hostname mapping and a pinned local certificate
public key. This checks true document-start injection, request blocking, normal
playback state restoration, actual switches, lookalike/non-YouTube isolation
and absence of privileged globals. No live YouTube ad or actual media was
requested; real platform compatibility requires owner testing. Run existing
native_test.py for previous browser regressions. Test CLI flags are not in
the installed browser.

## Beta 8 — Spotify desktop compatibility (experimental)

This is a compatibility and diagnosis release, not an ad-free Spotify
implementation. The known stable Beta 7 engine (Electron 45.8.2 /
Chromium 156.0.8078.159), YouTube guard, profile, and normal browser
behavior are preserved. Spotify's getapp/mobile fallback motivated a
desktop Chromium user-agent only on https://open.spotify.com; it is derived
from the actual Chromium major version. Ordinary sites and lookalikes keep the
original Jelajah user-agent, including navigation and redirect tests. No
falsified media capabilities, DRM bypass, sign-in or premium tier bypass.

Settings → Navigation → Spotify desktop compatibility can be disabled.
Reload Spotify after toggling. The protected-media permission is restricted
to managed top-level content exactly at https://open.spotify.com when this
setting is enabled; it does not grant camera/microphone or other permissions.
"Check protected playback" queries standard EME support in an open Spotify
tab. It does not create media keys, request a license, fetch media, or play.
On the packaged stock runtime, a secure local fixture got NotSupportedError
from the Widevine capability query. A different official licensed
Widevine-capable Electron distribution/CDM may be necessary for full Spotify
playback. Beta 8 does not bundle or install a CDM, and live Spotify playback
remains unverified. Do not replace a working browser expecting ad-free Spotify.

Validation: node --test spotify-compat.test.cjs; spotify_native_test.py
uses loopback HTTPS with an ephemeral pinned test certificate and test-only
host mappings to verify actual request and JS user agents, two-way redirects,
non-target isolation, toggle, and the restricted capability check without
requesting actual media. Existing YouTube/ordinary navigation regressions are
run separately.

References: official Electron session/webContents APIs and Spotify web
player help. Blockify Desktop's public code shows that its separate app
uses CastLabs ECS and a restricted protected-media permission. No code from
that project is bundled.

## Beta 9 — Dwindle-inspired native tiled browsing

The external main panel touches top, bottom and right window edges with
only a thin left separator. The loading track moves to the top of the
sidebar chrome, so it no longer reserves a strip above the website.
No surrounding pane borders: internal 8px dividers are the only gutter.

Open multiple website tabs, then drag a tab from the expanded sidebar to
an edge of the active website or an existing native pane. A temporary
native drop preview shows left/right/top/bottom. Release to recursively
split that target. Up to six website panes per workspace; each has its
own existing WebContentsView, navigation, scroll state and zoom.
Move an existing pane by dragging its sidebar tab onto another pane.
Drop outside the content or press Escape to cancel. The tab menu offers
an alternate Split with selection, sibling swap, detach pane and exit
tiled view. Click a pane to focus it, or use Ctrl+Shift+F6 to cycle focus.
Drag either divider, double-click to reset or use its arrow keys.
A different selected tab suspends the layout; selecting a member resumes
it. Layout survives profile reload. Closing a member collapses its branch
and keeps remaining tabs. Built-in local pages stay single.

The stock Electron 45.8.2 runtime, YouTube guard, browser permissions
and Spotify desktop compatibility remain the same. The separate official
CastLabs ECS 45.5.0+wvcus public release was downloaded and verified for
a local Widevine capability experiment, but components.whenReady()
reported "Failed to install required components" in the test environment.
ECS and any CDM are NOT included in Beta 9. No protected media was requested.
We stopped that experiment as requested; full Spotify playback is not
claimed.

Validation: node --test tiling.test.cjs; tiling_native_test.py tests actual
native drag/drop helper rendering, focus, two nested divider axes,
retiling, three independently rendered local fixtures, navigation,
sidebar collapse/hover, session persistence and closing branches.
Existing native and YouTube regressions remain in the source package.

## Beta 10 — One continuous canvas

The website workspace retains 12px top-left and bottom-left corners only,
flush against the other three window edges. The compact toolbar owns the
outer top corner when the sidebar is collapsed. Two small trusted,
sandboxed, transparent local corner views clip only the outer slivers of
the native website canvas without altering page content or rebuilding it
as an iframe. Inside the native Dwindle group, dividers are one DIP wide;
drag, keyboard resizing and double-click reset remain available.
Active tabs get a neutral gray surface with no leading split-membership
stripe. On hover the collapsed rail extends in place across the content,
with aligned icons, no floating border, shadow or outer gap. Page bounds
stay unchanged. Stock Electron, profile, extension limits and YouTube
guard remain unchanged. Widevine is not bundled.

Visual and interaction tests exercise isolated profiles and synthetic local
sites; physical Debian/GNOME verification remains with the owner.

## Beta 11 — Expanded sidebar on hover

The collapsed rail temporarily opens the same expanded sidebar layout,
including navigation, address input and suggestions, tab labels, spaces and
horizontal footer. Its native overlay covers the existing website(s), never
resizing their bounds. The two curved 12px edge slivers mirror the stacked
content-card silhouette; the remainder of the overlay is transparent beyond
the sidebar edge. The native collapsed toolbar remains behind the temporary
overlay, as part of the unchanged content area. Hover address typing preserves
the input and suggestion nodes. Moving away closes the overlay. The pinned
expanded sidebar and Dwindle resizing behavior remain unchanged.
Native mouse entry into another pane or the chrome also closes the transient sidebar; tested with X11 pointer movement.

## Beta 12 — Fixed tab lanes

Collapsed, pinned-expanded and temporary-hover sidebars now use identical
favicon coordinates and 38px tab rows. The hidden address and section
headings reserve their vertical slots in the rail; the rail does not center
icons within an animating width. An overflowing hover tab list preserves the
rail's scroll offset near its end. Tab menu and close buttons show only
their bare icons on row hover/focus, with a subtle background only when
directly hovered or pressed. The contrast, focus outlines and shortcuts
remain available. Full hover layout and overlay page geometry are unchanged.

## Beta 13 — WhatsApp Web desktop compatibility

WhatsApp Web's unsupported-browser message can be triggered by the custom
Electron user-agent token even while the embedded Chromium is newer than
the site's minimum. For HTTPS web.whatsapp.com only, Jelajah reports its
actual desktop Chromium major without application-specific UA tokens. The
request header and document UA agree for direct navigation; redirects are
handled by the existing site-bound compatibility path. Unrelated sites,
lookalikes, and Spotify's separate preference keep their existing identity.
Disable the new Settings → Navigation → WhatsApp Web compatibility switch
and reload the tab to revert. No network proxy, certificate changes, script
injection, authentication bypass, or account data are included in the app.
No camera/mic permission is granted by this change. Linked-device login,
messaging and calls still require a real user test on Debian.

## Beta 14 — Native address-bar focus

The first click or keyboard focus selects the full displayed address;
subsequent clicks retain normal caret/selection behavior. A passive compact
autocomplete view must not take the native keyboard focus from the main
chrome renderer when mounted or updated. Ctrl+L explicitly restores native
chrome focus before selecting the URL. Hover's in-place suggestion updates
preserve the actual input and selection instead of recreating it. Escape
restores the current URL. Browser metadata updates do not rebuild a
currently edited address bar. No site permissions, user-agent policy,
adblock rules, or profile storage changed. Test with
`omnibox-native-test.py` in an isolated profile and Xvfb using X11/XTest.
The single native overlay renderer is preloaded and retained privately for
the window lifetime so its first display cannot interrupt rapid typing.
The initial compact suggestion reveal is debounced by 120ms; subsequent
keystrokes update the same popup immediately. Website metadata is patched
in-place, preserving the address input even if another Dwindle pane changes
its page title repeatedly.

## Beta 15 — Main-panel toolbar and pinned tabs
Address and browser controls live in the main panel in both sidebar modes. The toolbar is permanent by default; its adjacent pin toggle enables auto-hide. The top edge or Ctrl+L reveals the toolbar over the page without reflow. Ctrl+L focuses and selects the active URL. Pinned tabs now appear in a searchable sidebar popover with select, unpin and close actions. Fixed favicon lanes no longer reserve an invisible address or section-heading slot. The toolbar preference persists. Existing profile, ad blocking, WhatsApp compatibility and Widevine limitations are unchanged.

## Beta 16 — Pointer-reactive New Tab
A subtle, dependency-free canvas dot grid appears only on New Tab, follows the current canvas wash and theme, and locally repels and enlarges dots near the pointer. It uses dirty-region rendering and stops repainting after the cursor settles; it is static under reduced motion and cleaned up on page exit. The Pinned icon is optically larger and bolder without changing its lane.

## Beta 17 — Media, commands, inline completion, native theme
A compact sidebar mini-player appears for real media sessions. It follows background tabs and exposes play/pause, previous/next when the site exposes supported track controls, and source navigation. Art is read from an already-loaded image if permitted; otherwise the favicon is used. Media metadata and controls remain local. Site-specific compatibility may vary; tested with a silent local media fixture, not live streaming.
Ctrl+K opens a full-height right-hand native overlay with tab, bookmark, history and command search, without resizing a web page or tiled pane. Enter selects, arrows navigate, Esc closes. The omnibox completes local visited domains without network suggestion calls; g offers google.com and selects the suffix. Deletions, paste and IME composition are not auto-completed.
Native theme preference is persisted before creating the next BrowserWindow and applied on changes using Electron nativeTheme. On X11, optional x11-utils/xprop sets Jelajah's own GTK theme variant hint. No global theme setting changes. Settings offers an optional restart if the window frame still differs. GNOME/Mutter/Wayland's final decoration appearance depends on the compositor; verified X11 hint, not actual GNOME frame colors.

## Beta 18 — Gotion-inspired command canvas
The right command palette now reveals the continuous browser wash rather than a foreground white card. Mirrored 12px corner masks create the appearance of a rounded central card while leaving website and Dwindle geometry unchanged. The palette remains keyboard-accessible with the existing commands and local search. Native title bar behavior is unchanged.

## Beta 19 — Interface scale, right-click shortcuts, restore closed tab, password vault
Interface scale is independent from native external website zoom. Choose 100%, 110%, 125% or 150% in Settings; the sidebar, toolbar, internal pages, native overlays and card corners scale together. The command palette now animates the native view's actual position on entry/exit, respecting reduced motion.
Right-click the sidebar for keyboard-action buttons, or right-click a tab for relevant context actions, including tiling. Ctrl+Shift+T restores closed tabs and navigation history, including a compatible saved split tree when all other members remain and the tree was not rearranged. Jelajah remains a single-window browser; normal startup restores its saved workspace/tab session.
Passwords is an experimental local-only vault. Import CSV from common browser/password-manager formats or add/edit/delete manually. Only HTTPS origins are accepted. Exact origin and same-origin login form checks gate user-selected fill; no automatic submission, cross-frame fill, password export, cloud sync or passkeys. Offer-to-save is off until explicitly enabled; reload pages after enabling, and only a standard same-origin POST form submitted by a user gesture can offer to save/update. The prompt does not establish login success. CSV import preserves existing duplicates and never copies the source plaintext export into the vault; remove the CSV yourself if no longer needed.
The vault uses AES-256-GCM with a random key wrapped through the pinned Electron 45 Linux safeStorage API. It refuses unknown/basic-text backends and rejects a v10 fallback, stores only authenticated ciphertext in a mode-0600 file, and refuses overwrite after a decryption/integrity error. It is not protection from arbitrary malicious software running as the same OS user or a compromised website after explicit fill. No real credentials were used in tests. Actual GNOME Keyring integration is not verified in the cloud VM because Unix sockets are unavailable; test a dummy credential on your OS before importing real passwords. No-keyring behavior and encrypted vault/operation logic are covered by native fail-closed and dummy adapter tests.

## Beta 20 — Find, downloads, audio, and cursor context menus
Ctrl+F opens a compact native overlay on the focused website pane. Chromium performs native match highlighting, count and next/previous navigation; Escape clears it. Ctrl+J opens local download history with progress, cancel, pause/resume when supported, open file/folder, and optional save dialog. Downloads never open automatically; executable files receive a confirmation. On restart incomplete downloads are marked interrupted; history-only removal never deletes the file.
Tabs now display an audio control while playing/audible or muted. Mute settings persist per tab independently of media play/pause. The browser-owned right-click menus anchor at real cursor coordinates, flip when space is insufficient, and preserve the expanded hover rail's geometry. No cloud service or synchronization added.

## Beta 21–25 — Local browser essentials

- **21:** Site controls in the address bar, per-site blocking and zoom, and
  exact-origin permissions for camera, microphone, notifications, location and
  clipboard. Ask / Allow / Block; no hidden permission grants.
- **22:** MRU tab switching (Ctrl+Tab; Ctrl+Shift+Tab reverses), Paste & Go from
  the address context menu, move tab to another workspace, and open link into
  an adjacent Dwindle pane from the website context menu.
- **23:** Optional MPRIS integration via python3-gi, desktop download-completion
  notification, URL scheme and desktop MIME registration, and normal single-
  instance URL handoff. No default browser setting is changed automatically.
- **24:** Opt-in memory saver: 10/15/30/60 minute inactivity intervals or a manual
  sweep; excludes visible, pinned, active, playing, downloading, loading and
  detected unsaved form tabs. Reopening a suspended tab creates a new renderer
  and reloads the page; in-page JS state can be lost.
- **25:** Atomic crash recovery, local JSON export/import of open workspaces
  with split layouts, on-demand EasyList/EasyPrivacy refresh and implementation
  security review. No cloud accounts, telemetry, synchronization or remote
  backup. See SECURITY-REVIEW.md for limitations.

The test-only launch switch `--jelajah-isolated-test` is for temporary isolated
profiles inside the restricted test environment; it requires an explicit remote
debugging port and skips the native single-instance socket. Regular launches
do not use this flag. Native tests are local disposable fixtures only; real
GNOME/Isle, keyring, camera/microphone and notification service remain user-side
compatibility checks.

Download rows use quiet monochrome file-type icons (images, PDFs, documents,
archives, audio/video, source files and application packages). Classification
is based on filename extension only, not proof that a file is safe or valid.

## Beta 26 — Mature icons & compact permission controls

Every browser-owned interface icon is sourced from the official Lucide Static
1.96.0 package (50 selected glyphs, approximately 10 KB of generated SVG
markup). No icon font, CDN or runtime network dependency. Dimensions, layout and
website favicons remain unchanged. The upstream ISC/MIT notices are included in
app/LUCIDE-LICENSE.txt. To reproduce the subset, download the pinned official
npm archive and run generate-lucide-icons.py; the archive SHA-512 is verified.
Official reference: https://lucide.dev/license.

Site controls use one accessible local dropdown per permission, with Ask,
Allow and Block choices, a check on the current selection, keyboard support
and reduced-motion behavior. Permission IPC and exact-origin policy are
unchanged. HTTP sensitive controls remain disabled.

Context menus now dismiss on an outside pointer click in either the shell or
a native website view. The nested menu inside an expanded hover sidebar
dismisses independently while the sidebar remains open. Menu actions and
right-click repositioning are preserved.

## Beta 27 — Full-width utilities and graceful media teardown

- Settings, History, Bookmarks, Passwords, Downloads and Extensions expand
  to the available workspace width, respecting the surrounding gutter.
  Existing search fields are below the main page heading. New Tab keeps
  its centered editorial composition.
- Back and Forward join the top row of the sidebar. The narrow collapsed
  rail reveals them when the hover sidebar opens; Alt+Left/Right also work
  on native web pages. Address bar behavior is unchanged.
- Guard native WebContents handles and their tab identity during process and
  tab teardown. Late media-paused/audio events cannot dereference a released
  native view. Stop MPRIS and media/memory timers on actual shutdown; mark the
  session clean only once quitting commits. Canceled beforeunload navigation
  retains playback and the browser remains interactive.
- Shutdown tests use disposable local synthetic audio and the actual X11
  WM_DELETE_WINDOW message. No streaming credentials or music are fetched.
- Bundled upstream font and icon licenses and filter attribution are retained.

## Beta 28 — Hover Dwindle and typed welcome

- Native hover sidebar now supports pointer-captured tab drag into the live
  workspace. The helper uses a separate lightweight native preview surface
  beneath the expanded sidebar so the sidebar retains drag capture.
- Hover and expanded rails were tested with native X11 input at 110% and
  125% UI scaling, including nested splits, screen pixels of the real
  helper, moving existing tiles, and ordinary tab clicks.
- New Tab types its locally selected welcome headline once per tab,
  reserving final geometry, with an accessible heading and blinking caret.
  Reduced motion displays the full headline with a still caret.

## Beta 29 — Tab management and tile focus

- Ctrl+Shift+M or the tiled-tab context menu temporarily maximizes one native pane, retaining the original nested tree and zoom. Restore with the same command.
- Drag a regular or hover-sidebar tab vertically to reorder; dragging over web content still shows the native Dwindle helper. The insertion indicator exists only during a drag.
- Ctrl-click toggles selection; Shift-click selects a contiguous range. A contextual menu allows group move or close; pinned tabs are intentionally excluded from bulk selection. Ordinary clicks clear selection and still activate a tab.
- Rename/reset is a local display alias, independent of the page's title and URL. Renames persist in sessions and workspace export/import.
- Close other tabs, close below, and merge exact-URL duplicates require confirmation. Pinned, loading, playing, downloading and detected dirty tabs are preserved. The native WebContents close waits for beforeunload, with a bounded wait; pages that decline are not forced closed. Duplicate merge retains the selected original, not merged navigation history. Closed tabs remain recoverable using Ctrl+Shift+T.
- No automatic deduplication, network calls, cloud data, or permanent extra toolbar controls.

## Beta 30 — Browsing tools and history

- Local search engine templates with explicit aliases, configurable default engine, and optional custom homepage for new tabs. No remote autocomplete.
- Clean URL copies remove a conservative set of common tracking keys from the clipboard only; unknown encoding and signed URL parameters are preserved. Open in the system default browser is limited to HTTP(S); if Jelajah is recognized as default, the user is instructed to select another browser.
- Reader mode extracts plain article text and headings, ignores forms/navigation, escapes all content and keeps article data only in memory. Not every page has readable article markup. Toggle back to the live source.
- Print calls the native Chromium print dialog; Save as PDF and Capture active pane use explicit local save dialogs. Capture is of the visible pane, not a full-page scrolling screenshot. Picture-in-Picture uses the web platform capability and reports unavailable when unsupported.
- Recently closed tabs are searchable in the command palette, and history supports a local inclusive date range alongside existing search and site filters. Filters operate on currently retained history.

## Beta 31 — Privacy and recovery

- Private windows start a separate process with in-memory website and shell sessions, a unique temporary runtime directory, no normal-profile cookie/storage access, no local history or session-backup writes, no saved-password or extension imports. Graceful shutdown removes temporary runtime metadata, including metadata Chromium may recreate late during shutdown; crashes can leave runtime metadata. Downloaded files intentionally remain at the selected destination. Private browsing is not anonymity.
- Clear site data requires native confirmation, uses the Electron origin-filtered removal API, and warns that cookies may be shared at registrable-domain scope. Does not delete bookmarks, downloads or browser history. Exact-origin permission reset stays available.
- Failed navigation and renderer failure show a recoverable in-app panel with Retry/Reload instead of an inaccessible blank WebContentsView. The split tree is retained; a failed pane can be retried without deleting the other panes.
- Task manager reports approximate process working sets, not per-tab PSS; shared renderer memory is labeled. Manual suspend is available even with automatic memory saving off, respecting dirty/pinned/playing/loading/download protections. Closing a renderer's tab is a confirmed graceful tab close, not a force-kill of a shared process.
- Download folder choice persists locally for regular windows, with the existing ask-where-to-save toggle and searchable download records. Private download records are memory-only.
- Native local tests prove isolated cookie/storage sessions, graceful private cleanup and reopening, confirmed site-data removal with unrelated origin preserved, exact permission reset, real navigation and renderer-crash recovery, manual renderer suspend/reload, and actual download byte integrity into a chosen folder.

## Beta 32 — Desktop polish

- Ctrl+Shift+F11 toggles Zen mode without changing the saved sidebar or toolbar settings. Ctrl+L reveals a temporary address bar; repeat the Zen shortcut to restore chrome. F11 toggles native fullscreen independently.
- Drag a selected HTML, PDF or image onto Jelajah's sidebar, address bar, or New Tab. Website upload zones are not intercepted. The trusted native shell obtains only the user-dropped file paths, creates per-file random local origins, and serves the selected bytes (including range requests) from a separate in-memory sandboxed session. Remote networking and site permissions are blocked in the local-viewer session; embedded assets work, external dependencies and adjacent-file access do not. Local file names/paths/tokens are not saved into session recovery. File size limit: 128 MiB.
- Ctrl+Shift+I and the contextual Inspect Element option use Electron's native DevTools, detached from the shell. No new production remote-debugging listener.
- Mini-player prefers MediaSession artwork already loaded or a declared, CORS-permitted image, with no credentialed fetch or image proxy; favicon remains fallback. Playback progress is based on real media time and duration. Seek is enabled only where the media exposes a usable seek range.
- Optional, off-by-default local download completion sound. A short generated non-musical waveform plays in trusted browser chrome on successful completion, with no new dependency or network request.
- Private New Tab removes the unnecessary standalone shield icon. Task manager uses real website favicons when available, otherwise a neutral fallback.
- Linux local-fixture QA exercised Zen and fullscreen, DevTools, native drag/drop and rendered PDF pixels, actual artwork and seek, and a real completed download triggering the optional audio. Physical audio output, OS window behavior and live-site cross-origin artwork still depend on the user's platform/site.

## Beta 33 — Wayland window controls

- Linux Wayland uses Electron Window Controls Overlay with a 32-DIP title strip. Live light/dark changes update the controls. If the overlay is unavailable, trusted chrome supplies a Close window action. Explicit X11 and other OSes retain native frames. Fullscreen hides the strip; overlays and WebContentsViews respect its boundary.
- Native X11 forced-client-frame regression verified actual close button, light/dark, 100/110/125/150% UI scaling, command overlay, fullscreen, and ordinary X11 geometry. A real Fedora Wayland compositor remains unverified until owner testing.
- DEB, RPM and AppImage continue using the identical verified Linux payload.

## Beta 34 — Guest-page click hotfix

- Native window drag remains exclusive to trusted Jelajah chrome. Ordinary web views receive a narrowly scoped user-origin CSS override of Electron's app-region property, so desktop-app CSS shipped by a site cannot accidentally turn its normal header controls into a window drag handle. This is separate from HTML drag-and-drop and does not alter layout.
- Reported by the owner on Fedora Wayland with ChatGPT's header; reproduced using real pointer input against a local fixture and a forced client frame on X11. The original header lost clicks at each interface scale, while controls outside it remained clickable. The fix restores those interactions. Real ChatGPT account and Fedora Wayland final validation remain with the owner.

## Beta 35 — Reliable shortcuts and everyday polish

- Ctrl+L, Ctrl+K and Ctrl+W use a window-local shortcut route across website, browser chrome and native overlays; invisible native menu accelerators cover focus transitions. No global shortcut registration. Hiding a focused view restores trusted chrome focus.
- Ctrl+Tab / Ctrl+Shift+Tab shows a compact current-workspace MRU picker with actual tab titles and favicons. Release the modifier to commit; a short idle fallback commits if the compositor does not deliver key-up. Escape cancels, and a pointer click selects a tab.
- Default page zoom in Settings applies only to websites with no tab override. Ctrl+0 returns to the default. Interface scale remains independent; built-in pages are not enlarged by the website default. Preferences persist locally.
- A neutral theme-aware skeleton is visible while a browser-requested guest document is being opened, with no imposed delay. Existing live documents and in-page navigation are not artificially blocked.
- Website notifications use normal native OS delivery and explicit per-origin Allow/Block. On Linux, the Ask state is presented as `Notification.permission === 'default'` rather than Chromium's misleading denied value. Electron 45 additionally mirrors page-world ServiceWorkerRegistration.showNotification calls with a validated HTTPS origin, existing permission, text-only payload and a bounded rate. Clicking the compatibility notice focuses the originating tab if still on that origin. It is not a Web Push service: calls from the worker itself, service-worker notificationclick/actions/getNotifications, and delivery after exit are unsupported. No cloud service or new account is introduced.
- Linux verification used native X11 input with both the normal frame and forced Wayland-style client frame, delayed HTTP fixtures, and a disposable Freedesktop notification daemon with locally trusted HTTPS. Real GNOME Wayland and third-party account flows remain owner-tested.
- Ctrl+R performs ordinary reload; Ctrl+Shift+R invokes Chromium reloadIgnoringCache without deleting cookies or site data.

## Beta 36 — Navigation, downloads, and small details

- Right-click Back or Forward to see that tab's actual directional navigation stack. Selecting an entry jumps directly; Chromium uses its native history index when it matches, including same-document history. The folded sidebar moves Back/Forward to the left of the main address bar, including the transient toolbar.
- Right-click context menus retarget without hiding and remounting the native overlay. Same-anchor repeat gestures and rapid duplicate tab-menu trigger clicks are guarded; live menu updates preserve the existing surface. Clicking outside still dismisses the menu.
- A real download triggers a compact native-view toast for four seconds after it starts. The view is destroyed afterwards and avoids taking keyboard focus. Download rows display measured, smoothed decimal Mbps; paused/completed entries do not show stale transfer speed. Rates are not persisted.
- Settings selects retain native select behavior but have deliberate leading label and trailing chevron spacing in both themes, with reserved space so labels cannot collide with the icon.
- Verified using local native X11 fixtures with both normal and forced client window frames, real pointer input, multi-entry and same-document history, repeated menu clicks, and a paced actual 8 MiB file transfer. Physical Wayland/DE-specific feedback is still welcome.

## Beta 38 — Experimental Web Push

Linux-only and disabled by default. Independent Mozilla Autopush transport using built-in Node cryptography and WebSocket APIs, exact service-worker registration scope, existing notification permissions and encrypted OS-keyring-backed subscription storage. MagicBell delivered a real broadcast to the Linux notification daemon in a disposable integration test; a controlled live push also passed with the tab closed, after browser restart, and subscription revocation; the cloud keyring was replaced only in that fixture because the sandbox blocks its control socket. See [Web Push notes](WEB-PUSH.md) for limits and manual setup.

## Beta 39 — Bare, purposeful icons

Remove decorative icon tiles from download toast and file rows, home and external-page glyphs, fallback media art, and generic site icons. Keep meaningful artwork, accessible icon buttons and hover/focus feedback. Native light/dark download and Settings regression checks passed.

## Beta 40 — PushForge and Linux notification compatibility

Support authenticated legacy single-record aesgcm in addition to RFC 8291 aes128gcm, with strict header and padding validation. A real isolated PushForge topic delivered to the actual worker. Direct, page-side persistent and push-worker notifications use the local Freedesktop daemon through a bounded Python/Gio helper when available, without putting webpage text in process arguments. Preserve exact-origin permission checks, click and close behavior, and existing rate limits. Settings reports connection and last delivery outcome, without endpoint or payload details. Ryanda subsequently confirmed a real PushForge notification reached native GNOME on his laptop.

## Beta 41 — security audit remediation

Pin yauzl 3.2.1 (CVE-2026-31988), enforce production dependency auditing and pin
CI actions and language runtimes. Explicit history deletion commits both
recovery generations immediately; legacy history snapshots are migrated and
stale renderer storage cannot restore a deleted row. Clear-all history has a
native confirmation. Main-branch builds sign and verify individual artifact
digests with GitHub/Sigstore provenance; OS-native signing is not implied.

## Beta 42 — lossless workspace backup boundaries

Alignment of export/import at 40 workspaces, 300 tabs and 16 MiB, including
empty-workspace placeholders, explicit merge/replace with no partial import,
and a second native warning before replacement. Workspace names and URL
entries are validated. 638 synthetic valid round trips cover the previous
100/101, 200/201 and 20/21 workspace boundaries and the maximum size.

- Handle Electron 45 display-capture separately from camera/microphone.
  Native one-time approval, exact active HTTPS main-frame matching, and a
  source picker for modern getDisplayMedia. PipeWire/portal support is
  OS-dependent. Video-only modern picker; legacy capture permission warns
  that legacy APIs may start a selected capture directly.


## Beta 43 — native tab zoom at navigation

- Supply the selected website zoom with the view creation/navigation request, rather than sending a second asynchronous IPC after the load has started.
- Electron 45 isolated zoom mode keeps the factor per WebContents, including cross-origin navigation, reload, redirects, and different zoom settings in same-origin tabs or Dwindle panes. Apply the stored factor before exposing newly loaded views, with guarded navigation/document-ready checks.
- Default website zoom remains independent of built-in page/interface scale and explicit tab overrides; Ctrl+0 restores the configured default. A newly resumed native view retains its tab zoom.
- Regression: `zoom-native-test.py` opens actual local guest pages in Electron. Beta 42 reproduced 100% on first navigation with 150% selected. Checks below cover loaded pages, not an invariant about the very first inline script before Chromium commits zoom.


## Beta 44 — keep the hover sidebar open while closing tabs

- Closing a tab from the collapsed sidebar's hover view now updates the list in place instead of dismissing the entire overlay. The close button and the tab context menu's Close tab action share the same path; the context menu alone is dismissed.
- Active-tab replacement, the last-tab New Tab fallback, pinned popover state, and collapsed rail scroll synchronization are retained. Moving the pointer away still dismisses the hover view normally.
- Added `hover-close-native-test.py` to exercise the actual native hover surface with X11 mouse events at 100% and 125% interface scales.
