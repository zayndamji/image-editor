import { defineConfig } from '@playwright/test';

// PORT lets checkouts next to each other run their tests without meeting.
const port = process.env.PORT ?? '4817', url = `http://localhost:${port}`, large = ['**/photos.spec.ts', '**/samples.spec.ts'];
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  use: { channel: 'chrome', viewport: { width: 1280, height: 800 }, baseURL: url },
  webServer: { command: `npx vite preview --port ${port} --strictPort`, url, reuseExistingServer: false },
  projects: [
    { name: 'editor', testIgnore: large },
    // Large photos and real videos need the whole computer, so they run alone, last.
    { name: 'photos', testMatch: large, workers: 1, dependencies: ['editor'] },
  ],
});
