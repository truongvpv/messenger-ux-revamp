// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect } from 'vitest';
import chromeManifest from '../../public/manifest.json';
// @ts-expect-error a build script, plain JavaScript
import { toFirefoxManifest } from '../../scripts/firefox-manifest.mjs';

describe('the Firefox manifest', () => {
  const manifest = toFirefoxManifest(chromeManifest);

  it('runs the background as a page and asks for no offscreen documents', () => {
    expect(manifest.background).toEqual({ scripts: ['background.js'], type: 'module' });
    expect(manifest.permissions).toEqual(['storage', 'unlimitedStorage']);
  });

  it('declares its id, its oldest Firefox and that it collects nothing', () => {
    expect(manifest.browser_specific_settings.gecko).toMatchObject({
      id: expect.stringContaining('@'),
      data_collection_permissions: { required: ['none'] },
    });
    expect(manifest.minimum_chrome_version).toBeUndefined();
  });

  it('has a name Firefox accepts, which the Chrome title is too long for', () => {
    expect(manifest.name).toBe('Messenger UX Revamp');
    expect(manifest.name.length).toBeLessThanOrEqual(45);
  });

  it('keeps the content scripts, and leaves the Chrome manifest as it was', () => {
    expect(manifest.content_scripts).toEqual(chromeManifest.content_scripts);
    expect(chromeManifest.permissions).toContain('offscreen');
  });
});
