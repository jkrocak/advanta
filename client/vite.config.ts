/// <reference types="vitest" />
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// build id: the open dashboard (a TV, a tablet) polls /version.json and reloads itself after a deploy
const BUILD_ID = new Date().toISOString()
// Dec 21: also the entry bundle's file name, which changes with every rebuild (the build-and-publish watcher, scripts/lq-watch.mjs,
// rebuilds without restarting, so BUILD_ID stays the same there); open pages compare the entry to know a new build is up
const versionFile = {
  name: 'lq-version',
  generateBundle(this: any, _o: unknown, bundle: Record<string, { type: string; isEntry?: boolean; fileName: string }>) {
    const entry = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry)?.fileName ?? null
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: entry ? `${BUILD_ID}#${entry}` : BUILD_ID, entry }) })
  },
}

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  plugins: [vue(), versionFile],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    globals: true,
    environment: 'happy-dom',
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.spec.ts'],
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true },
      '/socket.io': { target: 'http://localhost:3001', ws: true, changeOrigin: true },
    },
  },
})
