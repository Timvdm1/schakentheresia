import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function collectRelativeFiles(dir: string, baseDir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectRelativeFiles(full, baseDir, out);
    } else if (entry.isFile()) {
      const rel = `/${path.relative(baseDir, full).replace(/\\/g, '/')}`;
      if (rel === '/sw.js' || rel === '/index.html' || rel.startsWith('/_') || rel.endsWith('.map')) continue;
      out.push(rel);
    }
  }
  return out;
}

function veldschaakOfflineSwPlugin(): Plugin {
  return {
    name: 'veldschaak-offline-sw',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const assets = ['/', ...collectRelativeFiles(distDir, distDir).sort()];
      const hash = crypto.createHash('sha256');
      const indexHtmlPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtmlPath)) {
        hash.update(fs.readFileSync(indexHtmlPath));
      }
      hash.update(fs.readFileSync(swPath));
      const headers = path.join(distDir, '_headers');
      if (fs.existsSync(headers)) hash.update(fs.readFileSync(headers));
      for (const rel of assets) {
        hash.update(rel);
        if (rel !== '/') hash.update(fs.readFileSync(path.join(distDir, rel)));
      }
      const cacheName = `schakentheresia-standalone-${hash.digest('hex').slice(0, 10)}`;

      const rawSw = fs.readFileSync(swPath, 'utf8');
      const updatedSw = rawSw
        .replace('__VELDSCHAAK_CACHE_NAME__', cacheName)
        .replace('["__VELDSCHAAK_PRECACHE__"]', JSON.stringify(assets, null, 2));

      fs.writeFileSync(swPath, updatedSw, 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), veldschaakOfflineSwPlugin()],
  server: {
    host: '127.0.0.1',
    strictPort: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8788',
        changeOrigin: true,
        ws: true,
      },
      '/ws': {
        target: 'ws://127.0.0.1:8788',
        ws: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
