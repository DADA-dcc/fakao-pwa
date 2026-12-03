/**
 * 题库内容质量审计（补充 validate-questions.mjs：那个查结构，这个查内容）
 *
 * 用法：node scripts/audit-questions.mjs
 *
 * 检查项：
 *   1) 答案分布偏差：单选答案 A/B/C/D 若某字母占比异常，多为录入错误或编题痕迹
 *   2) 完全重复题干（去空白与标点后比对）
 *   3) 近似重复题干（前 24 字相同）
 *   4) 解析过短（< 20 字）—— 对法考产品而言解析过短等于没有解析
 *   5) 同一题内选项文本重复
 *   6) 题干过短（< 10 字）
 *   7) 年份分布（2018 年起官方不公布真题，2025 年题目需核实来源）
 *
 * 只读，不修改任何文件。退出码：0 = 无严重问题；1 = 存在严重问题
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUESTIONS_DIR = path.join(ROOT, 'questions');

const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));

const index = await readJson(path.join(QUESTIONS_DIR, 'index.json'));
const all = [];

for (const [subject, meta] of Object.entries(index.subjects)) {
  const files = meta.parts
    ? meta.parts.map((p) => path.join(QUESTIONS_DIR, p))
    : [path.join(QUESTIONS_DIR, `${subject}.json`)];
  for (const f of files) {
    const items = await readJson(f);
    for (const q of items) all.push({ ...q, __file: path.basename(f) });
  }
}

const norm = (s) => String(s || '').replace(/[\s\u3000，。、；：""''（）()《》【】?!？！,.;:]/g, '');

console.log('题库内容质量审计');
console.log('题目总数:', all.length);
console.log('');

const problems = { severe: [], warn: [] };

/* ---------- 1. 单选答案分布 ---------- */
console.log('【1】单选答案分布（法考真题 A/B/C/D 应大致均衡，单字母 >40% 需人工复核）');
const singleBySubject = new Map();
for (const q of all) {
  if (q.type !== '单选') continue;
  if (!singleBySubject.has(q.subject)) singleBySubject.set(q.subject, { A: 0, B: 0, C: 0, D: 0, total: 0 });
  const s = singleBySubject.get(q.subject);
  const a = String(q.answer || '').trim().toUpperCase();
  if (s[a] !== undefined) s[a]++;
  s.total++;
}
for (const [subject, s] of singleBySubject) {
  const dist = ['A', 'B', 'C', 'D'].map((k) => `${k}:${s[k]}`).join(' ');
  const max = Math.max(s.A, s.B, s.C, s.D);
  const ratio = s.total ? max / s.total : 0;
  const flag = ratio > 0.4 ? '  ← 偏斜' : '';
  console.log(`  ${subject.padEnd(12)} n=${String(s.total).padStart(4)}  ${dist}  峰值 ${(ratio * 100).toFixed(0)}%${flag}`);
  if (ratio > 0.4) problems.warn.push(`${subject} 单选答案偏斜（峰值 ${(ratio * 100).toFixed(0)}%）`);
}
console.log('');

/* ---------- 2. 完全重复题干 ---------- */
console.log('【2】完全重复题干');
const exact = new Map();
for (const q of all) {
  const k = norm(q.question);
  if (!k) continue;
  if (!exact.has(k)) exact.set(k, []);
  exact.get(k).push(q);
}
const exactDup = [...exact.entries()].filter(([, v]) => v.length > 1);
console.log('  重复组数:', exactDup.length, ' 涉及题目:', exactDup.reduce((n, [, v]) => n + v.length, 0));
exactDup.slice(0, 5).forEach(([k, v]) => {
  console.log(`    [${v.length} 份] ${v[0].subject} #${v[0].id}: ${String(v[0].question).slice(0, 40)}...`);
});
if (exactDup.length) problems.severe.push(`${exactDup.length} 组完全重复题干`);
console.log('');

/* ---------- 3. 近似重复（前 24 字） ---------- */
console.log('【3】近似重复题干（前 24 字相同且答案一致）');
const near = new Map();
for (const q of all) {
  const k = norm(q.question).slice(0, 24);
  if (k.length < 12) continue;
  if (!near.has(k)) near.set(k, []);
  near.get(k).push(q);
}
let nearCount = 0;
for (const [, v] of near) {
  const ansSet = new Set(v.map((x) => String(x.answer)));
  if (v.length > 1 && ansSet.size === 1) nearCount += v.length - 1;
}
console.log('  疑似重复条数:', nearCount);
if (nearCount > 0) problems.warn.push(`${nearCount} 条疑似近似重复`);
console.log('');

