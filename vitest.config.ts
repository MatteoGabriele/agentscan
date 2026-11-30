import { defineConfig } from 'vite-plus'
import { resolve } from 'path'

const rootSrc = resolve(import.meta.dirname)

export default defineConfig({
  resolve: {
    alias: {
      '~~': rootSrc,
      '~': rootSrc,
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['**/__tests__/**/*.test.ts', '**/*.test.ts'],
    exclude: ['node_modules', 'dist', '.idea', '.git', '.cache'],
  },
})
