# Messenger UX Revamp

Chromium Manifest extension that upgrades `https://www.facebook.com/messages/*` in-place while preserving Facebook Messenger's native layout and 100% of its chat features.

## Features (v1.0 MVP)
- **OLED Pure Black Theme:** Switch the entire Messenger workspace (`Native+` ↔ `OLED Black`) to true `#000000` OLED black with crisp hairline dividers and dark popovers.
- **Custom Fixed Wallpapers (Left & Right Sidebars):** Upload custom background images independently for both the Left and Right sidebars with an interactive **5:8 Crop Studio** (drag-to-pan, zoom slider + scroll zoom, live darken overlay). Backgrounds stay **`position: fixed`** so scrolling never moves them.
- **Collapsible Left Sidebar Rail:** Click `"Đoạn chat"` / `"Chats"` (or toggle in popup) to smoothly collapse the chat list into a `92px` aligned avatar rail while preserving exact vertical row positions and a `68×68` square active highlight.
- **Smooth Right Sidebar Transitions & Hover Polish:** Smooth width + slide transitions when opening/closing `"i"`, plus cohesive hover highlight & tactile press feedback on sidebar tabs.
- **Tactile Conversation List Motion:** Clean borderless hover zoom (`Subtle` / `Medium` / `Snappy`), avatar lift, and tactile press squish without mutating Facebook's React DOM.
- **Native Right-Click Shortcuts:** Right-click any conversation row (expanded or collapsed) to open its native `"..."` menu; right-click any message bubble to open its native emote reaction picker (`Shift + Right-Click` preserves the browser menu).
- **Minimalist Popup Menu & Strict `/messages*` Scope:** Clean monochrome popup UI; activates strictly on `facebook.com/messages*` via a MAIN-world SPA route bridge and cleans up completely when navigating back to Facebook News Feed.

## Load in Chrome / Edge / Brave / Arc

```bash
npm install
npm run build
```

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** (or **Reload**) and select the `dist/` folder.
3. Visit `https://www.facebook.com/messages/`.

## Development Commands

```bash
npm test          # Run Vitest unit & UI test suite
npm run typecheck # Run TypeScript strict typecheck
npm run build     # Build MV3 extension bundle into dist/
```
