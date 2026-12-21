declare module '*.css?inline' {
  const css: string;
  export default css;
}

// onnxruntime-web ships its types where its "exports" map does not point, and only its `env` is used.
declare module 'onnxruntime-web' {
  export const env: { wasm: object };
}
