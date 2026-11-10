import { defineConfig } from 'vite'

// Bundles the Vercel serverless function into api/invoke.js
export default defineConfig({
  build: {
    ssr: 'electron/vercel-handler.ts',
    target: 'node20',
    outDir: 'api',
    emptyOutDir: false,
    copyPublicDir: false,
    rollupOptions: {
      external: ['mysql2', 'mysql2/promise', 'bcryptjs', 'dotenv'],
      output: {
        format: 'es',
        entryFileNames: 'invoke.js',
      },
    },
  },
})
