import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

// Integration tests run in Node against the real local Supabase stack. loadEnv puts
// web/.env.test.local (written by scripts/local-env.sh) into process.env.
export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    environment: 'node',
    // One file at a time: demo-world.test.ts acts on the shared demo world (ghost comments on the
    // public demo board), which other files' unfiltered realtime subscriptions would otherwise see.
    fileParallelism: false,
    env: loadEnv('test', process.cwd(), ''),
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
})
