import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron/simple'

// Native/Node-only packages stay out of the main-process bundle.
const external = ['mysql2', 'mysql2/promise', 'bcryptjs', 'dotenv']

export default defineConfig({
  // Relative asset paths so the packaged app can load dist/index.html via file://
  base: './',
  plugins: [
    react(),
    electron({
      main: {
        entry: 'electron/main.ts',
        vite: { build: { rollupOptions: { external } } },
      },
      preload: {
        input: 'electron/preload.ts',
      },
    }),
  ],
})
