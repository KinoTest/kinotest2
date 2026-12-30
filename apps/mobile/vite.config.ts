import { cspPlugin } from '@kinotest/shared/csp'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const envDir = '../..' // shared .env at the repo root

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir)
  const api = env.VITE_API_URL ?? 'http://localhost:3000' // same default as src/lib/api.ts
  return {
    plugins: [react(), cspPlugin({ connect: [api], images: [env.VITE_MEDIA_URL] })],
    envDir,
    server: { port: 5173, strictPort: true },
  }
})
