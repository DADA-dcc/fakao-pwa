/**
 * 静态资源引用一致性校验
 *
 * 背景：2026-12-09 巡检发现 sw.js 的 CORE_SHELL 仍引用已改名的
 * `./assets/app.bundle.css`（实际为 app.bundle.<hash8>.css），导致新装用户
 * 首屏样式未进入外壳缓存，离线冷启动可能白屏。此脚本把这类问题挡在 CI。
 *
 * 检查项：
 *   1) index.html / manifest.json 中引用的本地资源是否存在
 *   2) sw.js CORE_SHELL / OPTIONAL_ASSETS 中的路径是否存在
 *   3) index.html 引用的样式、内联脚本、题库 Worker 是否都进入 CORE_SHELL
 *   4) 文件名中的 8 位内容哈希是否与内容一致（仅提示，不阻塞）
 *
 * 用法：node scripts/check-asset-refs.mjs
 * 退出码：0 = 通过（可含提示）；1 = 存在缺失或漏预缓存
 */
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(ROOT, rel), "utf8");

const errors = [];
const warnings = [];

const normalize = (url) => url.replace(/[?#].*$/, "");
const isLocal = (url) => url.startsWith("./") || (url.startsWith("/") && !url.startsWith("//"));
const toRel = (url) => {
  const clean = normalize(url).replace(/^\.\//, "").replace(/^\//, "");
  return clean === "" ? "index.html" : clean;
};

const html = read("index.html");
const refs = new Set();
for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)) {
  if (isLocal(m[1])) refs.add(m[1]);
}

const manifest = JSON.parse(read("manifest.json"));
for (const item of [...(manifest.icons || []), ...(manifest.screenshots || [])]) {
  if (item.src) refs.add("./" + item.src.replace(/^\//, ""));
}
for (const shortcut of manifest.shortcuts || []) {
  for (const icon of shortcut.icons || []) {
    if (icon.src) refs.add("./" + icon.src.replace(/^\//, ""));
  }
}

for (const url of refs) {
  const rel = toRel(url);
  if (!existsSync(path.join(ROOT, rel))) errors.push(`HTML/Manifest 引用的文件不存在：${url} -> ${rel}`);
}

const readSwArray = (name) => {
  const m = read("sw.js").match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`));
  if (!m) {
    errors.push(`sw.js 中未找到 ${name} 数组`);
    return [];
  }
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).filter(isLocal);
};

const core = readSwArray("CORE_SHELL");
const optional = readSwArray("OPTIONAL_ASSETS");

for (const url of [...core, ...optional]) {
  const rel = toRel(url);
  if (!existsSync(path.join(ROOT, rel))) errors.push(`SW 预缓存路径不存在：${url} -> ${rel}`);
}

// 首屏必需的资源：HTML 里引用的 hashed CSS / inline 脚本 / 题库 Worker
const required = [...refs].filter((url) => {
  const p = normalize(url);
  return /\/assets\/(?:app\.bundle\..+\.css|inline-\d+\..+\.js)$/.test(p) ||
    /\/workers\/questions-worker\.js$/.test(p);
});
for (const url of required) {
  if (!core.some((c) => normalize(c) === normalize(url))) {
    errors.push(`首屏资源未进入 CORE_SHELL：${url}`);
  }
}

// 内容哈希提示：文件名里的 hash8 约定由 scripts/rehash-inline.mjs 维护
for (const url of core) {
  const rel = toRel(url);
  const m = path.basename(rel).match(/^(?:app\.bundle|inline-\d+)\.([0-9a-f]{8})\.(?:css|js)$/);
  if (!m) continue;
  const actual = createHash("sha256").update(readFileSync(path.join(ROOT, rel))).digest("hex").slice(0, 8);
  if (actual !== m[1]) warnings.push(`内容哈希与文件名不一致：${rel}（文件名 ${m[1]}，实际 ${actual}）`);
}

console.log(`资源引用校验：HTML/Manifest ${refs.size} 条，CORE_SHELL ${core.length} 条，OPTIONAL_ASSETS ${optional.length} 条`);
if (warnings.length) {
  console.log(`提示 ${warnings.length} 条：`);
  for (const w of warnings) console.log(`  - ${w}`);
}
if (errors.length) {
  console.error(`\n✗ 发现 ${errors.length} 个问题：`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("✓ 资源引用与预缓存清单一致");
