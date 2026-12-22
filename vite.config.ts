import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
/** Writes the service worker with the exact list of built files, so an update replaces the old copy as a whole. */
const sw = (): Plugin => ({ name: 'sw', apply: 'build', generateBundle(_, b) {
  const files = ['./', ...Object.keys(b).filter((f) => f !== 'index.html').map((f) => './' + f), './manifest.webmanifest', './icon-192.png', './icon-512.png'];
  const v = createHash('sha256').update(files.join()).update(readFileSync('src/web/public/data/meta.json')).digest('hex').slice(0, 10);
  this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('src/web/sw.js', 'utf8').replace('__VERSION__', v).replace('__FILES__', JSON.stringify(files)) });
} });
export default defineConfig({ root: 'src/web', base: './', plugins: [react(), sw()], build: { outDir: '../../dist/web', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 900 }, server: { proxy: { '/api': 'http://127.0.0.1:8080' } } });
