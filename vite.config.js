import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  optimizeDeps: {
    exclude: ['manifold-3d'],
  },
  server: {
    port: 5179,
  },
});
