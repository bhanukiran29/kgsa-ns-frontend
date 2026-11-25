import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
  // Environment variables starting with VITE_ will be injected into the client bundle.
  // VITE_API_BASE_URL defaults to the local development backend.
  envPrefix: ['VITE'],
})