# Privacy Policy — Messenger UX Revamp

**Last updated:** 23 December 2026

**Messenger UX Revamp** respects your privacy. This extension runs 100% locally in your browser and does **not** collect, transmit, sell, or share any personal data.

## Data Stored Locally

- **UI Preferences:** Settings such as theme (`Native+`, `OLED Black`, `Midnight`, `Graphite` or `Mocha`), privacy mode, hover intensity, and sidebar toggles are stored locally on your device using `chrome.storage.local`.
- **Custom Sidebar Wallpapers:** Images you optionally upload and crop for the left or right sidebar are processed locally in your browser via `<canvas>` and stored only in your browser's local `chrome.storage.local`. They are never uploaded to any external server.
- **Custom Stickers:** Pictures you add to your sticker library are processed on your device and kept in the extension's own local storage on your device, shared by facebook.com and messenger.com; removing the extension deletes them. A sticker leaves your device only when you tap it to send it, and then Messenger sends it like any other sticker or picture.

## Privacy Shield Auto Mode

When Privacy Shield is set to **Auto**, the extension notes, in memory only, whether the window has focus and when you last moved the mouse or pressed a key, to decide when to blur the chat. It never records which keys you press or what you type, and nothing about this is stored or sent anywhere.

## Removing a sticker's background (optional)

The sticker editor can take the background off a picture with an AI model that runs on your device, and only when you press **Remove background**. The first time, the extension asks before it downloads the model (about 44 MB, from `staticimgly.com`, the host of the open-source library `@imgly/background-removal`). Each piece of the model is checked against its SHA-256 before it is kept, and the model is stored in your browser's cache storage so it is downloaded once. Your picture is processed locally in an extension page and is never uploaded. The only request that is made is the download of the model itself, which carries no data about you or your pictures. Nothing is downloaded if you never use this feature.

## Permissions Used

- **`storage`:** Required to keep your UI preferences, custom sidebar wallpapers and custom sticker library on your device across browser sessions.
- **`unlimitedStorage`:** Lets the custom sticker library, which is made of pictures, grow past the browser's default storage limit of about 10 MB. It gives no access to any site or data.
- **`offscreen`:** Required to run the background-removal model (WebAssembly) in a hidden extension page, because Facebook's own page does not allow it. The page closes itself after two minutes without work. The Firefox build does not ask for it: its background page does this work.
- **Host access (`https://www.facebook.com/*` and `https://www.messenger.com/*`):** Required to detect navigation into `https://www.facebook.com/messages/*` and messenger.com conversations, and apply scoped visual and UX enhancements strictly on Messenger pages. To show its features, the extension reads what is on the Messenger page, inside your browser: for example, chat names and latest messages for the tooltips of the folded chat list. That content is used only for display. The extension does not save it, log it, or send it anywhere, and it does not read your password or other Facebook credentials.

## Third-Party Services & Analytics

- No analytics, tracking pixels, advertisements, remote scripts, or external API calls are used. The one network request the extension can make is the optional download of the background-removal model described above; it is data, not code, and all code ships inside the extension.

## Contact

For questions or support, please open an issue at https://github.com/truongvpv/messenger-ux-revamp/issues.
