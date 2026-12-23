// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  chromium,
  expect,
  test,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';
import { MSG_TOGGLE_SETTINGS_MODAL } from '../src/shared/messages';

/**
 * Runs the built extension (dist/) in real Chromium. Messenger itself is replaced by a small page
 * with the same landmarks (see fixtures/messenger.html), served for every www.facebook.com URL, so
 * the real content scripts run on it without a Facebook account or any network access.
 *
 * Playwright makes every tab report that it has focus and is visible, so "the window lost focus" is
 * simulated by dispatching the blur event. Idle time, mouse input, storage and CSS are all real.
 */

const EXTENSION_DIR = path.resolve('dist');
const PAGE_HTML = fs.readFileSync(path.resolve('e2e/fixtures/messenger.html'), 'utf8');
const SETTINGS_KEY = 'mui_plus_settings';
const MODAL_HOST = '#mui-settings-modal-host';

let context: BrowserContext;
let worker: Worker;
let profileDir: string;

test.beforeAll(async () => {
  expect(fs.existsSync(path.join(EXTENSION_DIR, 'manifest.json')), 'run npm run build first').toBe(
    true,
  );
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mui-e2e-'));
  context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await context.route('https://www.facebook.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: PAGE_HTML }),
  );
});

test.afterAll(async () => {
  await context.close();
  fs.rmSync(profileDir, { recursive: true, force: true });
});

test.beforeEach(async () => {
  await worker.evaluate(() => chrome.storage.local.clear());
});

test.afterEach(async () => {
  for (const page of context.pages()) {
    if (page.url().startsWith('https://www.facebook.com')) await page.close();
  }
});

async function saveSettings(patch: Record<string, unknown>): Promise<void> {
  await worker.evaluate(
    async ({ key, values }) => {
      const stored = (await chrome.storage.local.get(key))[key] ?? {};
      await chrome.storage.local.set({ [key]: { ...stored, ...values } });
    },
    { key: SETTINGS_KEY, values: patch },
  );
}

async function readSettings(): Promise<Record<string, unknown>> {
  return worker.evaluate(
    async (key) => (await chrome.storage.local.get(key))[key] ?? {},
    SETTINGS_KEY,
  );
}

async function openMessenger(route = '/messages/t/1/'): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`https://www.facebook.com${route}`);
  return page;
}

/** What the extension icon does: ask the Messenger tab to open or close the settings dialog. */
async function toggleSettingsModal(): Promise<void> {
  const answered = await worker.evaluate(async (type) => {
    for (const tab of await chrome.tabs.query({})) {
      if (tab.id === undefined) continue;
      try {
        const res = (await chrome.tabs.sendMessage(tab.id, { type })) as
          { ok?: boolean } | undefined;
        if (res?.ok) return true;
      } catch {
        // Not a Messenger tab
      }
    }
    return false;
  }, MSG_TOGGLE_SETTINGS_MODAL);
  expect(answered).toBe(true);
}

const root = (page: Page) => page.locator('html');
const mainBackground = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.querySelector('[role="main"]')!).backgroundColor);

test.describe('page scope', () => {
  /** A Facebook page with no Messenger on it: a top bar and a feed. */
  const FEED_HTML =
    '<!doctype html><html lang="en"><body><div role="banner"><div role="navigation" aria-label="Facebook"><a href="/">Home</a></div></div><div role="main"><p>Feed</p></div></body></html>';
  /** The Messenger workspace of the test page: its chat list and its conversation pane. */
  const WORKSPACE_HTML =
    '<div role="navigation" aria-label="Chats" style="width:300px;height:400px"><div role="grid"><div role="row"><a href="/messages/t/1/">Alice</a></div></div></div><div role="main" style="width:600px;height:400px"><div role="textbox" contenteditable="true"></div></div>';

  async function openFeed(route = '/'): Promise<Page> {
    const page = await context.newPage();
    await page.route('https://www.facebook.com/**', (r) =>
      r.fulfill({ contentType: 'text/html', body: FEED_HTML }),
    );
    await page.goto(`https://www.facebook.com${route}`);
    return page;
  }

  test('adds its styles on Messenger', async () => {
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    // The test page lists two chats
    await expect(page.locator('[data-mui-chat-card="true"]')).toHaveCount(2);
  });

  test('keeps every change on Messenger while a post or photo dialog changes the address over it', async () => {
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await expect(page.locator('[data-mui-chat-card="true"]')).toHaveCount(2);

    // Facebook opens a post over the conversation: the address names the post, Messenger stays under it
    await page.evaluate(() => history.pushState({}, '', '/groups/1/posts/2/'));
    await page.waitForTimeout(900);
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await expect(page.locator('[data-mui-chat-card="true"]')).toHaveCount(2);

    // and back to the conversation
    await page.evaluate(() => history.pushState({}, '', '/messages/t/2/'));
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await expect(page.locator('[data-mui-chat-card="true"]')).toHaveCount(2);
  });

  test('lets go when the address leaves Messenger and Messenger is no longer on the page', async () => {
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await page.evaluate(() => {
      document.querySelectorAll('[role="navigation"], [role="main"]').forEach((e) => e.remove());
      history.pushState({}, '', '/');
    });
    await expect(root(page)).not.toHaveAttribute('data-mui-plus', 'on');
  });

  test('turns on for Messenger that shows up at an address that is not a Messenger one', async () => {
    const page = await openFeed('/marketplace/inbox/');
    await page.waitForTimeout(600);
    await expect(root(page)).not.toHaveAttribute('data-mui-plus', 'on');

    await page.evaluate((html) => {
      document.querySelector('[role="main"]')!.remove();
      document.body.insertAdjacentHTML('beforeend', html);
    }, WORKSPACE_HTML);
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
  });

  test('does nothing on a Facebook page that is not Messenger', async () => {
    const page = await openFeed('/');
    await page.waitForTimeout(900);
    await expect(root(page)).not.toHaveAttribute('data-mui-plus', 'on');
  });
});

test.describe('themes', () => {
  const themes = [
    ['oled', 'rgb(0, 0, 0)'],
    ['midnight', 'rgb(11, 16, 32)'],
    ['graphite', 'rgb(18, 19, 21)'],
    ['mocha', 'rgb(20, 16, 14)'],
  ] as const;

  test('paints each dark theme with its own colours, live, and Native+ leaves the page alone', async () => {
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-skin', 'native-plus');
    expect(await mainBackground(page)).not.toBe('rgb(11, 16, 32)');

    for (const [skin, background] of themes) {
      await saveSettings({ skin });
      await expect(root(page)).toHaveAttribute('data-mui-skin', skin);
      await expect.poll(() => mainBackground(page), { message: skin }).toBe(background);
    }

    await saveSettings({ skin: 'native-plus' });
    await expect(root(page)).toHaveAttribute('data-mui-skin', 'native-plus');
    await expect.poll(() => mainBackground(page)).not.toBe('rgb(20, 16, 14)');
  });
});

