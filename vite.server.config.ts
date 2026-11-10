import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    ssr: 'electron/web-server.ts',
    target: 'node22',
    outDir: 'dist-server',
    emptyOutDir: true,
    rollupOptions: {
      external: ['mysql2', 'mysql2/promise', 'bcryptjs', 'dotenv'],
      output: {
        format: 'es',
        entryFileNames: 'web-server.js',
      },
    },
  },
})
