import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Unique per deploy so open tabs can detect a newer build and reload once.
const buildId = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || `${Date.now().toString(36)}`

// https://vite.dev/config/
export default defineConfig({
  define: { __APP_BUILD_ID__: JSON.stringify(buildId) },
  plugins: [
    react(),
    {
      name: 'ochi-version-json',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ build: buildId }),
        })
      },
    },
  ],
  server: {
    host: true,
    proxy: {
      '/api': {
        target: process.env.BACKEND_URL || 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
      '/socket.io': {
        target: process.env.BACKEND_URL || 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
        ws: true,
      },
    },
  },
})
