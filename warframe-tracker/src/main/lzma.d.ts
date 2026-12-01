declare module 'lzma/src/lzma-d-min.js' {
  // Decompress-only build: plain script that sets this.LZMA_WORKER, no Node or worker needed.
  const lzma: { LZMA_WORKER: { decompress(data: Uint8Array | number[]): string | null } }
  export default lzma
}
