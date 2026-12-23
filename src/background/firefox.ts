// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { serveBackgroundRemoval } from '../bgremoval/server';
import { registerBackground } from './common';

/** Firefox's background page. It has a DOM, so it runs the model itself and needs no other page. */
serveBackgroundRemoval();
registerBackground(() => Promise.resolve());
