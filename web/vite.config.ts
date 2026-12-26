import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './',
  server: { proxy: { '/api/v1/recipes/generate': 'http://127.0.0.1:8080' } },
  plugins: [react(), tailwindcss()],
})
