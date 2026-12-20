
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { crx } from '@crxjs/vite-plugin'
import manifest from './manifest.config.ts'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [
    react(),
    crx({ manifest }),
  ],
  build: {
    rollupOptions: {
      input: {
        popup: resolve(import.meta.dirname, 'index.html'),
        recorder: resolve(import.meta.dirname, 'recorder.html'),
        library: resolve(import.meta.dirname, 'library.html'),
        editor: resolve(import.meta.dirname, 'editor.html'),
      },
    },
  },
})
