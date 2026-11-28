import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const rootDir = import.meta.dirname

/**
 * Separate build for the provider's private portal (`control.llenapp.com`).
 * Keeps all superadmin/licensing UI out of the client bundle (`dist/`).
 */
export default defineConfig({
  root: path.resolve(rootDir, 'control'),
  cacheDir: path.resolve(rootDir, 'node_modules/.vite-control'),
  envDir: rootDir,
  publicDir: path.resolve(rootDir, 'public'),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(rootDir, './src'),
    },
  },
  server: {
    port: 5174,
    fs: {
      allow: [rootDir],
    },
  },
  build: {
    outDir: path.resolve(rootDir, 'dist-control'),
    emptyOutDir: true,
  },
})
