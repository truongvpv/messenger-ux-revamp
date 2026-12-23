// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getLeftSidebarBg, getRightSidebarBg } from '../../src/shared/settings';

function storeWith(key: string, dataUrl: unknown) {
  vi.stubGlobal('chrome', {
    runtime: { id: 'test' },
    storage: {
      local: {
        async get(k: string) {
          return k === key ? { [k]: { dataUrl, dimOpacity: 0.4 } } : {};
        },
      },
    },
  });
}

const RIGHT = 'mui_plus_rs_bg';
const LEFT = 'mui_plus_ls_bg';

describe('shared/settings: stored wallpaper validation', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==',
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/webp;base64,UklGRhYAAABXRUJQ',
    'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
    'data:image/jpeg;base64,/9j/live-r',
  ])('accepts %s', async (dataUrl) => {
    storeWith(RIGHT, dataUrl);
    expect((await getRightSidebarBg())?.dataUrl).toBe(dataUrl);
  });

  it.each([
    [
      'a quote that closes the CSS string',
      'data:image/jpeg;base64,AAA") ;} body{display:none} x{a:url("',
    ],
    ['a closing parenthesis', 'data:image/png;base64,AAA)'],
    ['a newline', 'data:image/png;base64,AAA\nBBB'],
    ['a space', 'data:image/png;base64,AAA BBB'],
    ['a backslash', 'data:image/png;base64,AA\\41'],
    ['an SVG image', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='],
    ['a data URL that is not base64', 'data:image/png,AAA'],
    ['an empty payload', 'data:image/png;base64,'],
    ['a remote address', 'https://example.com/a.png'],
    ['a javascript address', 'javascript:alert(1)'],
    ['something that is not a string', 42],
  ])('rejects %s', async (_label, dataUrl) => {
    storeWith(LEFT, dataUrl);
    expect(await getLeftSidebarBg()).toBeNull();
  });
});
