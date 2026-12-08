import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    exclude: ['e2e/**', 'node_modules/**', '.claude/**', 'dist/**', 'dist-e2e/**'],
  },
})
