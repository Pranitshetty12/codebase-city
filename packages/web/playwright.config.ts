import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  workers: process.env.CI ? 2 : 1,
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4500',
    // Locally the installed Chrome is used, so graphics run on the real card.
    ...(process.env.CI ? { launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } : { channel: 'chrome' }),
  },
  webServer: { command: 'node --no-warnings ../api/src/server.ts', url: 'http://localhost:4500/api/reports', reuseExistingServer: true },
});
