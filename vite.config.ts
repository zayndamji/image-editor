import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { codecLinks, pdfAssets, site } from './build/plugins.ts';

export default defineConfig({
  base: './',
  plugins: [codecLinks(), svelte(), pdfAssets(), site()],
  worker: { format: 'iife', plugins: () => [codecLinks()] },
  optimizeDeps: { exclude: ['@jsquash/avif', '@jsquash/jpeg', '@jsquash/oxipng', '@jsquash/webp'] },
  build: { target: 'es2022', assetsInlineLimit: 0, modulePreload: { polyfill: false }, chunkSizeWarningLimit: 9000 },
});
