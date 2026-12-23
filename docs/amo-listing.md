# Nộp lên Firefox Add-ons (v1.3.0)

## Hai file cần tải lên

| Lúc form hỏi | Chọn file (trong thư mục dự án) |
|---|---|
| Tải lên tiện ích | `messenger-ux-revamp-firefox-v1.3.0.zip` |
| "Bạn có dùng minifier / bundler không?" → **Có** | `messenger-ux-revamp-firefox-v1.3.0-source.zip` |

Ở bước chọn nền tảng tương thích: chỉ chọn **Firefox** (máy tính), bỏ Firefox for Android.

## Name

```text
Messenger UX Revamp: Themes, Stickers, Wallpapers
```

## Summary

```text
OLED Black, wallpapers, custom stickers, shortcuts, photo viewer, Focus Mode & Privacy Shield for Messenger and messenger.com.
```

## Description

```text
Messenger UX Revamp upgrades Facebook Messenger (facebook.com/messages and messenger.com) in place. Messenger's native layout and features stay intact, and you get deeper customization, focus tools, keyboard shortcuts, and smoother motion.

NEW IN 1.3.0

• MESSENGER.COM: the extension now works on messenger.com too, and both sites share one sticker library.
• Some other fixes to improve performance and user experience.

KEY FEATURES

• Themes: Native+, OLED Black, Midnight, Graphite, Mocha
Keep Facebook's own colors, or switch the entire Messenger workspace to a dark theme: true #000000 OLED Black, deep navy, graphite, or warm mocha. Themes cover Community and Broadcast Channels and the media viewer too.

• Custom Stickers
Add your own tab to Messenger's sticker picker. Crop, zoom and rotate a picture, choose the Original, No outline or Outlined style, and optionally remove its background with an on-device AI model. The first time you use background removal the extension asks before it downloads the model (about 44 MB, once). In end-to-end encrypted chats your stickers are sent as real stickers; other chats get a picture. Your pictures are never uploaded to any server of ours.

• Media Lightbox
Messenger's own photo viewer, with zoom, pan and rotate added on top. Zoom toward your cursor with the mouse wheel or double-click, drag to pan, rotate 90°, and use the + - 0 R keys. Messenger keeps its full photo carousel, so you can browse every photo of the conversation. Works in encrypted chats, 1:1 chats and group photos, in any language.

• Chat Shortcuts (Alt, or Option on Mac)
Alt+↑ / Alt+↓ open the chat above or below. Alt+1 to Alt+9 open that chat in the list. They work while you are in the message box.

• Focus Mode (Top Bar: Show | Auto | Hide)
Hide Facebook's top navigation bar to reclaim the full screen height, or use Auto and hover the top edge to slide it down without shifting your layout.

• Privacy Shield (Off | Auto | On, Alt+B or Option+B on Mac)
Blur the conversation list, chat header, messages, message box, and right sidebar in public or while sharing your screen. When you turn it on yourself, hover any row, message, or panel to peek. Auto mode blurs by itself when you switch away from the window and after a set number of idle seconds, hides everything including what is under the cursor, and clears as soon as you are back.

• Custom Wallpapers with Frosted Glass Blur
Set separate backgrounds for the left and right sidebars. Crop, zoom, darken, and add 0–16px of frosted blur. Wallpapers stay fixed while you scroll.

• Collapsible Chat Lists with Hover Tooltips
Fold the chat list into a compact avatar rail. The Marketplace, message request and archived chat lists fold the same way. Hover an avatar to see the chat name, online status, unread indicator, and latest message.

• Right Sidebar That Remembers
Smooth open and close animation from the "i" button, and your open or closed preference is kept when you switch conversations. Where Messenger narrows the chat list to make room, the list eases along with the panel.

• Comfortable Typing and Reading
Start typing anywhere to jump into the message box. Choose a full, 720px, or 580px message column. Optionally make Enter add a new line and Cmd+Enter or Ctrl+Enter send.

• Quick Like Confirmation
Prevents accidental likes: click twice to send, or press and hold to send a giant Like.

• Right-Click Shortcuts
Right-click a conversation for its "..." menu, or a message for its reaction picker, right where your cursor is. Use Shift+Right-Click for the browser menu.

• Smooth Motion
Animations for the sidebars, menus, like button and photo viewer, with one switch for all of them. Hover motion and press effects have their own.

• Hover Motion and Tactile Press
Conversation rows and right-sidebar tabs lift slightly when you hover them, and give a soft spring press when you click. Choose how pronounced the effect is, or turn each one off on its own.

• Visual Polish
Thin scrollbars, smoother fonts and small interface refinements across Messenger.

• Simple Control Panel
Click the extension icon to open one clean panel. Each feature has its own setting, and hovering a switch shows what it does.

LANGUAGES

Some features find parts of Messenger by their text (the right sidebar, right-click reactions and the Like confirmation) and are tested with Facebook set to English or Vietnamese. In other languages they may stay inactive while everything else, including folding the chat list and the photo viewer controls, keeps working.

PRIVACY FIRST

• Features run only where Messenger is on screen.
• Settings, wallpapers and stickers are stored only in your browser.
• Background removal runs on your device. The only network request the extension itself makes is the optional, one-time download of the model (about 44 MB, checked against a SHA-256 before use), and it carries no data about you or your pictures.
• Privacy Shield Auto mode only checks, in memory, whether the window has focus and when you last used the mouse or keyboard on the page. Nothing is recorded, stored, or sent.
• No analytics, no tracking, no external servers for your data.
• Your messages and contacts are never collected or sent anywhere.

Open source: https://github.com/truongvpv/messenger-ux-revamp

Messenger UX Revamp is an independent project and is not affiliated with or endorsed by Meta.
```