test.describe('privacy auto mode', () => {
  test('blurs after the idle time and clears when the mouse moves', async () => {
    const page = await openMessenger();
    await saveSettings({
      privacyMode: 'auto',
      privacyIdleSeconds: 1,
      privacyBlurOnFocusLoss: false,
    });

    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on', { timeout: 5_000 });
    await page.mouse.move(240, 180);
    await expect(root(page)).not.toHaveAttribute('data-mui-privacy', 'on');
  });

  test('blurs when the window loses focus and clears when it comes back', async () => {
    const page = await openMessenger();
    await saveSettings({
      privacyMode: 'auto',
      privacyIdleSeconds: 0,
      privacyBlurOnFocusLoss: true,
    });
    await expect(root(page)).not.toHaveAttribute('data-mui-privacy', 'on');

    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on');

    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(root(page)).not.toHaveAttribute('data-mui-privacy', 'on');
  });

  test('does not blur when the user clicks into an iframe of the page', async () => {
    const page = await openMessenger();
    await saveSettings({
      privacyMode: 'auto',
      privacyIdleSeconds: 0,
      privacyBlurOnFocusLoss: true,
    });
    await page.evaluate(() => {
      const frame = document.createElement('iframe');
      frame.id = 'embedded';
      frame.srcdoc = '<button id="inside">x</button>';
      frame.style.cssText = 'position:fixed;right:10px;bottom:10px;width:200px;height:80px;';
      document.body.appendChild(frame);
    });

    // Just after loading, the extension itself puts the cursor in the message box (at 80 and
    // 260 ms): a click before that would have its focus taken back
    await page.waitForTimeout(400);
    await page.frameLocator('#embedded').locator('#inside').click();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('embedded');
    await page.waitForTimeout(300);
    await expect(root(page)).not.toHaveAttribute('data-mui-privacy', 'on');

    // A blur with no iframe involved still blurs
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on');
  });

  test('stays clear in Off mode when the window loses focus', async () => {
    const page = await openMessenger();
    await saveSettings({ privacyMode: 'off', privacyBlurOnFocusLoss: true });
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');

    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.waitForTimeout(300);
    await expect(root(page)).not.toHaveAttribute('data-mui-privacy', 'on');
  });
});

test.describe('privacy auto mode: new messages while blurred', () => {
  /** The blur the browser really computes for the first element matching the selector. */
  const filterOf = (page: Page, selector: string) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      return el ? getComputedStyle(el).filter : 'missing';
    }, selector);

  /** Opens Messenger in Auto mode and blurs it by taking window focus away. */
  async function openBlurred(): Promise<Page> {
    const page = await openMessenger();
    await saveSettings({
      privacyMode: 'auto',
      privacyIdleSeconds: 0,
      privacyBlurOnFocusLoss: true,
    });
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    // Away from every row: hovering a row is what reveals it
    await page.mouse.move(600, 5);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on');
    return page;
  }

  // Auto is nobody looking: a cursor left over a message must not keep it readable
  test('leaves nothing readable under the cursor or in the focused composer', async () => {
    const page = await openMessenger();
    await saveSettings({
      privacyMode: 'auto',
      privacyIdleSeconds: 0,
      privacyBlurOnFocusLoss: true,
    });
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    const row = '[role="main"] [role="row"]';
    const composer = '[role="main"] [role="textbox"]';
    await page.locator(composer).focus();
    await page.locator(row).first().hover();
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on');

    await expect.poll(() => filterOf(page, row)).toBe('blur(8px)');
    await expect.poll(() => filterOf(page, composer)).toBe('blur(5px)');
    await page.locator('[role="navigation"] [role="row"] a').first().hover();
    await expect.poll(() => filterOf(page, '[role="navigation"] [role="row"] a')).toBe('blur(8px)');
  });

  test('still lets the cursor reveal a row when the shield is On by hand', async () => {
    const page = await openMessenger();
    await saveSettings({ privacyMode: 'on' });
    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on');
    const row = '[role="main"] [role="row"]';
    await page.locator(row).first().hover();
    await expect.poll(() => filterOf(page, row)).toBe('none');
  });

  test('blurs a new message row and keeps the shield on', async () => {
    const page = await openBlurred();
    await page.evaluate(() => {
      const row = document.createElement('div');
      row.setAttribute('role', 'row');
      row.id = 'incoming';
      row.textContent = 'a new private message';
      document.querySelector('[role="main"] [role="grid"]')!.appendChild(row);
    });

    await expect.poll(() => filterOf(page, '#incoming')).toContain('blur');
    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on');
  });

  test('blurs messages that have no row role (end-to-end encrypted chats), including new ones', async () => {
    const page = await openMessenger();
    await saveSettings({
      privacyMode: 'auto',
      privacyIdleSeconds: 0,
      privacyBlurOnFocusLoss: true,
    });
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await page.mouse.move(600, 5);
    await page.evaluate(() => {
      document.querySelector('[role="main"] [role="grid"]')!.innerHTML =
        '<div role="article">earlier message</div>';
    });
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on');

    await page.evaluate(() => {
      const article = document.createElement('div');
      article.setAttribute('role', 'article');
      article.textContent = 'a new encrypted message';
      document.querySelector('[role="main"] [role="grid"]')!.appendChild(article);
    });

    // Without row roles, the whole message list is blurred as one piece
    await expect.poll(() => filterOf(page, '[role="main"] [role="grid"]')).toContain('blur');
  });

  test('keeps the next chat blurred after switching conversations', async () => {
    const page = await openBlurred();
    await page.evaluate(() => {
      const main = document.querySelector('[role="main"]')!;
      const next = document.createElement('div');
      next.setAttribute('role', 'grid');
      next.innerHTML = '<div role="row" id="other-chat">the other chat</div>';
      main.querySelector('[role="grid"]')!.replaceWith(next);
    });

    await expect.poll(() => filterOf(page, '#other-chat')).toContain('blur');
  });

  test('blurs a new conversation that appears in the chat list', async () => {
    const page = await openBlurred();
    await page.evaluate(() => {
      const row = document.createElement('div');
      row.setAttribute('role', 'row');
      row.innerHTML =
        '<div><a id="new-chat" href="/messages/t/3/"><span>Carol: preview</span></a></div>';
      document.querySelector('[role="navigation"] [role="grid"]')!.prepend(row);
    });

    await expect.poll(() => filterOf(page, '#new-chat')).toContain('blur');
  });

  test('does not count an incoming message as activity, so an idle blur stays', async () => {
    const page = await openMessenger();
    await saveSettings({
      privacyMode: 'auto',
      privacyIdleSeconds: 1,
      privacyBlurOnFocusLoss: false,
    });
    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on', { timeout: 5_000 });

    await page.evaluate(() => {
      const row = document.createElement('div');
      row.setAttribute('role', 'row');
      row.id = 'incoming-idle';
      row.textContent = 'arrives while nobody is here';
      document.querySelector('[role="main"] [role="grid"]')!.appendChild(row);
      document.title = '(1) Messenger';
    });

    await expect.poll(() => filterOf(page, '#incoming-idle')).toContain('blur');
    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on');
  });
});

