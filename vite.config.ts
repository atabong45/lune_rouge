import { defineConfig } from 'vite';

// Le client est servi depuis client/ ; en développement, /ws et /api sont relayés vers le serveur Node (port 8787).
export default defineConfig({
  root: 'client',
  base: './',
  publicDir: 'public',
  build: { outDir: '../dist/client', emptyOutDir: true, target: 'es2020', chunkSizeWarningLimit: 1500 },
  server: {
    port: 5173,
    proxy: { '/ws': { target: 'ws://localhost:8787', ws: true }, '/api': 'http://localhost:8787', '/admin': 'http://localhost:8787' }
  }
});