## Categories

`Social & Communication` và `Appearance`

## Support

- Support site: `https://github.com/truongvpv/messenger-ux-revamp/issues`
- Homepage: `https://github.com/truongvpv/messenger-ux-revamp`

## License

**Không chọn MIT.** Bản build có kèm thư viện xóa nền theo AGPL-3.0, nên cả gói phát hành theo AGPL-3.0. Chọn **GNU Affero GPL v3.0** nếu danh sách có. Nếu không có, chọn giấy phép tùy chỉnh:

- Tên: `GNU AGPL v3.0`
- Nội dung:

```text
This add-on is distributed under the GNU Affero General Public License v3.0 (https://www.gnu.org/licenses/agpl-3.0.txt), because it includes @imgly/background-removal. The project's own source code is MIT licensed. Complete source: https://github.com/truongvpv/messenger-ux-revamp
```

## Privacy policy

Tích ô "This add-on has a privacy policy", rồi dán toàn bộ nội dung [PRIVACY.md](../PRIVACY.md).

## Notes to reviewer

```text
The add-on only does something on messenger.com, and on facebook.com where the Messenger interface is shown, so testing needs a Facebook account. I can't provide one.

Build: Node 26.1.0, npm 11.13.0. Run "npm ci" then "npm run pack:firefox" (see "Building from source" in README.md). The output is dist-firefox/.

Scripts in the MAIN world (route-bridge.js, source: src/content/routeBridgeMain.ts and stickerBridge.ts):
1. Wraps history.pushState/replaceState to notice Messenger's in-page navigation.
2. Wraps window.fetch for custom stickers. Only for a few seconds after the user taps one of their own stickers in an end-to-end encrypted chat, it answers Messenger's one download of a sticker picture (an fbcdn.net URL) with the user's picture, so Messenger sends it as a sticker. All other requests go to the original fetch unchanged.
3. Pastes the user's picture into the message box in other chats.

Network: the add-on has one download of its own, the background-removal model (about 44 MB of model weights from staticimgly.com, data and not code). It happens only after the user agrees, and each piece is checked against a SHA-256 listed in src/bgremoval/model.json. All JavaScript and WebAssembly ship inside the package.

Linter warnings: the innerHTML assignments use constant SVG icons and labels from the source, or come from Preact. The two dynamic import warnings are onnxruntime-web loading its own .mjs file shipped in ort/.

Modified third-party code at build time (scripts/build-extension.mjs): in @imgly/background-removal, ndarray is replaced by src/bgremoval/ndarray.ts (the original uses new Function), and lodash's Function("return this") fallback by globalThis.
```

## Release notes

```text
- Works on messenger.com too, with one sticker library shared with facebook.com.
- Marketplace, message request and archived chat lists fold like the chat list.
- Right-click menus open at the cursor.
- On messenger.com the chat list eases along with the info panel.
- Privacy Shield Auto hides what is under the cursor too.
- Some other fixes to improve performance and user experience.
```
