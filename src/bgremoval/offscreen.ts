// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { serveBackgroundRemoval } from './server';

/** Chrome: the offscreen page that runs the background-removal model. It closes itself when idle. */
serveBackgroundRemoval(() => window.close());
