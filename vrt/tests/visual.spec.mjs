// tests/visual.spec.mjs — 4 个静态页 × 2 个视口（mobile 390×844 / desktop 1440×900）
//
// 稳定性策略（spec REQ2/REQ3 + design「稳定性」）：
//  1. emulateMedia({ reducedMotion: 'reduce' })：让 cover.html 的渐变/3D 走静态分支
//  2. 注入 CSS 关掉 animation / transition / caret 闪烁
//  3. waitUntil 'networkidle'(15s)，超时降级 domcontentloaded + 1.5s，不因此失败
//  4. 动态区（倒计时、题库计数）用 mask 遮住，选择器集中在 MASK_SELECTORS
//  5. 固定时钟：倒计时类文案依赖 Date.now()，冻结后跨天/跨次运行都一致
//  6. 阈值 maxDiffPixelRatio 0.01，抗字体抗锯齿噪声
//
// 关于 404.html：站点该页自带 meta refresh + location.replace('/') 会 0 秒跳回
// 首页。vrt/serve.mjs 对 404.html 的响应加了 CSP `sandbox allow-same-origin`，
// 渲染不变但浏览器拒绝执行跳转，因此能稳定拍到 404 页本身（站点文件零改动）。
import { test, expect } from '@playwright/test';

const BASE = process.env.VRT_BASE_URL || 'http://127.0.0.1:8099';

/** 动态区遮罩选择器（集中维护；无匹配时 Playwright 不会报错） */
const MASK_SELECTORS = [
  '#heroCountdown', // index.html 首页倒计时
  '.hero-countdown',
  '#countdown', // cover.html 倒计时容器
  '.countdown',
  '#cdDays',
  '.question-count', // 题库题数（如后续加入）
  '[data-vrt-mask]', // 显式标记位
];

/** 关掉动画/过渡/光标闪烁（第一行按 spec 原样，第二行覆盖伪元素） */
const STABILITY_CSS = [
  '*{animation:none!important;transition:none!important;caret-color:transparent!important}',
  '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:0s!important;transition-delay:0s!important}',
].join('\n');

/** 固定时钟：2026-01-15 10:00 (+08:00)，早于站点所有考试目标日期，倒计时处于正常区间 */
const FIXED_NOW = '2026-01-15T10:00:00+08:00';

const PAGES = [
  { name: 'index', path: '/', title: '首页 index.html' },
  { name: 'cover', path: '/cover.html', title: '封面 cover.html' },
  { name: 'privacy', path: '/privacy/', title: '隐私政策 privacy/index.html' },
  { name: '404', path: '/404.html', title: '404.html', expectText: '正在返回法考智练首页' },
];

let comparedCount = 0;
let projectName = '';

test.beforeAll(({}, testInfo) => {
  projectName = testInfo.project.name;
});

test.afterAll(() => {
  console.log(`[vrt] 视口 ${projectName}：已比对 ${comparedCount}/${PAGES.length} 个页面快照`);
});

/** 冻结页面时钟：Date.now() / new Date() 返回固定时刻，定时器本身照常运行 */
function freezeClockScript(fixedNowIso) {
  const RealDate = Date;
  const FIXED = new RealDate(fixedNowIso).getTime();
  function FrozenDate(...args) {
    if (args.length === 0) return new RealDate(FIXED);
    return new RealDate(...args);
  }
  FrozenDate.prototype = RealDate.prototype;
  FrozenDate.now = () => FIXED;
  FrozenDate.parse = RealDate.parse;
  FrozenDate.UTC = RealDate.UTC;
  Object.setPrototypeOf(FrozenDate, RealDate);
  Object.defineProperty(window, 'Date', {
    configurable: true,
    writable: true,
    value: FrozenDate,
  });
}

/**
 * 注入稳定性 CSS。
 * 用 page.evaluate 而不用 page.addStyleTag：404.html 响应带 CSP sandbox，
 * addStyleTag 会等待样式节点 load 事件而在沙箱页里一直不返回（实测挂到超时）。
 */
async function injectStabilityCss(page, css) {
  await page.evaluate((text) => {
    const style = document.createElement('style');
    style.setAttribute('data-vrt-stability', '');
    style.textContent = text;
    (document.head || document.documentElement).appendChild(style);
  }, css);
}

async function gotoStable(page, url) {
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 15_000 });
  } catch {
    // networkidle 超时（长轮询/慢资源）→ 降级，不当作失败
    await page.waitForLoadState('domcontentloaded').catch(() => {});
    await page.waitForTimeout(1_500);
  }
}

/**
 * 等首页开屏遮罩 #splashCover 自己走完（点击/3s 后淡出 600ms 再移除节点）。
 * 不等的话截图会落在「开屏页」和「真实首页」之间的随机时刻，基线必然抖。
 * 找不到该元素（其它页面）时立刻返回，不影响其它页。
 */
async function waitForSplashGone(page) {
  const splash = page.locator('#splashCover');
  if ((await splash.count()) === 0) return;
  await splash.waitFor({ state: 'detached', timeout: 12_000 }).catch(() => {});
}

/** 等首页首屏渲染完成（站点用 html.fk-booting 隐藏 main，渲染完成后摘掉） */
async function waitForAppBooted(page) {
  await page
    .waitForFunction(() => !document.documentElement.classList.contains('fk-booting'), null, {
      timeout: 15_000,
    })
    .catch(() => {});
}

for (const pageDef of PAGES) {
  test(`${pageDef.name} 视觉快照`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(freezeClockScript, FIXED_NOW);

    await gotoStable(page, `${BASE}${pageDef.path}`);

    if (pageDef.expectText) {
      // 确认没被跳走（404.html 的跳转由 serve.mjs 的 CSP sandbox 头冻结）
      expect(page.url(), `${pageDef.title} 应停留在自身 URL`).toContain(pageDef.path.replace(/\/$/, ''));
      await expect(page.locator('body')).toContainText(pageDef.expectText);
    }

    await waitForSplashGone(page);
    await waitForAppBooted(page);

    await injectStabilityCss(page, STABILITY_CSS);

    const mask = MASK_SELECTORS.map((selector) => page.locator(selector));

    await expect(page).toHaveScreenshot(`${pageDef.name}.png`, {
      mask,
      maxDiffPixelRatio: 0.01,
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
    });

    comparedCount += 1;
  });
}
