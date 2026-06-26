import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // react-grid-layout uses process.env.NODE_ENV — polyfill it for browser
  define: {
    'process.env': {},
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  plugins: [react()],
  server: {
    host: '0.0.0.0',   // accessible on localhost AND machine IP
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://0.0.0.0:8000',
        changeOrigin: true,
      }
    }
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
  }
})
