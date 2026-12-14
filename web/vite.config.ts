import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Port 3000 matches auth.site_url in supabase/config.jsonc.
const server = { host: '127.0.0.1', port: 3000, strictPort: true }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server,
  preview: server,
})
