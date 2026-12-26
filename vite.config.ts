import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { codecLinks, singleFile, site } from './build/plugins.ts';

export default defineConfig(({ mode }) => {
  const single = mode === 'file';
  return {
    base: './',
    publicDir: single ? false : 'public',
    plugins: [codecLinks(), svelte(), single ? singleFile('dist/file', 'dist/media-editor.html') : site()],
    worker: { format: 'iife' as const, plugins: () => [codecLinks()] },
    optimizeDeps: { exclude: ['@jsquash/avif', '@jsquash/jpeg', '@jsquash/oxipng', '@jsquash/webp'] },
    build: {
      target: 'es2022',
      outDir: single ? 'dist/file' : 'dist/site',
      emptyOutDir: true,
      assetsInlineLimit: single ? () => true : 0,
      modulePreload: { polyfill: false },
      chunkSizeWarningLimit: 9000,
      // The HTML file is one script, so parts that load later on the site are built in.
      ...(single && { rolldownOptions: { output: { codeSplitting: false } } }),
    },
  };
});
