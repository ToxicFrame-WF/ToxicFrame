import { resolve } from 'path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// lzma-d-min.js is a plain script ending in `this.LZMA_WORKER = e`: in a webview module `this` is
// undefined, so turn that line into a default export (Node's require already gives the same object)
const lzmaDefaultExport = (): Plugin => ({
  name: 'lzma-default-export',
  enforce: 'pre',
  transform(code, id) {
    if (!id.includes('lzma-d-min')) return null
    return code.replace('this.LZMA=this.LZMA_WORKER=e;', 'export default {LZMA_WORKER:e};')
  }
})

// the renderer alone, for the Tauri shell (src-tauri)
export default defineConfig({
  root: 'src/renderer',
  resolve: { alias: { '@renderer': resolve('src/renderer/src') } },
  plugins: [lzmaDefaultExport(), react(), tailwindcss()],
  optimizeDeps: { exclude: ['lzma/src/lzma-d-min.js'] },
  // the repo-root LICENSE is imported with ?raw
  server: { port: 1420, strictPort: true, fs: { allow: [resolve('.'), resolve('../LICENSE')] } },
  build: {
    outDir: resolve('out/renderer-tauri'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve('src/renderer/index.html'),
        backend: resolve('src/renderer/backend.html')
      }
    }
  }
})
