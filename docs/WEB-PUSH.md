# Experimental Web Push (Beta 38)

Linux only. Disabled by default. In Settings → Privacy, enable **Experimental Web Push**, then reload the website and allow its Notifications permission. The site must be HTTPS and have a registered service worker and a VAPID application server key. Private browsing and local-file sessions do not install the push bridge.

Jelajah connects to Mozilla's production Autopush WebSocket service only on subscription or when restoring previously granted subscriptions. The service sees connection metadata, a user-agent registration identifier and channel IDs; websites receive their own endpoint and public encryption parameters. This is not a Jelajah account or cloud sync service. Turning the feature off clears the local subscription store, closes the connection, and attempts server-side unregistration when connected. The browser must remain open to receive notifications; no background process runs after exit.

The transport is implemented using Node's WebSocket and cryptographic APIs, the public Mozilla protocol and RFC 8291/8188. No GPL Bitwarden code or push client dependency is bundled. A subscription is keyed by exact service-worker scope within the normal profile, never by VAPID key alone. Its private encryption key and endpoint are stored only through the existing OS-keyring-backed encryption adapter (no plaintext fallback). Revoking notification permission or clearing site data removes subscriptions locally and queues unregistration. Each website receives only its own endpoint and public encryption material.

An isolated, non-navigable Chromium view attaches Electron's internal debugger for the ServiceWorker domain; no debugging listener is opened by production code. It dispatches a trusted push event to the exact registration. On Linux, a narrow service-worker IPC bridge delivers text-only native notifications under the site's permission and rate limits. If the worker doesn't show a native notice, a generic website notification is attempted. Closing the app closes the transport and the internal view.

## Limits

- This is a compatibility implementation, not native Chromium Push API parity. Currently supports VAPID, aes128gcm, UTF-8 payloads and user-visible notifications only. Older encodings, arbitrary binary payloads, full notification actions/data/getNotifications semantics and pushsubscriptionchange events aren't implemented.
- Clicking a push toast focuses a tab for its origin or opens the origin homepage; it does not dispatch the site's native notificationclick handler.
- A supported Linux keyring (GNOME libsecret or KWallet) must be unlocked. Windows/macOS builds keep the experimental setting unavailable. If Mozilla changes its protocol or invalidates a registration, re-enable the website subscription.
- No notifications while Jelajah is closed; delivery and third-party availability are not guaranteed. No security audit has been performed. Do not rely on this for critical alerts.

## Testing

Unit tests cover authenticated payload decryption, malformed/wrong-key rejection, encrypted storage, distinct origins and revocation. A real Mozilla encrypted round-trip and the MagicBell public test (https://www.magicbell.com/test/web-push) reached the original service worker and Linux notification daemon. A second real push arrived after the website tab was closed; after a clean browser restart the same endpoint was recovered and a third push arrived with no site tab open. Revoking the site's notification permission removed its subscription. Native cloud tests used disposable profiles and an isolated encrypted keyring fixture because the cloud sandbox prohibits the real GNOME keyring's control socket. The production binary uses only the OS-keyring adapter; the fixture is not included. Physical GNOME/KDE keyring and notification compositor behavior remain to be verified.

References: [Mozilla Autopush documentation](https://mozilla-services.github.io/autopush-rs/), [RFC 8291](https://www.rfc-editor.org/rfc/rfc8291.html), [RFC 8188](https://www.rfc-editor.org/rfc/rfc8188.html), [Electron ServiceWorkerMain](https://www.electronjs.org/docs/latest/api/service-worker-main), [Chrome DevTools ServiceWorker protocol](https://chromedevtools.github.io/devtools-protocol/tot/ServiceWorker/).
