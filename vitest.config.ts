import { defineConfig } from 'vitest/config'

// Kept separate from vite.config.ts so running tests never launches Electron.
export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    setupFiles: ['dotenv/config'],
    testTimeout: 20000,
  },
})
