import { cspPlugin } from '@kinotest/shared/csp'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const envDir = '../..' // shared .env at the repo root
// Where images are uploaded: the R2 account, the same for every environment (docs/decisions.md). Not a secret.
const R2_URL = 'https://1a5f7653ce5703183d74b386b2a98633.r2.cloudflarestorage.com'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir)
  const api = env.VITE_API_URL ?? 'http://localhost:3000' // same default as src/lib/api.ts
  return {
    plugins: [react(), cspPlugin({ connect: [api, env.VITE_UPLOAD_URL || R2_URL], images: [env.VITE_MEDIA_URL] })],
    envDir,
    server: { port: 5174, strictPort: true },
  }
})
