import { defineConfig } from 'vitest/config'

// Unit tests only: pure modules under src. Integration tests (tests/integration) and
// Playwright specs (e2e) have their own runners.
export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
})
