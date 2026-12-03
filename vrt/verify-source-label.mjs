/**
 * verify-source-label.mjs — 验证「模拟题」来源标签在真实界面上的呈现
 * 用法：node vrt/verify-source-label.mjs
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = 8124;
const BASE = `http://127.0.0.1:${PORT}`;

const server = spawn(process.execPath, [resolve(ROOT, 'vrt/serve.mjs')], {
  env: { ...process.env, VRT_PORT: String(PORT) },
  stdio: 'ignore',
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let fail = 0;
const check = (name, ok, extra) => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`);
  if (!ok) fail++;
};

try {
  await wait(700);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 430, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await wait(3800); // 等开屏淡出
  await page.locator('#splashEnter').click({ timeout: 2000 }).catch(() => {});
  await wait(1200);

  // 用搜索定位一道已标注的题（宪法 #7069）
  const box = page.locator('#searchInput');
  await box.fill('全国人民代表大会的专属职权');
  await wait(1500);

  const badge = (await page.locator('#qYearBadge').innerText()).trim();
  const stem = (await page.locator('#questionTitle').innerText().catch(() => '')).trim();
  console.log('  命中题干：' + stem.replace(/\s+/g, ' ').slice(0, 40));
  console.log('  年份/来源徽章：' + badge);

  check('徽章显示「模拟题」而非年份', badge.includes('模拟题'), badge);
  check('徽章不再显示 2024/2025 年', !/20\d\d/.test(badge), badge);
  check('题干命中目标题', stem.includes('专属职权'), stem.slice(0, 30));

  // 再验证一道未改动的真题仍显示年份
  await box.fill('');
  await wait(800);
  const box2 = page.locator('#searchInput');
  await box2.fill('买卖不破租赁');
  await wait(1500);
  const badge2 = (await page.locator('#qYearBadge').innerText()).trim();
  console.log('  对照题徽章：' + badge2);
  check('未改动题目仍显示年份', /20\d\d/.test(badge2), badge2);

  check('页面无 JS 报错', errors.length === 0, errors.slice(0, 2).join(' | '));
  await browser.close();
} catch (e) {
  console.error('执行异常：', e.message);
  fail++;
} finally {
  server.kill();
}

console.log(fail ? `\n结果：${fail} 项失败` : '\n结果：全部通过');
process.exit(fail ? 1 : 0);
