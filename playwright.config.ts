// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  // One Chromium profile with the extension loaded, shared by every test in order
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
});
