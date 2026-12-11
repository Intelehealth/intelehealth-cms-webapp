import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/dprfrm/',
  plugins: [react(), tailwindcss()],
  server: {
    allowedHosts: ['cmp.intelehealth.org'],
    proxy: { '/dprfrm/api': 'http://localhost:8080' },
  },
  preview: {
    allowedHosts: ['cmp.intelehealth.org'],
  },
})
