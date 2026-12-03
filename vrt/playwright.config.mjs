// playwright.config.mjs — 法考 PWA 视觉回归配置
//
// 设计要点（见 .specs/.../design.md）：
//  - 用系统浏览器（msedge，缺失时退 chrome），不下载 Chromium
//  - webServer 起 vrt/serve.mjs 托管仓库根目录（端口 8099）
//  - 两个视口：mobile 390×844 / desktop 1440×900
//  - 基线统一落 vrt/baselines/，文件名 = <页面>-<视口>.png
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const BASE_URL = process.env.VRT_BASE_URL || 'http://127.0.0.1:8099';

/** 系统浏览器探测：优先 msedge，其次 chrome */
const CHANNEL_CANDIDATES = {
  msedge: [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ],
  chrome: [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ],
};

function pickChannel() {
  if (process.env.VRT_CHANNEL) return process.env.VRT_CHANNEL;
  if (process.platform !== 'win32') return 'msedge';
  for (const [name, paths] of Object.entries(CHANNEL_CANDIDATES)) {
    if (paths.some((p) => existsSync(p))) return name;
  }
  return 'msedge';
}

const CHANNEL = pickChannel();

export default defineConfig({
  testDir: './tests',
  // 截图比对对机器负载敏感，串行跑最稳
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  forbidOnly: !!process.env.CI,

  reporter: [['list'], ['html', { outputFolder: 'report/html', open: 'never' }]],

  // 基线落 vrt/baselines/<页面>-<视口>.png（{arg} 取自 toHaveScreenshot 的名字）
  snapshotPathTemplate: 'baselines/{arg}-{projectName}{ext}',
  // 失败产物（expected / actual / diff 三张 PNG）落到 vrt/report/ 下，符合 spec「diff 图落 vrt/report/」
  outputDir: 'report/artifacts',

  use: {
    baseURL: BASE_URL,
    channel: CHANNEL,
    headless: true,
    // 站点注册了 Service Worker（assets/inline-4.*.js）；挡掉它，避免 SW 缓存层让截图不可复现
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    screenshot: 'only-on-failure',
    trace: 'off',
    video: 'off',
  },

  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
      threshold: 0.2,
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
    },
  },

  projects: [
    {
      name: 'mobile',
      use: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop',
      use: {
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
        isMobile: false,
        hasTouch: false,
      },
    },
  ],

  webServer: {
    command: 'node serve.mjs',
    url: `${BASE_URL}/404.html`,
    reuseExistingServer: true,
    timeout: 60_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
