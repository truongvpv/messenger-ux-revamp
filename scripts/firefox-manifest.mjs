// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

/**
 * The Firefox manifest, made from the Chrome one so the two cannot drift apart. Firefox has no
 * offscreen documents, so its background page (which has a DOM) runs the background-removal model.
 */

export const FIREFOX_ID = 'messenger-ux-revamp@truongvpv';
/** 140 is the current ESR, and the first to understand the data collection declaration. */
export const FIREFOX_MIN_VERSION = '140.0';
/** Firefox takes 45 characters here; the longer title goes on the addons.mozilla.org listing. */
export const FIREFOX_NAME = 'Messenger UX Revamp';

export function toFirefoxManifest(chromeManifest) {
  const manifest = structuredClone(chromeManifest);
  manifest.name = FIREFOX_NAME;
  delete manifest.minimum_chrome_version;
  delete manifest.cross_origin_embedder_policy;
  delete manifest.cross_origin_opener_policy;
  manifest.permissions = manifest.permissions.filter((p) => p !== 'offscreen');
  manifest.background = { scripts: ['background.js'], type: 'module' };
  manifest.browser_specific_settings = {
    gecko: {
      id: FIREFOX_ID,
      strict_min_version: FIREFOX_MIN_VERSION,
      data_collection_permissions: { required: ['none'] },
    },
  };
  return manifest;
}