/* ---------- 4. 解析过短 ---------- */
console.log('【4】解析过短（< 20 字）');
const shortAnalysis = all.filter((q) => norm(q.analysis).length < 20);
console.log('  条数:', shortAnalysis.length);
shortAnalysis.slice(0, 5).forEach((q) => {
  console.log(`    ${q.subject} #${q.id}: ${String(q.analysis || '').slice(0, 30)}`);
});
if (shortAnalysis.length) problems.warn.push(`${shortAnalysis.length} 题解析过短`);
console.log('');

/* ---------- 5. 选项文本重复 ---------- */
console.log('【5】同一题内选项文本重复');
const dupOption = all.filter((q) => {
  if (!q.options) return false;
  const vals = Object.values(q.options).map(norm).filter(Boolean);
  return new Set(vals).size !== vals.length;
});
console.log('  条数:', dupOption.length);
dupOption.slice(0, 5).forEach((q) => console.log(`    ${q.subject} #${q.id}`));
if (dupOption.length) problems.severe.push(`${dupOption.length} 题选项文本重复`);
console.log('');

/* ---------- 6. 题干过短 ---------- */
console.log('【6】题干过短（< 10 字）');
const shortStem = all.filter((q) => norm(q.question).length < 10);
console.log('  条数:', shortStem.length);
shortStem.slice(0, 5).forEach((q) => console.log(`    ${q.subject} #${q.id}: ${String(q.question).slice(0, 30)}`));
if (shortStem.length) problems.severe.push(`${shortStem.length} 题题干过短`);
console.log('');

/* ---------- 7. 多选题「答案全选」比例（按年份） ---------- */
console.log('【7】多选题「答案全选」比例（法考真题全选极罕见，基线 0~1%）');
const multi = all.filter((q) => q.type === '多选' || q.type === '不定项');
const isAllPick = (q) => {
  const a = String(q.answer || '').toUpperCase();
  if (!q.options || !a) return false;
  const opts = Object.keys(q.options).map((x) => x.toUpperCase()).sort().join('');
  return a.length === opts.length && a.split('').sort().join('') === opts;
};
const byYearMulti = new Map();
for (const q of multi) {
  const y = String(q.year);
  if (!byYearMulti.has(y)) byYearMulti.set(y, { n: 0, full: 0 });
  const b = byYearMulti.get(y);
  b.n++;
  if (isAllPick(q)) b.full++;
}
for (const [y, b] of [...byYearMulti.entries()].sort((a, c) => a[0].localeCompare(c[0]))) {
  if (b.n < 20) continue;
  const pct = (b.full / b.n) * 100;
  console.log(`  ${y.padEnd(6)} n=${String(b.n).padStart(4)}  全选=${String(b.full).padStart(3)}  占 ${pct.toFixed(1)}%${pct > 15 ? '  ← 异常偏高' : ''}`);
  if (pct > 15) problems.severe.push(`${y} 年多选全选率 ${pct.toFixed(1)}%（${b.full}/${b.n}），显著偏离真题基线，疑非真题`);
}
console.log('');

/* ---------- 8. 年份分布 ---------- */
console.log('【8】年份分布');
const years = new Map();
for (const q of all) years.set(String(q.year), (years.get(String(q.year)) || 0) + 1);
const sorted = [...years.entries()].sort((a, b) => a[0].localeCompare(b[0]));
console.log('  ' + sorted.map(([y, n]) => `${y}:${n}`).join('  '));
const y2025 = years.get('2025') || 0;
const y2026 = years.get('2026') || 0;
console.log(`  2018 年起官方不公布真题；标注 2025 年 ${y2025} 题、2026 年 ${y2026} 题`);
if (y2025 + y2026 > 0) problems.warn.push(`${y2025 + y2026} 题标注为 2025/2026 年（官方不公布，需核实来源）`);
console.log('');

console.log('='.repeat(56));
if (problems.severe.length) {
  console.log('严重问题：');
  problems.severe.forEach((p) => console.log('  ✗ ' + p));
}
if (problems.warn.length) {
  console.log('需人工复核：');
  problems.warn.forEach((p) => console.log('  ! ' + p));
}
if (!problems.severe.length && !problems.warn.length) console.log('未发现内容层问题。');
process.exit(problems.severe.length ? 1 : 0);
