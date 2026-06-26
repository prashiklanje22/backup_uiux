import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd())

  // Docker build args (process.env) take priority over .env.production
  // so each deployed instance can have a different sub-path baked in.
  const basePath = process.env.VITE_BASE_PATH || env.VITE_BASE_PATH || '/'

  return {
    base: basePath,

    // react-grid-layout uses process.env.NODE_ENV — polyfill it for browser
    define: {
      'process.env': {},
      'process.env.NODE_ENV': JSON.stringify('production'),
    },

    plugins: [react()],

    server: {
      host: '0.0.0.0',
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
  }
})
