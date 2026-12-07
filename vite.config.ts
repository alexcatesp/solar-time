import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  build: {
    // Los fragmentos grandes son datos (ciudades y cartografía) que se cargan bajo demanda.
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        informe: resolve(import.meta.dirname, 'informe.html'),
        fundamentos: resolve(import.meta.dirname, 'fundamentos.html'),
        chronobio: resolve(import.meta.dirname, 'chronobio/index.html'),
      },
    },
  },
  worker: { format: 'es' },
});