test.describe('settings dialog', () => {
  const activeElementId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '');

  test('takes focus, keeps Tab inside, and gives focus back on Escape', async () => {
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await page.locator('[role="textbox"]').focus();

    await toggleSettingsModal();
    await expect(page.locator(`${MODAL_HOST} .mui-settings-card`)).toBeVisible();
    await expect.poll(() => activeElementId(page)).toBe('mui-settings-modal-host');

    const visited = new Set<string>();
    for (let i = 0; i < 45; i++) {
      await page.keyboard.press('Tab');
      expect(await activeElementId(page), `after ${i + 1} Tab presses`).toBe(
        'mui-settings-modal-host',
      );
      visited.add(
        await page.evaluate(() => {
          const inside = document.querySelector('#mui-settings-modal-host')?.shadowRoot
            ?.activeElement;
          return `${inside?.tagName}:${inside?.getAttribute('aria-label') ?? inside?.textContent ?? ''}`;
        }),
      );
    }
    expect(visited.size, 'Tab should move through the controls, not stay on one').toBeGreaterThan(
      5,
    );

    await page.keyboard.press('Escape');
    await expect(page.locator(MODAL_HOST)).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('role')))
      .toBe('textbox');
  });

  test('changes the theme and the privacy mode from the dialog and saves them', async () => {
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await toggleSettingsModal();
    const modal = page.locator(MODAL_HOST);

    await modal.getByRole('button', { name: 'Midnight' }).click();
    await expect(root(page)).toHaveAttribute('data-mui-skin', 'midnight');
    await expect.poll(() => mainBackground(page)).toBe('rgb(11, 16, 32)');

    await modal
      .getByRole('group', { name: 'Privacy shield' })
      .getByRole('button', { name: 'Auto' })
      .click();
    const idle = modal.getByLabel('Idle seconds');
    await idle.fill('1');
    await idle.press('Tab');
    await expect.poll(async () => (await readSettings()).privacyIdleSeconds).toBe(1);
    expect((await readSettings()).privacyMode).toBe('auto');
    expect((await readSettings()).skin).toBe('midnight');

    await page.keyboard.press('Escape');
    await expect(page.locator(MODAL_HOST)).toHaveCount(0);
    await expect(root(page)).toHaveAttribute('data-mui-privacy', 'on', { timeout: 6_000 });
  });
});

test.describe('reading width over the bubble gradient', () => {
  // A chat without a theme: a gradient behind the whole list, covered by solid rows. A theme with a
  // gradient wallpaper looks the same but for its see-through rows.
  async function addBackdrop(page: Page, rowColor: string): Promise<void> {
    await expect(root(page)).toHaveAttribute('data-mui-reading-width', 'compact');
    await page.evaluate((color) => {
      const grid = document.querySelector('[role="main"] [role="grid"]')!;
      const layer = document.createElement('div');
      layer.id = 'backdrop';
      layer.style.cssText =
        'flex:1;display:flex;flex-direction:column;background-image:linear-gradient(rgb(170,0,255),rgb(0,112,246))';
      grid.replaceWith(layer);
      layer.append(grid);
      for (const row of grid.querySelectorAll('[role="row"]')) {
        row.innerHTML = `<div style="height:40px;background:${color}"></div>`;
      }
    }, rowColor);
  }

  const pixel = async (page: Page, x: number, y: number): Promise<number[]> => {
    const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
    return page.evaluate(async (base64) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const canvas = new OffscreenCanvas(1, 1);
      const context = canvas.getContext('2d')!;
      context.drawImage(await createImageBitmap(new Blob([bytes], { type: 'image/png' })), 0, 0);
      return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
    }, png.toString('base64'));
  };

  test('paints it only as wide as the narrowed rows', async () => {
    await saveSettings({ readingWidth: 'compact' });
    const page = await openMessenger();
    await page.setViewportSize({ width: 1280, height: 720 });
    await addBackdrop(page, 'rgb(31, 31, 31)');
    const layer = page.locator('#backdrop');
    await expect(layer).toHaveCSS('background-repeat', 'no-repeat');

    const row = (await page.locator('[role="main"] [role="row"]').first().boundingBox())!;
    expect(row.width).toBe(580);
    const box = (await layer.boundingBox())!;
    const white = [255, 255, 255];
    // Nothing beside the rows, on either side, and still the gradient where no row covers it
    expect(await pixel(page, row.x - 4, row.y + 20)).toEqual(white);
    expect(await pixel(page, row.x + row.width + 3, row.y + 20)).toEqual(white);
    expect(await pixel(page, row.x + 290, box.y + box.height - 10)).not.toEqual(white);

    await saveSettings({ readingWidth: 'full' });
    await expect(layer).toHaveCSS('background-size', 'auto');
  });

  test('leaves no frame of it around blurred messages, at any width', async () => {
    await saveSettings({ readingWidth: 'compact', privacyMode: 'on' });
    const page = await openMessenger();
    await addBackdrop(page, 'rgb(31, 31, 31)');
    const layer = page.locator('#backdrop');
    await expect(layer).toHaveCSS('background-size', '0px 0px');
    await saveSettings({ readingWidth: 'full' });
    await expect(root(page)).toHaveAttribute('data-mui-reading-width', 'full');
    await expect(layer).toHaveCSS('background-size', '0px 0px');

    // A row revealed by hand has its bubbles in colour again, and only that row
    const rows = page.locator('[role="main"] [role="row"]');
    await rows.first().hover();
    await expect(rows.first()).toHaveCSS('background-image', /gradient/);
    await expect(rows.nth(1)).toHaveCSS('background-image', 'none');

    await saveSettings({ privacyMode: 'off' });
    await expect(layer).toHaveCSS('background-size', 'auto');
  });

  test('leaves a theme whose rows are see-through full width', async () => {
    await saveSettings({ readingWidth: 'compact' });
    const page = await openMessenger();
    await addBackdrop(page, 'transparent');
    await page.waitForTimeout(600);
    await expect(page.locator('#backdrop')).toHaveCSS('background-size', 'auto');
  });
});

