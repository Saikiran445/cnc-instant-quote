import { defineConfig } from '@playwright/test';
import path from 'path';

const rootDir = path.resolve(__dirname, '..');
const isWindows = process.platform === 'win32';
const backendPython = isWindows
  ? path.join(rootDir, 'backend', '.venv', 'Scripts', 'python.exe')
  : path.join(rootDir, 'backend', '.venv', 'bin', 'python');

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4200',
    channel: process.env.CI ? undefined : 'chrome',
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `"${backendPython}" -m uvicorn app.main:app --host 127.0.0.1 --port 8000`,
      cwd: path.join(rootDir, 'backend'),
      url: 'http://127.0.0.1:8000/health',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: 'npx ng serve --host localhost --port 4200',
      cwd: path.join(rootDir, 'frontend'),
      url: 'http://localhost:4200',
      reuseExistingServer: !process.env.CI,
      timeout: 90_000,
    },
  ],
});
