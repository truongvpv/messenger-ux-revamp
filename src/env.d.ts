// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

declare module '*.css?inline' {
  const css: string;
  export default css;
}

// onnxruntime-web ships its types where its "exports" map does not point, and only its `env` is used.
declare module 'onnxruntime-web' {
  export const env: { wasm: object };
}

/** Firefox content scripts only: copies a value so that the page's own code can read it. */
declare const cloneInto: (<T>(value: T, scope: object) => T) | undefined;