test.describe('custom stickers', () => {
  // Older versions kept the library in the page's IndexedDB, which outlives the page.
  test.afterEach(async () => {
    for (const page of context.pages()) {
      if (!page.url().startsWith('https://www.facebook.com')) continue;
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            const request = indexedDB.deleteDatabase('mui_stickers');
            request.onsuccess = request.onerror = request.onblocked = () => resolve();
          }),
      );
    }
  });

  /** A white photo with a red square, as a PNG: the plain background should be cut away. */
  const photo = async (page: Page): Promise<Buffer> => {
    const base64 = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 200;
      c.height = 160;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 200, 160);
      ctx.fillStyle = '#d81e1e';
      ctx.fillRect(60, 40, 80, 80);
      return c.toDataURL('image/png').split(',')[1];
    });
    return Buffer.from(base64, 'base64');
  };

  /** Adds what Messenger has around a sticker: the composer button, the picker and a paste target. */
  async function addStickerPicker(page: Page): Promise<void> {
    await page.evaluate(() => {
      document.documentElement.lang = 'en';
      const main = document.querySelector('[role="main"]')!;
      main.insertAdjacentHTML(
        'beforeend',
        '<div role="button" tabindex="0" id="sticker-btn" aria-label="Choose a sticker">S</div>',
      );
      const w = window as unknown as {
        __pasted: Array<{ type: string; size: number }>;
        __sent: number;
      };
      w.__pasted = [];
      w.__sent = 0;
      document.querySelector('[role="textbox"]')!.addEventListener('paste', (event) => {
        for (const f of (event as ClipboardEvent).clipboardData?.files ?? []) {
          w.__pasted.push({ type: f.type, size: f.size });
        }
        const send = document.createElement('div');
        send.setAttribute('role', 'button');
        send.setAttribute('aria-label', 'Press enter to send');
        send.addEventListener('click', () => (w.__sent += 1));
        main.appendChild(send);
      });
      // What Messenger does when a sticker is tapped in an encrypted chat: download its picture.
      document.addEventListener('click', (event) => {
        if (!(event.target as Element).closest('#native-tile')) return;
        const w2 = window as unknown as { __got?: unknown; __gotError?: string };
        window
          .fetch('https://scontent.test.fbcdn.net/v/t39/sticker.webp', {})
          .then(async (r) => {
            const b = await r.blob();
            w2.__got = {
              type: b.type,
              size: b.size,
              head: Array.from(new Uint8Array(await b.arrayBuffer()).slice(0, 4)),
            };
          })
          .catch((e) => (w2.__gotError = String(e)));
      });
      document.getElementById('sticker-btn')!.addEventListener('click', () => {
        if (document.getElementById('popup')) return;
        document.body.insertAdjacentHTML(
          'beforeend',
          `<div id="popup" role="dialog" style="position:fixed;left:20px;bottom:80px;width:360px;background:#242526;color:#fff">
            <div class="head"><div role="tablist"><div role="tab" aria-selected="true">A</div><div role="tab">B</div></div></div>
            <div id="native-grid" style="height:480px"><div role="button" tabindex="0" id="native-tile" aria-label="Wave sticker"><img alt="" src="data:," /></div><img alt="" src="data:," /><img alt="" src="data:," /><img alt="" src="data:," /></div>
          </div>`,
        );
      });
    });
  }

  test('shows stickers saved by an older version on facebook.com on messenger.com too', async () => {
    const openPicker = async (page: Page) => {
      await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
      await addStickerPicker(page);
      await page.click('#sticker-btn');
      await page.locator('[data-mui-sticker-tab]').click();
    };
    const facebook = await openMessenger();
    await facebook.evaluate(
      (base64) =>
        new Promise<void>((resolve, reject) => {
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          const request = indexedDB.open('mui_stickers', 1);
          request.onupgradeneeded = () =>
            request.result.createObjectStore('stickers', { keyPath: 'id' });
          request.onsuccess = () => {
            const tx = request.result.transaction('stickers', 'readwrite');
            const blob = new Blob([bytes], { type: 'image/png' });
            tx.objectStore('stickers').put({
              id: 'old',
              blob,
              width: 200,
              height: 160,
              createdAt: 1,
            });
            tx.oncomplete = () => resolve(void request.result.close());
          };
          request.onerror = () => reject(request.error);
        }),
      (await photo(facebook)).toString('base64'),
    );
    await openPicker(facebook);
    await expect(facebook.locator('.mui-st-item img')).toHaveCount(1);

    await context.route('https://www.messenger.com/**', (r) =>
      r.fulfill({ contentType: 'text/html', body: PAGE_HTML }),
    );
    const messenger = await context.newPage();
    await messenger.goto('https://www.messenger.com/t/1/');
    await openPicker(messenger);
    const shared = messenger.locator('.mui-st-item img');
    await expect(shared).toHaveCount(1);
    await expect.poll(() => shared.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(200);
    await messenger.close();
    await context.unroute('https://www.messenger.com/**');
  });

  test('adds a sticker from a photo, keeps it, and sends it into the composer', async () => {
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await addStickerPicker(page);

    await page.click('#sticker-btn');
    const tab = page.locator('[data-mui-sticker-tab]');
    await expect(tab).toBeVisible();
    await expect(page.locator('#packs, [role="tablist"]').first()).toContainText('A');
    await tab.click();
    await expect(page.locator('#native-grid')).toBeHidden();
    await expect(page.locator('.mui-st-add')).toBeVisible();

    await page.setInputFiles('[data-mui-sticker-input]', {
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: await photo(page),
    });
    // The picture opens in the editor first; nothing is saved until Add.
    await expect(page.locator('.mui-se')).toBeVisible();
    await expect(page.locator('.mui-st-item')).toHaveCount(0);
    await expect(page.locator('[data-mode="outlined"]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('.mui-se [data-act="done"]').click();
    const item = page.locator('.mui-st-item img');
    await expect(item).toHaveCount(1);
    await expect
      .poll(() => item.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(80);

    // The cut-out has a see-through corner and a white outline right next to the red square.
    const pixels = await item.evaluate((img: HTMLImageElement) => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      return {
        corner: at(0, 0),
        centre: at(Math.floor(c.width / 2), Math.floor(c.height / 2)),
        w: c.width,
        h: c.height,
      };
    });
    expect(pixels.corner[3]).toBe(0);
    expect(pixels.centre.slice(0, 3)).toEqual([216, 30, 30]);
    expect(pixels.w).toBeLessThan(120); // trimmed from 200px wide down to the square plus its outline

    // Closing and reopening the picker reads the sticker back from storage.
    await page.evaluate(() => document.getElementById('popup')?.remove());
    await page.click('#sticker-btn');
    await page.locator('[data-mui-sticker-tab]').click();
    await expect(page.locator('.mui-st-item img')).toHaveCount(1);

    await page.locator('.mui-st-item').click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __sent: number }).__sent))
      .toBe(1);
    const pasted = await page.evaluate(
      () => (window as unknown as { __pasted: Array<{ type: string; size: number }> }).__pasted,
    );
    expect(pasted).toHaveLength(1);
    // A chat that is not encrypted gets a small WebP, which Messenger shows with its transparency.
    expect(pasted[0].type).toBe('image/webp');
    expect(pasted[0].size).toBeGreaterThan(50);
    // and says why, in the panel
    await expect(page.locator('.mui-st-hint')).toContainText(/end-to-end|đầu cuối/);
  });

  test('the editor offers Original, No outline and Outlined, rotate and a crop box', async () => {
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await addStickerPicker(page);
    await page.click('#sticker-btn');
    await page.locator('[data-mui-sticker-tab]').click();
    await page.setInputFiles('[data-mui-sticker-input]', {
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: await photo(page),
    });

    const modes = page.locator('.mui-se [data-mode]');
    await expect(modes).toHaveCount(3);
    await expect(modes.locator('span')).toHaveText(['Original', 'No outline', 'Outlined']);
    // square buttons, icon above the name
    for (const box of await modes.evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        const icon = e.querySelector('svg')!.getBoundingClientRect();
        const label = e.querySelector('span')!.getBoundingClientRect();
        return { w: r.width, h: r.height, iconAboveLabel: icon.bottom <= label.top + 1 };
      }),
    )) {
      expect(Math.abs(box.w - box.h)).toBeLessThan(2);
      expect(box.iconAboveLabel).toBe(true);
    }

    await page.locator('[data-mode="original"]').click();
    await page.locator('[data-act="rotate-right"]').click();

    // Zoom in, then drag the picture with the real mouse and let go far outside the dialog.
    await page.locator('.mui-se-zoom-input').fill('2');
    const frame = page.locator('.mui-se-frame');
    const at = (await frame.boundingBox())!;
    const x = at.x + at.width / 2;
    const y = at.y + at.height / 2;
    const canvasLeft = (): Promise<string> =>
      page.locator('.mui-se-canvas').evaluate((el) => (el as HTMLElement).style.left);
    const before = await canvasLeft();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(frame).toHaveAttribute('data-dragging', 'true');
    await page.mouse.move(x - 150, y, { steps: 6 });
    const moved = await canvasLeft();
    expect(moved).not.toBe(before);
    await page.mouse.move(8, 8, { steps: 6 }); // well outside the dialog
    await page.mouse.up();
    await expect(frame).not.toHaveAttribute('data-dragging', 'true');
    // it let go: moving the mouse back over the frame no longer moves the picture
    const parked = await canvasLeft();
    await page.mouse.move(x, y, { steps: 4 });
    expect(await canvasLeft()).toBe(parked);

    await page.locator('.mui-se [data-act="done"]').click();
    const item = page.locator('.mui-st-item img');
    await expect(item).toHaveCount(1);
    const size = await item.evaluate((img: HTMLImageElement) => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      return {
        w: c.width,
        h: c.height,
        // the mouse went to the top-left of the page, so the frame ended at the picture's bottom-right
        corner: Array.from(ctx.getImageData(c.width - 1, c.height - 1, 1, 1).data),
      };
    });
    expect(size.w).toBeLessThan(160);
    expect(size.h).toBeLessThan(200);
    expect(size.w).toBeGreaterThan(60);
    expect(size.corner).toEqual([255, 255, 255, 255]); // Original keeps the white background
  });

  /** Makes one sticker through the editor, then taps it in the library. */
  async function addOneAndTap(page: Page): Promise<void> {
    await page.click('#sticker-btn');
    await page.locator('[data-mui-sticker-tab]').click();
    await page.setInputFiles('[data-mui-sticker-input]', {
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: await photo(page),
    });
    await page.locator('[data-mode="cutout"]').click();
    await page.locator('.mui-se [data-act="done"]').click();
    await expect(page.locator('.mui-st-item')).toHaveCount(1);
    await page.locator('.mui-st-item').click();
  }

  async function openEncryptedChat(withGate: boolean): Promise<Page> {
    const page = await context.newPage();
    await page.addInitScript((gate) => {
      // What Messenger's page offers: its module loader, asked for the "receiver fetches" switch.
      if (gate) {
        (window as unknown as { require: unknown }).require = (name: string) =>
          name === 'gkx' ? () => false : undefined;
      }
    }, withGate);
    await page.goto('https://www.facebook.com/messages/e2ee/t/1/');
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await addStickerPicker(page);
    return page;
  }

  test('in an encrypted chat the picture is handed to Messenger as the sticker it downloads', async () => {
    const page = await openEncryptedChat(true);
    await addOneAndTap(page);

    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __got?: unknown }).__got))
      .toBeTruthy();
    const got = await page.evaluate(
      () => (window as unknown as { __got: { type: string; size: number; head: number[] } }).__got,
    );
    expect(got.type).toBe('image/png');
    expect(got.head).toEqual([137, 80, 78, 71]); // our PNG, not the sticker from the CDN
    expect(got.size).toBeGreaterThan(100);
    // and nothing was pasted into the composer as a photo
    expect(
      await page.evaluate(() => (window as unknown as { __pasted: unknown[] }).__pasted.length),
    ).toBe(0);
  });

  test('the same tap only swaps once: the next download is left alone', async () => {
    const page = await openEncryptedChat(true);
    await addOneAndTap(page);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __got?: unknown }).__got))
      .toBeTruthy();
    const error = await page.evaluate(() =>
      window
        .fetch('https://scontent.test.fbcdn.net/v/t39/other.webp', {})
        .then(() => 'answered')
        .catch(() => 'real network call'),
    );
    expect(error).toBe('real network call'); // not answered with our picture
  });

  test('without the switch Messenger exposes, the picture is pasted as a photo instead', async () => {
    const page = await openEncryptedChat(false);
    await addOneAndTap(page);
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __pasted: unknown[] }).__pasted.length),
      )
      .toBe(1);
    expect(
      await page.evaluate(() => (window as unknown as { __got?: unknown }).__got),
    ).toBeUndefined();
  });

  test('the editor is a big dialog in the middle of the page and Escape closes it', async () => {
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await addStickerPicker(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.click('#sticker-btn');
    await page.locator('[data-mui-sticker-tab]').click();
    await page.setInputFiles('[data-mui-sticker-input]', {
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: await photo(page),
    });
    const card = page.locator('.mui-se');
    await expect(page.locator('.mui-se [data-mode]')).toHaveCount(3);
    await expect(card).toHaveAttribute('role', 'dialog');

    const box = (await card.boundingBox())!;
    expect(box.width).toBeGreaterThan(500);
    expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThan(2); // centred across the window
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(800);
    // nothing to scroll inside it
    expect(await card.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    // the frame is far bigger than the old 230px one
    const frame = (await page.locator('.mui-se-frame').boundingBox())!;
    expect(frame.width).toBeGreaterThan(300);
    expect(Math.abs(frame.width - frame.height)).toBeLessThan(2); // a square frame

    await page.keyboard.press('Escape');
    await expect(page.locator('.mui-se-overlay')).toHaveCount(0);
    await expect(page.locator('.mui-st-item')).toHaveCount(0);
  });

  test('Cancel leaves the library empty', async () => {
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await addStickerPicker(page);
    await page.click('#sticker-btn');
    await page.locator('[data-mui-sticker-tab]').click();
    await page.setInputFiles('[data-mui-sticker-input]', {
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: await photo(page),
    });
    await page.locator('.mui-se [data-act="cancel"]').click();
    await expect(page.locator('.mui-se')).toHaveCount(0);
    await expect(page.locator('.mui-st-item')).toHaveCount(0);
    await expect(page.locator('.mui-st-add')).toBeVisible();
  });

  test('does not add the tab when the setting is off', async () => {
    await saveSettings({ customStickers: false });
    const page = await openMessenger();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await addStickerPicker(page);
    await page.click('#sticker-btn');
    await expect(page.locator('#popup')).toBeVisible();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-mui-sticker-tab]')).toHaveCount(0);
  });

  /** Opens the editor on a photo, with the Messenger pieces the picker needs around it. */
  async function openEditor(page: Page): Promise<void> {
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await addStickerPicker(page);
    await page.click('#sticker-btn');
    await page.locator('[data-mui-sticker-tab]').click();
    await page.setInputFiles('[data-mui-sticker-input]', {
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: await photo(page),
    });
    await expect(page.locator('.mui-se-ai')).toBeVisible();
  }

  test('asks before it downloads the background-removal model, and nothing is fetched on "Not now"', async () => {
    const page = await openMessenger();
    const requested: string[] = [];
    context.on('request', (request) => {
      if (request.url().includes('staticimgly.com')) requested.push(request.url());
    });
    await openEditor(page);

    await page.locator('[data-act="remove"]').click();
    const row = page.locator('.mui-se-ai');
    await expect(row).toHaveAttribute('data-state', 'asking');
    await expect(row).toContainText('44 MB');
    await page.locator('[data-act="not-now"]').click();
    await expect(row).toHaveAttribute('data-state', 'ready');
    await page.waitForTimeout(300);
    expect(requested).toEqual([]);
    await page.screenshot({ path: 'test-results/ai-row.png' });
  });

  // Downloads the 44 MB model from the library's host, so it only runs when asked for:
  //   MUI_E2E_MODEL=1 npx playwright test -g "background-removal model"
  test('removes the background with the real model, and does not ask again the second time', async () => {
    test.skip(!process.env.MUI_E2E_MODEL, 'set MUI_E2E_MODEL=1 to download the model and run it');
    test.setTimeout(240_000);
    const page = await openMessenger();
    await openEditor(page);
    const row = page.locator('.mui-se-ai');

    await page.locator('[data-act="remove"]').click();
    await page.locator('[data-act="download"]').click();
    await expect(row).toHaveAttribute('data-state', 'done', { timeout: 200_000 });
    await expect(page.locator('.mui-se-hint')).toContainText('Adjust the crop');

    // the picture the editor now shows has see-through pixels around the subject
    const alpha = await page.locator('.mui-se-canvas').evaluate((canvas) => {
      const c = canvas as HTMLCanvasElement;
      const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let clear = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] === 0) clear += 1;
      return { clear, total: data.length / 4 };
    });
    expect(alpha.clear).toBeGreaterThan(alpha.total * 0.1);
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'test-results/ai-done.png' });

    // the model is kept: another picture goes straight to work, with no question
    await page.locator('[data-act="done"]').click();
    await expect(page.locator('.mui-se-overlay')).toHaveCount(0);
    await page.setInputFiles('[data-mui-sticker-input]', {
      name: 'photo2.png',
      mimeType: 'image/png',
      buffer: await photo(page),
    });
    await expect(row).toBeVisible();
    await page.locator('[data-act="remove"]').click();
    await expect(row).toHaveAttribute('data-state', 'done', { timeout: 120_000 });
  });
});

