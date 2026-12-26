import { defineConfig } from '@playwright/test';

const chrome = { channel: 'chrome', viewport: { width: 1280, height: 800 } };
export default defineConfig<{ app: string }>({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  webServer: { command: 'npx vite preview --mode site --port 4817 --strictPort', url: 'http://localhost:4817', reuseExistingServer: false },
  projects: [
    { name: 'site', use: { ...chrome, app: 'http://localhost:4817/' } },
    { name: 'file', use: { ...chrome, app: new URL('./dist/image-editor.html', import.meta.url).href } },
  ],
});
