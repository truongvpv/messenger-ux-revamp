# Privacy Policy — Messenger UX Revamp

**Last updated:** 20 December 2026

**Messenger UX Revamp** respects your privacy. This extension runs 100% locally in your browser and does **not** collect, transmit, sell, or share any personal data.

## Data Stored Locally

- **UI Preferences:** Settings such as theme (`Native+`, `OLED Black`, `Midnight`, `Graphite` or `Mocha`), privacy mode, hover intensity, and sidebar toggles are stored locally on your device using `chrome.storage.local`.
- **Custom Sidebar Wallpapers:** Images you optionally upload and crop for the left or right sidebar are processed locally in your browser via `<canvas>` and stored only in your browser's local `chrome.storage.local`. They are never uploaded to any external server.

## Privacy Shield Auto Mode

When Privacy Shield is set to **Auto**, the extension notes, in memory only, whether the window has focus and when you last moved the mouse or pressed a key, to decide when to blur the chat. It never records which keys you press or what you type, and nothing about this is stored or sent anywhere.

## Permissions Used

- **`storage`:** Required solely to persist your local UI preferences and custom sidebar wallpapers across browser sessions.
- **Host access (`https://www.facebook.com/*`):** Required to detect navigation into `https://www.facebook.com/messages/*` and apply scoped visual and UX enhancements strictly on Messenger pages. The extension does not read, log, or send your messages, contacts, or Facebook credentials anywhere.

## Third-Party Services & Analytics

- No analytics, tracking pixels, advertisements, remote scripts, or external API calls are used.

## Contact

For questions or support, please open an issue at https://github.com/truongvpv/messenger-ux-revamp/issues.