test.describe("photo viewer in an encrypted chat (Messenger's own viewer)", () => {
  /**
   * Puts photos in the chat and makes a click on one open what Messenger opens in an encrypted chat:
   * a full-screen layer with the big photo, a strip of thumbnails and a Close button. It has no
   * address of its own and no dialog role.
   */
  async function addPhotosAndViewer(page: Page, colours: string[]): Promise<void> {
    await page.evaluate(async (list) => {
      const row = document.querySelector('[role="main"] [role="row"]')!;
      const urls: string[] = [];
      for (const colour of list) {
        const canvas = document.createElement('canvas');
        canvas.width = 560;
        canvas.height = 420;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, 560, 420);
        const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), 'image/png'));
        const url = URL.createObjectURL(blob);
        urls.push(url);
        const wrap = document.createElement('div');
        wrap.setAttribute('role', 'button');
        wrap.tabIndex = 0;
        const img = document.createElement('img');
        img.src = url;
        img.style.cssText = 'width:280px;height:210px;display:block';
        wrap.appendChild(img);
        wrap.addEventListener('click', () => {
          if (document.getElementById('viewer')) return;
          const layer = document.createElement('div');
          layer.id = 'viewer';
          layer.style.cssText =
            'position:fixed;inset:0;z-index:50;background:#111;display:flex;align-items:center;justify-content:center';
          layer.innerHTML = `<img id="viewer-photo" src="${url}" style="max-width:70vw;max-height:80vh"><button id="viewer-close" aria-label="Close" style="position:fixed;top:12px;right:12px">x</button><div style="position:fixed;bottom:12px;display:flex;gap:8px">${urls
            .map(
              (u, i) =>
                `<button aria-label="View photo ${i + 1} of ${list.length}"><img src="${u}" width="36" height="36"></button>`,
            )
            .join('')}</div>`;
          document.body.appendChild(layer);
          layer.querySelector('#viewer-close')!.addEventListener('click', () => layer.remove());
        });
        row.appendChild(wrap);
      }
    }, colours);
  }

  test('lets Messenger open its own viewer, and adds zoom and rotate to it', async () => {
    const page = await openMessenger('/messages/e2ee/t/1/');
    await addPhotosAndViewer(page, ['#c0392b', '#27ae60', '#2980b9']);
    await page.locator('[role="main"] [role="button"] img').nth(1).click();

    // Messenger's viewer is what opens: the extension no longer puts a viewer of its own over it
    await expect(page.locator('#viewer')).toBeVisible();
    await expect(page.locator('#mui-lightbox-modal')).toHaveCount(0);

    const rail = page.locator('#mui-media-controls');
    await expect(rail).toBeVisible();
    const photo = page.locator('#viewer-photo');
    await expect(photo).toHaveAttribute('data-mui-lightbox-img', 'true');

    // the rail's buttons zoom and rotate Messenger's photo
    await rail.locator('[aria-label="Zoom in"]').click();
    await rail.locator('[aria-label="Rotate 90 degrees"]').click();
    await expect(rail.locator('.mui-ml-zoom')).toHaveText('140%');
    const transform = await photo.evaluate((el) => (el as HTMLElement).style.transform);
    expect(transform).toContain('scale(1.4)');
    expect(transform).toContain('rotate(90deg)');

    // the wheel zooms it too
    const box = (await photo.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -400);
    await expect(rail.locator('.mui-ml-zoom')).not.toHaveText('140%');
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'test-results/native-viewer-rail.png' });

    // closing Messenger's viewer takes the rail away
    await page.locator('#viewer-close').click();
    await expect(page.locator('#mui-media-controls')).toHaveCount(0);
  });

  test('puts no rail on a photo of the chat that is not open in the viewer', async () => {
    const page = await openMessenger('/messages/e2ee/t/1/');
    await addPhotosAndViewer(page, ['#c0392b', '#27ae60']);
    await page.waitForTimeout(700);
    await expect(page.locator('#mui-media-controls')).toHaveCount(0);
    await expect(page.locator('[data-mui-lightbox-img]')).toHaveCount(0);
  });

  test('leaves a photo viewer that opens over something that is not a conversation alone', async () => {
    const page = await openMessenger('/messages/e2ee/t/1/');
    await addPhotosAndViewer(page, ['#c0392b']);
    // Facebook shows a post's photo over the Messenger workspace: the address is the post's
    await page.evaluate(() => history.pushState({}, '', '/photo/?fbid=1'));
    await page.locator('[role="main"] [role="button"] img').first().click();
    await expect(page.locator('#viewer')).toBeVisible();
    await page.waitForTimeout(700);
    await expect(page.locator('#mui-media-controls')).toHaveCount(0);
  });
});

