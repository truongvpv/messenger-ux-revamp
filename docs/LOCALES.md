# Languages

Some features find parts of Messenger by their text label, and Facebook words those labels
differently in every language.

| Language | Status |
| --- | --- |
| Vietnamese, English | Checked against the real site |
| Spanish, French, German, Portuguese, Italian, Indonesian | Best-effort, **not yet confirmed** on Facebook in that language |
| Any other | Not covered |

Finding chats and chat rows uses the link address (`/messages/t/...`), so it does not depend on
the language. What does depend on it:

| Label | Used for |
| --- | --- |
| Conversation information button | keeping the right sidebar open or closed, its slide animation |
| Right sidebar section headings (Customize chat, Media and files, ...) | finding the right sidebar |
| Back button inside a sidebar panel | finding a sub-panel of the right sidebar |
| "Chats" heading | the collapse button of the left sidebar |
| Button that leaves search | closing the search results |
| Video, GIF, sticker and profile picture labels | choosing which images open in the photo viewer |

A label that is not recognised only leaves the feature that depends on it inactive. Nothing else
breaks.

## Confirming a language

1. Switch Facebook to the language and open <https://www.facebook.com/messages/>.
2. Open a chat, then open DevTools, Console, and run this. It lists the labels on the page:

```js
[...new Set(
  [...document.querySelectorAll('[aria-label], h1, h2, h3, [role="heading"]')].map(
    (el) => (el.getAttribute('aria-label') || el.textContent || '').trim(),
  ),
)]
  .filter((t) => t && t.length < 60)
  .sort()
  .join('\n');
```

3. Find the label of the conversation information button (the "i" in the chat header), the
   headings of the right sidebar, the Back button, and the left "Chats" heading.
4. Add the exact text to the tables named in `tests/messenger/locales.test.ts`, with a matching
   entry in that test, and run `npm test`.
