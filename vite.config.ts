import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Commit of this build (Cloudflare sets CF_PAGES_COMMIT_SHA). It changes the
  // bundle on every deploy, so browsers never keep an old file name.
  define: {
    __BUILD_ID__: JSON.stringify((process.env.CF_PAGES_COMMIT_SHA ?? 'local').slice(0, 7)),
  },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-supabase', test: /node_modules[\\/]@supabase/ },
            { name: 'vendor-ui', test: /node_modules[\\/](radix-ui|@dnd-kit|lucide-react)/ },
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|react-router|@tanstack)/ },
          ],
        },
      },
    },
  },
})
