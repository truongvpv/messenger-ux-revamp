# Design Spec: Messenger Native+ UI Upgrade (v1)

**Date:** 2026-12-10  
**Target:** `https://www.facebook.com/messages/*` (Chromium Manifest V3)  
**Direction:** Non-invasive in-place UI & motion upgrade (**Native+ Polish**), keeping Facebook Messenger's real layout and 100% native functionality untouched.

## Goals
1. **Strict `/messages*` activation:** Run only on `facebook.com/messages*` (including `/messages/t/...`, `/messages/e2ee/t/...`, `/messages/new`) via a MAIN-world History API route bridge; leave Facebook News Feed and all other routes 100% untouched.
2. **Conversation Row Micro-Interactions (Left Sidebar):**
   - **Hover:** Smoothly scale up hovered conversation cards (`scale(1.022)`), lift with layered shadow + crisp subtle border highlight + gentle avatar zoom (`scale(1.05)`), without clipping or shifting neighboring rows.
   - **Press:** Tactile press squish (`scale(0.975)`) + cursor-originated radial press sheen driven purely by CSS custom properties (`--mui-px`, `--mui-py`) so zero DOM nodes are injected into Facebook's React tree.
3. **`"i"` Button & Right Info Sidebar Motion:**
   - **Hover on `"i"` (when real sidebar is closed):** Smoothly slide out a floating **Peek Drawer Modal** from the right edge inside an isolated Shadow DOM (zero layout reflow on the chat pane). Displays live conversation info (avatar, name, active status, E2EE badge, quick actions) and stays open when moving the pointer onto the drawer; retracts smoothly on mouse leave.
   - **Click on `"i"`:** Immediately dismisses any peek drawer and opens/closes Facebook's **real** right info sidebar with smooth slide-in (`280ms cubic-bezier(0.22, 1, 0.36, 1)`) and slide-out (`150ms ease-in`) animations.
4. **Native+ Visual Polish (Dark & Light Adaptive):**
   - Auto-detects Facebook's Dark/Light mode from computed background luminance.
   - Antialiased macOS font smoothing, subtle thin scrollbars, neutral 1px inset image outlines, tactile button press states, explicit transition properties (never `transition: all`), and full `prefers-reduced-motion` support.
   - CSS token architecture (`data-mui-skin="native-plus"`) ready for additional skins later.
5. **Extension Popup:**
   - Global ON/OFF toggle, per-feature switches (Chat hover/press + zoom intensity, `"i"` hover peek, Sidebar slide animation, Native+ polish), skin selector (Native+ live + future skins roadmap), and live detection status.

## Safety & Anti-Goals
- Never reparent, wrap, or remove Facebook React DOM nodes.
- Never intercept Facebook network/GraphQL/MQTT calls.
- Never use `transition: all` or `will-change: all`.
- Filter out Vietnamese/English online status labels (`"Đang hoạt động"`, `"Active now"`) so peek drawer always displays the real conversation title.