test.describe('messenger.com', () => {
  const HTML = `<!doctype html><html lang="en"><body style="margin:0;display:flex">
    <div role="navigation" aria-label="Inbox switcher" style="width:52px;flex-shrink:0">
        <a href="/t/1/?mw=chats" style="display:block;width:44px;height:44px"><svg width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8"/></svg></a>
        <a href="/requests/">R</a><a href="/archived/">A</a>
        <button id="widen" onclick="const n = this.parentElement; n.style.width = n.style.width === '240px' ? '52px' : '240px'">&gt;</button>
      </div>
      <div role="navigation" aria-label="Thread list" style="flex:1 1 300px;min-width:300px;max-width:480px;margin-left:16px">
          <h1>Chats</h1>
          <div style="padding:0 16px">
          <label style="display:flex;align-items:center;width:268px;height:36px;padding-left:12px">
            <svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/></svg>
            <input type="search" placeholder="Search Messenger">
          </label>
          </div>
          <div role="grid">
            <div role="row"><a href="/t/1/"><img alt="" width="48" height="48" src="data:,"><span>Alice</span></a></div>
            <div role="row"><a href="/e2ee/t/2/"><img alt="" width="48" height="48" src="data:,"><span>Bob</span></a></div>
          </div>
        </div>
    <div role="main" style="flex:1 1 616px;min-width:0"><div role="grid"><div role="row">hello</div></div>
      <div role="textbox" contenteditable="true"></div></div></body></html>`;

  test('gives the chat list the same height as the chat', async () => {
    await saveSettings({ leftSidebarCollapsed: false });
    const page = await openStandalone();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    const list = page.locator('[aria-label="Thread list"]');
    await expect(list).toHaveAttribute('data-mui-left-surface', 'true');
    const main = (await page.locator('[role="main"]').boundingBox())!;
    await expect.poll(async () => (await list.boundingBox())!.height).toBe(main.height);
    expect((await list.boundingBox())!.y).toBe(main.y);
    // The page's own 16px between the icon column and the list stays
    const column = (await page.locator('[aria-label="Inbox switcher"]').boundingBox())!;
    expect((await list.boundingBox())!.x - (column.x + column.width)).toBe(16);
  });

  test('lifts the icons of the folded icon column, and whole rows of the open one', async () => {
    await saveSettings({ leftSidebarCollapsed: false });
    const page = await openStandalone();
    const column = page.locator('[aria-label="Inbox switcher"]');
    await expect(column).toHaveAttribute('data-mui-switcher', 'collapsed');
    const link = column.locator('a').first();
    const scale = (target: typeof link) =>
      target.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
    await link.hover();
    await expect.poll(() => scale(link.locator('svg'))).toBeGreaterThan(1.2);
    expect(await scale(link)).toBe(1);

    await page.click('#widen');
    await expect(column).toHaveAttribute('data-mui-switcher', 'expanded');
    await link.hover();
    await expect.poll(() => scale(link)).toBeGreaterThan(1);
    await expect.poll(() => scale(link.locator('svg'))).toBeCloseTo(1, 2);
  });

  test('leaves the icon column to open and close at once, as the page does', async () => {
    await saveSettings({ leftSidebarCollapsed: false, moreAnimation: true });
    const page = await openStandalone();
    const column = page.locator('[aria-label="Inbox switcher"]');
    await expect(column).toHaveAttribute('data-mui-switcher', 'collapsed');

    for (const [to, state] of [
      [240, 'expanded'],
      [52, 'collapsed'],
    ] as const) {
      // The width in the first painted frames after the click
      const seen = await page.evaluate(async () => {
        const column = document.querySelector('[aria-label="Inbox switcher"]')!;
        (document.getElementById('widen') as HTMLElement).click();
        const widths: number[] = [];
        for (let i = 0; i < 5; i++) {
          await new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));
          widths.push(column.getBoundingClientRect().width);
        }
        return widths;
      });
      expect(seen).toEqual([to, to, to, to, to]);
      await expect(column).toHaveAttribute('data-mui-switcher', state);
    }
  });

  test('opens a list that was folded on load straight to its own width', async () => {
    await saveSettings({ leftSidebarCollapsed: true });
    const page = await openStandalone('/t/1/');
    await expect(root(page)).toHaveAttribute('data-mui-left-collapsed', 'true');
    const list = page.locator('[aria-label="Thread list"]');
    await expect.poll(async () => (await list.boundingBox())!.width).toBe(92);

    // Every frame of an opening or closing: the list's width and where the magnifier is
    const toggle = () =>
      page.evaluate(async () => {
        const list = document.querySelector('[aria-label="Thread list"]')!;
        const icon = list.querySelector('svg')!;
        const seen: Array<{ width: number; icon: number }> = [];
        const sample = () =>
          seen.push({
            width: list.getBoundingClientRect().width,
            icon: icon.getBoundingClientRect().x,
          });
        sample();
        (list.querySelector('h1') as HTMLElement).click();
        const start = performance.now();
        await new Promise<void>((done) => {
          const step = () => {
            sample();
            if (performance.now() - start < 1100) requestAnimationFrame(step);
            else done();
          };
          requestAnimationFrame(step);
        });
        return seen;
      });

    let open = 0;
    for (const closing of [false, true]) {
      const frames = await toggle();
      const widths = frames.map((f) => f.width);
      const end = widths.at(-1)!;
      // Open, the list takes its share of the spare width, as on messenger.com
      if (!closing) expect((open = end)).toBeGreaterThan(300);
      else expect(end).toBe(92);
      // Never past either end, so never back again
      expect(Math.min(...widths)).toBeGreaterThanOrEqual(91.5);
      expect(Math.max(...widths)).toBeLessThanOrEqual(open + 0.5);
      // The magnifier goes straight from where it was to where it ends up
      const ends = [frames[0].icon, frames.at(-1)!.icon];
      const icons = frames.map((f) => f.icon);
      expect(Math.min(...icons)).toBeGreaterThanOrEqual(Math.min(...ends) - 1.5);
      expect(Math.max(...icons)).toBeLessThanOrEqual(Math.max(...ends) + 1.5);
    }
  });

  test('folds requests, the archive and Marketplace like the chat list, across tabs', async () => {
    await saveSettings({ leftSidebarCollapsed: true });
    const page = await openStandalone('/t/1/');
    await expect(root(page)).toHaveAttribute('data-mui-left-collapsed', 'true');
    const list = page.locator('[aria-label="Thread list"]');

    // Messenger swaps the list in place; requests have a back button ahead of a title of their own
    const seen = await page.evaluate(async () => {
      const states = new Set<string>();
      const root = document.documentElement;
      new MutationObserver(() => states.add(root.getAttribute('data-mui-left-collapsed')!)).observe(
        root,
        { attributeFilter: ['data-mui-left-collapsed'] },
      );
      history.pushState({}, '', '/requests/t/1/');
      const list = document.querySelector('[aria-label="Thread list"]')!;
      list.querySelector('input')!.closest('div')!.remove();
      const header = document.createElement('div');
      header.style.cssText = 'display:flex;height:44px;padding-left:12px';
      header.innerHTML =
        '<div id="back" style="width:40px"><button aria-label="Back">&lt;</button></div><div><h1 style="margin:0">Tin nhắn đang chờ</h1></div>';
      list.querySelector('h1')!.replaceWith(header);
      await new Promise((r) => setTimeout(r, 900));
      return [...states];
    });
    expect(seen).not.toContain('false');

    const title = list.locator('h1');
    await expect(title).toHaveAttribute('data-mui-chats-heading', 'true');
    // The button that widens it again fits in the folded list
    const folded = (await list.boundingBox())!;
    expect(folded.width).toBe(92);
    const at = (await title.boundingBox())!;
    expect(at.x + 10 + 36).toBeLessThanOrEqual(folded.x + 92);
    // The icon column already leads back to the chats
    const back = page.locator('#back');
    await expect(back).toBeHidden();

    await title.click({ position: { x: 20, y: 10 }, force: true });
    await expect(root(page)).toHaveAttribute('data-mui-left-collapsed', 'false');
    await expect(back).toBeHidden();
    await expect.poll(async () => (await list.boundingBox())!.width).toBeGreaterThan(300);

    await title.click({ force: true });
    await expect(root(page)).toHaveAttribute('data-mui-left-collapsed', 'true');
    await expect.poll(async () => (await list.boundingBox())!.width).toBe(92);
  });

  test('keeps the fold button still while a side list folds and opens', async () => {
    await saveSettings({});
    const page = await openStandalone('/marketplace/t/1/');
    await page.evaluate(() => {
      const list = document.querySelector('[aria-label="Thread list"]')!;
      list.querySelector('input')!.closest('div')!.remove();
      const header = document.createElement('header');
      header.style.cssText =
        'display:flex;align-items:center;min-height:32px;padding:12px 16px 4px';
      header.innerHTML = '<h1 style="margin:0;font-size:14px">Marketplace</h1>';
      list.querySelector('h1')!.replaceWith(header);
    });
    const title = page.locator('[aria-label="Thread list"] h1');
    await expect(title).toHaveAttribute('data-mui-chats-heading', 'true');

    const heights = async (): Promise<number[]> =>
      page.evaluate(async () => {
        const seen = new Set<number>();
        const title = document.querySelector('[aria-label="Thread list"] h1') as HTMLElement;
        title.click();
        for (let i = 0; i < 45; i += 1) {
          await new Promise(requestAnimationFrame);
          const box = title.getBoundingClientRect();
          seen.add(Math.round(box.y + box.height / 2));
        }
        return [...seen];
      });
    expect(await heights()).toHaveLength(1);
    await page.waitForTimeout(300);
    expect(await heights()).toHaveLength(1);
  });

  test('styles search results that show while the folded list is still opening', async () => {
    await saveSettings({ leftSidebarCollapsed: true });
    const page = await openStandalone('/t/1/');
    await page.setViewportSize({ width: 1600, height: 800 });
    await expect(root(page)).toHaveAttribute('data-mui-left-collapsed', 'true');
    // Contacts already in memory: the results are there at once, and nothing changes after them
    await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('[aria-label="Thread list"] input')!;
      input.addEventListener(
        'focus',
        () => {
          const box = input.getBoundingClientRect();
          const portal = document.createElement('div');
          portal.id = 'results';
          portal.style.cssText = `position:absolute;left:16px;top:${box.bottom + 8}px;width:420px;background:rgb(31,31,31)`;
          portal.innerHTML =
            '<ul id="hits" role="listbox" style="height:200px;margin:0"><li role="option">Huy</li></ul>';
          input.setAttribute('aria-controls', 'hits');
          input.setAttribute('aria-expanded', 'true');
          document.body.append(portal);
        },
        { once: true },
      );
    });
    await page.locator('[aria-label="Thread list"] input').click({ force: true });
    await expect(root(page)).toHaveAttribute('data-mui-left-collapsed', 'false');
    await expect(page.locator('#results')).toHaveAttribute('data-mui-search-panel', 'true', {
      timeout: 1500,
    });
  });

  test('eases the chat list narrower and wider with the info panel', async () => {
    await saveSettings({ leftSidebarCollapsed: false });
    const page = await openStandalone('/t/1/');
    await page.evaluate(() => {
      const main = document.querySelector<HTMLElement>('[role="main"]')!;
      const info = document.createElement('button');
      info.id = 'info';
      info.setAttribute('aria-label', 'Conversation information');
      info.setAttribute('aria-expanded', 'false');
      info.textContent = 'i';
      // messenger.com divides the row anew while its panel is open
      info.addEventListener('click', () => {
        const opening = info.getAttribute('aria-expanded') !== 'true';
        info.setAttribute('aria-expanded', String(opening));
        main.style.flex = opening ? '3 1 932px' : '1 1 616px';
      });
      main.prepend(info);
    });
    await expect(page.locator('#info')).toHaveAttribute('data-mui-info-btn', 'true');
    const list = page.locator('[aria-label="Thread list"]');
    const width = async (): Promise<number> => (await list.boundingBox())!.width;
    const wide = await width();

    const framesAfterClick = async (): Promise<number[]> =>
      page.evaluate(async () => {
        const list = document.querySelector('[aria-label="Thread list"]')!;
        const seen = new Set<number>();
        (document.querySelector('#info') as HTMLElement).click();
        for (let i = 0; i < 45; i += 1) {
          await new Promise(requestAnimationFrame);
          seen.add(Math.round(list.getBoundingClientRect().width));
        }
        return [...seen];
      });

    expect((await framesAfterClick()).length).toBeGreaterThan(5);
    await expect.poll(width).toBe(300);
    // The list's wallpaper is sized from this, so it has to follow
    const expandedWidth = () =>
      root(page).evaluate((el) =>
        parseFloat(getComputedStyle(el).getPropertyValue('--mui-ls-expanded-width')),
      );
    await expect.poll(expandedWidth).toBe(300);

    expect((await framesAfterClick()).length).toBeGreaterThan(5);
    await expect.poll(width).toBe(wide);
  });

  test('opens a right-click menu at the cursor, not beside its button', async () => {
    await saveSettings({ leftSidebarCollapsed: false });
    const page = await openStandalone('/t/1/');
    await page.evaluate(() => {
      const row = document.querySelector('[aria-label="Thread list"] [role="row"]')!;
      const dots = document.createElement('button');
      dots.setAttribute('aria-label', 'Menu');
      dots.setAttribute('aria-haspopup', 'menu');
      dots.textContent = '...';
      // The page's popup: its own positioned layer, placed by the button
      dots.addEventListener('click', () => {
        const layer = document.createElement('div');
        layer.style.cssText = 'position:absolute;left:0;top:0;transform:translate(500px,40px)';
        layer.innerHTML =
          '<div role="menu" style="width:240px;height:160px;background:#333">' +
          '<div role="menuitem">Mute</div></div>';
        document.body.appendChild(layer);
      });
      row.appendChild(dots);
    });
    const row = page.locator('[aria-label="Thread list"] [role="row"]').first();
    const box = (await row.boundingBox())!;
    const cursor = { x: Math.round(box.x + 40), y: Math.round(box.y + 20) };
    await page.mouse.click(cursor.x, cursor.y, { button: 'right' });
    const menu = page.locator('[role="menu"]');
    await expect
      .poll(async () => {
        const at = await menu.boundingBox();
        return at && { x: Math.round(at.x), y: Math.round(at.y) };
      })
      .toEqual(cursor);
  });

  test('still folds the chat list in a language whose title it does not know', async () => {
    await saveSettings({ leftSidebarCollapsed: false });
    const page = await openStandalone('/t/1/');
    await page.evaluate(() => {
      document.querySelector('[aria-label="Thread list"] h1')!.textContent = 'チャット';
    });
    await saveSettings({ leftSidebarCollapsed: true });
    await expect(root(page)).toHaveAttribute('data-mui-left-collapsed', 'true');
  });

  async function openStandalone(path = '/t/1/'): Promise<Page> {
    const page = await context.newPage();
    await page.route('https://www.messenger.com/**', (r) =>
      r.fulfill({ contentType: 'text/html', body: HTML }),
    );
    await page.goto(`https://www.messenger.com${path}`);
    return page;
  }

  test('turns on, and folds the chat list without squeezing the icon column', async () => {
    await saveSettings({ leftSidebarCollapsed: true });
    const page = await openStandalone();
    await expect(root(page)).toHaveAttribute('data-mui-plus', 'on');
    await expect(root(page)).toHaveAttribute('data-mui-left-collapsed', 'true');
    const list = page.locator('[aria-label="Thread list"]');
    await expect(list).toHaveAttribute('data-mui-left-column', 'true');
    await expect(page.locator('[aria-label="Inbox switcher"]')).not.toHaveAttribute(
      'data-mui-left-column',
      'true',
    );
    // Nor the row that holds the icon column, the list and the chat
    await expect(page.locator('body')).not.toHaveAttribute('data-mui-left-column', 'true');
    await expect.poll(async () => (await list.boundingBox())!.width).toBeLessThan(140);
  });

  test('stays off on the sign-in page', async () => {
    const page = await context.newPage();
    await page.route('https://www.messenger.com/**', (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><div role="main"><input type="password"></div>',
      }),
    );
    await page.goto('https://www.messenger.com/login.php');
    await page.waitForTimeout(600);
    await expect(root(page)).not.toHaveAttribute('data-mui-plus', 'on');
  });
});
