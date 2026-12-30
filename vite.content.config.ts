import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'chrome114',
    lib: {
      entry: resolve(__dirname, 'src/content/instagram.ts'),
      formats: ['iife'],
      name: 'WoschInstaContent',
      fileName: () => 'content.js',
    },
  },
});
