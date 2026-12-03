#!/usr/bin/env node
// report-path.mjs — 打印 HTML 报告的绝对路径（npm run vrt:report）
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const REPORT_DIR = resolve('report/html');
const REPORT_INDEX = resolve(REPORT_DIR, 'index.html');

if (!existsSync(REPORT_INDEX)) {
  console.log('尚未生成 HTML 报告：先跑一次 npm run vrt 或 npm run vrt:update');
  console.log(`报告目录：${REPORT_DIR}`);
  process.exit(1);
}

const { mtime } = statSync(REPORT_INDEX);
console.log(`HTML 报告：${REPORT_INDEX}`);
console.log(`报告目录：${REPORT_DIR}`);
console.log(`生成时间：${mtime.toLocaleString('zh-CN')}`);
console.log('用浏览器打开上面的 index.html 即可查看（含 diff 图）。');
