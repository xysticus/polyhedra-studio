import { defineConfig } from '@playwright/test';

// SwiftShader draws the 3D on the processor, the same everywhere but slowly.
// E2E_ANGLE=d3d11 (Windows), metal (macOS) or gl (Linux) uses the graphics card instead.
const angle = process.env.E2E_ANGLE || 'swiftshader';
// ◉ Photo needs WebGPU, which Chromium on Linux only gives on request, through Vulkan
const webgpu = angle === 'swiftshader' ? [] : ['--enable-unsafe-webgpu', ...(process.platform === 'linux' ? ['--enable-features=Vulkan'] : [])];
// E2E_CHANNEL=msedge or chrome runs the installed browser instead of Playwright's own Chromium.
const channel = process.env.E2E_CHANNEL || undefined;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    channel,
    headless: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    launchOptions: {
      args: ['--use-gl=angle', `--use-angle=${angle}`, '--enable-webgl', '--ignore-gpu-blocklist', ...webgpu],
    },
  },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
