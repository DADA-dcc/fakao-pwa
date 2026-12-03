/**
 * verify-countdown.mjs — 用真实浏览器验证「倒计时弹层」考期是否正确
 * 用法：node vrt/verify-countdown.mjs   （需先启动 vrt/serve.mjs 或由其内部拉起）
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = 8123;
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
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await wait(1200); // 开屏仍在（3s 后自动淡出）

  const splashCd = (await page.locator('#splashCover .sc-count').innerText().catch(() => '')).trim();
  check('开屏倒计时为有效天数（非占位符）', /\d+/.test(splashCd) && !splashCd.includes('—'), splashCd.replace(/\s+/g, ' '));

  await wait(2600); // 凑满 3.6s，等开屏淡出完成
  const splashGone = await page.evaluate(() => !document.getElementById('splashCover'));
  check('开屏已淡出并移除', splashGone);

  const btn = page.locator('#fkcdOpenBtn');
  check('倒计时按钮已注入导航', (await btn.count()) === 1);
  await btn.click();
  await wait(400);

  const examLine = (await page.locator('#fkcdExamLine').innerText()).trim();
  const days = (await page.locator('#fkcdD').innerText()).trim();
  const stateTxt = await page.locator('#fkcdState').innerText().catch(() => '');

  console.log('  弹层考期行：' + examLine);
  console.log('  剩余天数：' + days + ' 天');
  console.log('  过期态文案：' + (stateTxt.trim() || '（未显示，正常）'));

  const yearInLine = Number((examLine.match(/(\d{4})年/) || [])[1]);
  const thisYear = new Date().getFullYear();
  check('考期年份不早于当前年', yearInLine >= thisYear, String(yearInLine));
  check('剩余天数为正数（未落入「已开考」）', Number(days) > 0, days);
  check('过期态未误触发', stateTxt.trim() === '', stateTxt.trim());
  check('页面无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' | '));

  /* ---- 老用户迁移：localStorage 里是历史错误考期，重载后必须被纠正 ---- */
  await page.evaluate(() => {
    localStorage.setItem('fakao_countdown_v1', JSON.stringify({
      current: 'subjective', checkins: { '2026-12-01': true, '2026-12-02': true },
      phases: {
        objective: { label: '客观题', name: '国家统一法律职业资格考试 · 客观题', target: '2026-09-20T09:00', start: '2025-10-01' },
        subjective: { label: '主观题', name: '国家统一法律职业资格考试 · 主观题', target: '2026-11-30T18:00', start: '2026-01-01' }
      }
    }));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await wait(3600);
  await page.locator('#fkcdOpenBtn').click();
  await wait(400);

  const migLine = (await page.locator('#fkcdExamLine').innerText()).trim();
  const migDays = (await page.locator('#fkcdD').innerText()).trim();
  const migState = (await page.locator('#fkcdState').innerText().catch(() => '')).trim();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('fakao_countdown_v1')));

  console.log('  迁移后考期行：' + migLine);
  check('老用户的错误考期未残留', !migLine.includes('2026年9月20日') && !migLine.includes('2026年11月30日'), migLine);
  check('迁移后剩余天数为正', Number(migDays) > 0, migDays);
  check('迁移后未误触发「已开考」', migState === '', migState);
  check('打卡记录被保留', Object.keys(stored.checkins || {}).length === 2, JSON.stringify(stored.checkins));
  check('错误考期已被改写为官方日期',
    stored.phases.objective.target === '2026-09-12T09:00' && stored.phases.subjective.target === '2026-10-18T09:00',
    JSON.stringify(stored.phases));

  await browser.close();
} catch (e) {
  console.error('执行异常：', e.message);
  fail++;
} finally {
  server.kill();
}

console.log(fail ? `\n结果：${fail} 项失败` : '\n结果：全部通过');
process.exit(fail ? 1 : 0);
