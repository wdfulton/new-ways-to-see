import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
    watch: {
      usePolling: true,
      interval: 400,
      ignored: ['**/public/**', '**/node_modules/**'],
    },
  },
})
