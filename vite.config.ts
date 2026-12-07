import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.resolve(rootDir, 'frontend'),
  publicDir: false,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(rootDir, 'frontend/src') } },
  build: {
    outDir: path.resolve(rootDir, 'dist'),
    emptyOutDir: true,
    manifest: true,
    rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom'] } } }
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
      '/js': 'http://localhost:3000',
      '/vendor': 'http://localhost:3000',
      '/legacy-app.html': 'http://localhost:3000',
      '/manifest.json': 'http://localhost:3000',
      '/sw.js': 'http://localhost:3000',
      '/privacy.html': 'http://localhost:3000',
      '/terms.html': 'http://localhost:3000',
      '/test_music_sample.wav': 'http://localhost:3000'
    }
  }
});
