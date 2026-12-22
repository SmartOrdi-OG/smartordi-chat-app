import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Defaults to '/' for this project's own Vercel deployment. Set
  // VITE_BASE_PATH=/doctor-app-dist/ only when building the copy
  // embedded into the root app's own static tree (same pattern as
  // secretary-app/vite.config.js and patient-app/vite.config.js -- see
  // doctor-app-dist/README.md once that exists).
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
})
