import { defineConfig } from 'vitest/config'

// Unit tests only: pure modules under src. Integration tests (tests/integration) and
// Playwright specs (e2e) have their own runners.
export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
    // tokens.test.ts reads index.css with ?raw; by default Vitest blanks CSS files.
    css: { include: [/index\.css/] },
  },
})
