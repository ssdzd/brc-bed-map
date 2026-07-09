import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // *.test.{js,jsx} only — the playwright e2e spec (src/test/e2e/*.spec.js)
    // runs separately via `npm run test:e2e`
    include: ['src/test/**/*.test.{js,jsx}'],
    setupFiles: ['./src/test/setup.js'],
    globals: true,
    css: true,
    reporters: ['verbose'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json'],
      exclude: [
        'node_modules/',
        'src/test/',
        '**/*.test.{js,jsx}',
        '**/*.spec.{js,jsx}',
        'src/main.jsx',
        'dist/',
        'build/'
      ]
    }
  },
  resolve: {
    alias: {
      '@': '/src'
    }
  }
})