import { defineConfig } from '@playwright/test';

const chrome = { channel: 'chrome', viewport: { width: 1280, height: 800 } };
const single = new URL('./dist/media-editor.html', import.meta.url).href;
const large = ['**/photos.spec.ts', '**/samples.spec.ts'];
export default defineConfig<{ app: string }>({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  webServer: { command: 'npx vite preview --mode site --port 4817 --strictPort', url: 'http://localhost:4817', reuseExistingServer: false },
  projects: [
    { name: 'site', testIgnore: large, use: { ...chrome, app: 'http://localhost:4817/' } },
    { name: 'file', testIgnore: large, use: { ...chrome, app: single } },
    // Large photos and real videos need the whole computer, so they run alone, last.
    { name: 'photos', testMatch: large, workers: 1, dependencies: ['site', 'file'], use: { ...chrome, app: single } },
  ],
});
