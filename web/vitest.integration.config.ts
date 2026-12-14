import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

// Integration tests run in Node against the real local Supabase stack. loadEnv puts
// web/.env.test.local (written by scripts/local-env.sh) into process.env.
export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    environment: 'node',
    env: loadEnv('test', process.cwd(), ''),
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
})
