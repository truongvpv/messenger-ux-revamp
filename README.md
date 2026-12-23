# Messenger UX Revamp

Chromium Manifest V3 extension that upgrades `https://www.facebook.com/messages/*` (and `/messenger_media/*`) and `https://www.messenger.com/` in-place while preserving Facebook Messenger's native layout and 100% of its chat features.

## Features (v1.2.4)

- **Themes (`Native+`, `OLED Black`, `Midnight`, `Graphite`, `Mocha`):** Keep Facebook's own colors, or switch the entire Messenger workspace to a dark palette: true `#000000` OLED black, deep navy, graphite or warm mocha, with crisp hairline dividers, dark popovers, and zero unused root page scrollbar.
- **Focus / Zen Mode (`Show` | `Auto` | `Hide` Top Bar):** Reclaim full 100% viewport height by hiding Facebook's top navigation bar or using `Auto` mode — hover the top edge of the window to smoothly slide the top bar down as a floating overlay without shifting layout.
- **Privacy Shield (`Off` | `Auto` | `On`, `Option+B` / `Alt+B`):** Instantly blur the conversation list, chat header, messages, composer, and right sidebar; hover any individual row, message, or panel to peek clearly. `Auto` blurs by itself when the window loses focus and after a set number of idle seconds, then clears when you come back; while it does, nothing is revealed by the cursor.
- **Custom Fixed Wallpapers + Frosted Glass Blur:** Upload independent custom backgrounds for both Left and Right sidebars with an interactive **5:8 Crop Studio** (drag-to-pan, zoom slider + scroll zoom, live darken overlay, and `0–16px` frosted glass blur). Backgrounds stay `position: fixed` and work cleanly across regular chats and Community / Broadcast Channels.
- **Collapsible Left Sidebar Rail + Floating Hover Tooltips:** Hover `"Đoạn chat"` / `"Chats"` to morph into the collapse button (or toggle in popup) and fold the chat list into a sleek `92px` avatar rail with a morphing search pill and theme-matched floating hover tooltips (name, online dot, unread indicator, and latest message preview).
- **Persistent Right Sidebar State & Smooth Transitions:** Smooth width + slide animations only when clicking `"i"`; keeps your open/closed preference consistently across conversation switches without re-animating.
- **Type Everywhere:** Start typing anywhere in a conversation to automatically jump straight into the message box (safely ignores shortcuts, search inputs, modals, and read-only channels).
- **Chat Shortcuts:** `Alt+↑` / `Alt+↓` open the chat above or below, and `Alt+1`–`Alt+9` open that chat in the list (`Option` on macOS).
- **Media Lightbox (photo viewer rail):** Messenger's own photo viewer (the one with every photo of the chat in its strip, in encrypted and 1:1 chats, and the group photo page) gets cursor-focused wheel zoom, drag-to-pan, double-click zoom, 90° rotation and the `+` `-` `0` `R` shortcuts. The viewer itself stays Facebook's, so the whole library is there to browse. It is found by its shape (a full-window layer over the chat), not by any label, so it works in any language.
- **Custom Stickers:** A sticker library next to Messenger's own sticker tabs, with an editor to crop, rotate and outline a picture. Encrypted chats send it as a real sticker. The editor can also take a picture's background off with an AI model that runs on your device; it asks before its one-time 44 MB download.
- **Reading Width (`Full` | `720px` | `580px`):** Center messages in a narrower column on wide screens.
- **Enter for Newline:** Optionally make `Enter` insert a new line and `Cmd+Enter` / `Ctrl+Enter` send.
- **Quick-Like Confirmation (Anti-Misclick):** Prevents accidental single clicks on the quick-like 👍 / custom chat emoji button with a brief confirmation pill — click twice to send, or press & hold to grow and send the giant Like natively.
- **Single-Menu Right-Click Shortcuts & Animations:** Right-click any conversation for its native `"..."` menu or any message for its reaction picker (`Shift + Right-Click` preserves the browser menu), with smooth enter/exit animations and reliable click-outside dismissal for all popovers (including message 3-dots menus).
- **Floating Settings Panel with 0.5s Feature Tooltips:** Click the extension icon for a clean monochrome control panel with delayed hover descriptions and strict Messenger-only route scoping (`/messages*`, `/messenger_media*`, `/messenger_video*`).

## Firefox (140 or newer)

```bash
npm run build:firefox
```

Open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on** and pick `dist-firefox/manifest.json`. A temporary add-on is removed when Firefox closes. `npm run pack:firefox` makes the zip for addons.mozilla.org, which also asks for the source code.

The differences from the Chrome build: the background page runs the background-removal model (Firefox has no offscreen documents), and stickers that go out as pictures are pasted from the page's side.

### Building from source (for add-on review)

Built with Node.js 20.20.2 and npm 10.8.2 on macOS; any Node in `package.json`'s `engines` range works. From the root of the source archive:

```bash
npm ci
npm run pack:firefox
```

The add-on is then in `dist-firefox/`, and zipped as `messenger-ux-revamp-firefox-v<version>.zip`. Vite bundles and minifies the TypeScript in `src/`; `scripts/build-extension.mjs` is the whole build. Third-party code comes from npm at the versions pinned in `package-lock.json`, with two changes made at build time to the background-removal library: its `ndarray` package is replaced by `src/bgremoval/ndarray.ts`, and lodash's `Function("return this")` fallback by `globalThis`.

## Third-party code

The AI background removal uses [`@imgly/background-removal`](https://github.com/imgly/background-removal-js), which is licensed under **AGPL-3.0**, with `onnxruntime-web` (MIT). An extension build that includes it is therefore distributed under the AGPL-3.0, and its complete source is this repository. The model weights are downloaded from the library's own host the first time you use the feature (see [PRIVACY.md](PRIVACY.md)); all code ships inside the extension.

## Languages

Features that find parts of Messenger by their text label (the right sidebar, the collapsible left rail) are checked in Vietnamese and English. Spanish, French, German, Portuguese, Italian and Indonesian labels are included but not yet confirmed on Facebook in those languages, and other languages are not covered; a label that is not recognised only leaves that feature inactive. See [docs/LOCALES.md](docs/LOCALES.md) to confirm or add a language.

## Load in Chrome / Edge / Brave / Arc

```bash
npm install
npm run build
```

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** (or **Reload**) and select the `dist/` folder.
3. Visit `https://www.facebook.com/messages/` or `https://www.messenger.com/`. The custom sticker library is kept per site, so the two do not share it.

## Development Commands

```bash
npm test          # Run Vitest unit & UI test suite
npm run test:e2e  # Run the built extension in real Chromium against a Messenger look-alike page
npm run typecheck # Run TypeScript strict typecheck
npm run lint      # Run ESLint
npm run format    # Format with Prettier (format:check to verify only)
npm run build     # Build MV3 extension bundle into dist/
npm run pack      # Build + validate manifest limits + zip for Chrome Web Store
```
