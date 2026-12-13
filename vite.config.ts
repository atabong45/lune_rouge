import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// Chaque version construite donne un nom de cache neuf au service worker : le navigateur installe la nouvelle version
// en arrière-plan, puis l'ancienne copie du jeu est supprimée (sinon les anciens fichiers s'accumulent sur le téléphone).
function stampServiceWorker(): Plugin {
  return {
    name: 'lune-rouge-sw-version',
    apply: 'build',
    closeBundle() {
      const out = resolve(__dirname, 'dist/client'), sw = resolve(out, 'sw.js'), html = resolve(out, 'index.html');
      if (!existsSync(sw) || !existsSync(html)) return;
      const v = createHash('sha256').update(readFileSync(html)).digest('hex').slice(0, 10);
      writeFileSync(sw, readFileSync(sw, 'utf8').replace(/const CACHE = '[^']*';/, `const CACHE = 'lune-rouge-${v}';`));
    }
  };
}

// Le client est servi depuis client/ ; en développement, /ws et /api sont relayés vers le serveur Node (port 8787).
export default defineConfig({
  root: 'client',
  base: './',
  publicDir: 'public',
  plugins: [stampServiceWorker()],
  build: { outDir: '../dist/client', emptyOutDir: true, target: 'es2020', chunkSizeWarningLimit: 1500 },
  server: {
    port: 5173,
    proxy: { '/ws': { target: 'ws://localhost:8787', ws: true }, '/api': 'http://localhost:8787', '/admin': 'http://localhost:8787' }
  }
});
