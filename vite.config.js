import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // two pages: the studio, and the construction game (src/jeu/)
  build: {
    rollupOptions: { input: { index: 'index.html', jeu: 'jeu.html' } },
  },
  optimizeDeps: {
    exclude: ['manifold-3d'],
  },
  worker: {
    format: 'es',
  },
  server: {
    port: 5179,
  },
});
