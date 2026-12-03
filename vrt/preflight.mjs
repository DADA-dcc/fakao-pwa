#!/usr/bin/env node
// preflight.mjs — 跑 vrt 之前检查依赖是否装好，给出明确的「先安装」提示。
//
// 为什么需要：node_modules 不存在时，`npx playwright` 会去 registry 找
// playwright 包并报 `error: unknown command 'test'`，看不出是缺依赖。
// 这里提前拦下，退出码非 0，并直接打印该跑哪两条命令。
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const VRT_DIR = resolve(import.meta.dirname);
const NODE_MODULES = resolve(VRT_DIR, 'node_modules');
const PLAYWRIGHT_PKG = resolve(NODE_MODULES, '@playwright', 'test');
const LOCKFILE = resolve(VRT_DIR, 'package-lock.json');

if (existsSync(PLAYWRIGHT_PKG)) process.exit(0);

const hasLock = existsSync(LOCKFILE);
console.error('');
console.error('✗ vrt 依赖未安装：找不到 node_modules/@playwright/test');
console.error('');
console.error('  请先在 vrt/ 目录执行：');
console.error('');
console.error(`    cd ${VRT_DIR}`);
if (hasLock) {
  console.error('    npm ci                  # 按 package-lock.json 精确安装');
} else {
  console.error('    npm install             # 生成 package-lock.json 并安装');
}
console.error('    npx playwright install  # 装驱动依赖（复用系统 Edge/Chrome，不下载 Chromium）');
console.error('');
console.error('  然后再跑 npm run vrt。首次没有基线时先跑 npm run vrt:update。');
console.error('');
process.exit(1);
