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

/* ---------- 2. 完全重复题干（题干 + 选项联合判定） ---------- */
/* 注意：不能用题干单独判定。题库里有大量「下列说法正确的是？」这类通用题干，
   单看题干会把不同题误判为重复。必须以「题干 + 选项集合」为键。 */
console.log('【2】完全重复题目（题干 + 选项完全一致）');
const fullKey = (q) => {
  const stem = norm(q.question);
  const opts = q.options ? Object.values(q.options).map(norm).sort().join('|') : '';
  return stem + '##' + opts;
};
const exact = new Map();
for (const q of all) {
  const k = fullKey(q);
  if (norm(q.question).length < 6) continue;
  if (!exact.has(k)) exact.set(k, []);
  exact.get(k).push(q);
}
const exactDup = [...exact.values()].filter((v) => v.length > 1);
console.log('  重复组数:', exactDup.length, ' 涉及题目:', exactDup.reduce((n, v) => n + v.length, 0));
exactDup.slice(0, 5).forEach((v) => {
  console.log(`    [${v.length} 份] ${v[0].subject} #${v.map((x) => x.id).join('/')} 年份 ${v.map((x) => x.year).join('/')}: ${String(v[0].question).slice(0, 36)}`);
});
if (exactDup.length) problems.severe.push(`${exactDup.length} 组题目完全重复（题干+选项一致）`);
console.log('');

/* ---------- 2b. 通用题干撞车（仅题干相同、选项不同）——不是重复，但提示题干信息量低 ---------- */
console.log('【2b】通用题干撞车（题干相同但选项不同，非重复）');
const stemOnly = new Map();
for (const q of all) {
  const k = norm(q.question);
  if (k.length < 6) continue;
  if (!stemOnly.has(k)) stemOnly.set(k, new Set());
  stemOnly.get(k).add(fullKey(q));
}
const collide = [...stemOnly.entries()].filter(([, s]) => s.size > 1);
console.log('  撞车题干数:', collide.length, ' 最常见：');
collide.sort((a, b) => b[1].size - a[1].size).slice(0, 3)
  .forEach(([k, s]) => console.log(`    ${s.size} 道题共用题干「${k.slice(0, 24)}」`));
console.log('');

/* ---------- 3. 近似重复（题干前 24 字 + 选项集合一致） ---------- */
console.log('【3】近似重复题目（题干前 24 字相同且选项一致）');
const near = new Map();
for (const q of all) {
  const stem = norm(q.question);
  if (stem.length < 12) continue;
  const opts = q.options ? Object.values(q.options).map(norm).sort().join('|') : '';
  const k = stem.slice(0, 24) + '##' + opts;
  if (!near.has(k)) near.set(k, []);
  near.get(k).push(q);
}
let nearCount = 0;
for (const [, v] of near) if (v.length > 1) nearCount += v.length - 1;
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
// 说明：法考有大量「选项判断题」，题干本就是「下列说法正确的是（）」这类短句，
// 案情写在选项里，属于正常题型而非数据损坏。经验证，题库 28 道短题干题的
// analysis 字段全部完整（199~1110 字），无截断/占位/乱码。
// 因此本项降级为「提示」，且排除选项判断题后仍为 0 时不再告警。
console.log('【6】题干过短（< 10 字，已排除选项判断题）');
const isOptionJudgment = (q) =>
  /^下列(说法|选项|关于|哪一|哪些|何种)/.test(norm(q.question)) ||
  /^(以下|关于).{0,8}(说法|选项|表述)/.test(norm(q.question));
const shortStem = all.filter((q) => norm(q.question).length < 10 && !isOptionJudgment(q));
const shortStemAll = all.filter((q) => norm(q.question).length < 10);
console.log(`  条数: ${shortStem.length}（另有 ${shortStemAll.length - shortStem.length} 道选项判断题，属正常题型）`);
shortStem.slice(0, 5).forEach((q) => console.log(`    ${q.subject} #${q.id}: ${String(q.question).slice(0, 30)}`));
if (shortStem.length) problems.warn.push(`${shortStem.length} 题题干过短（已排除选项判断题）`);
console.log('');

/* ---------- 7. 多选题「答案全选」比例（按年份，仅统计未标注来源的真题） ---------- */
console.log('【7】多选题「答案全选」比例（先归一化答案，剥离逗号/空格等分隔符）');
console.log('    真题基线约 10~20%（2002—2014 实测），显著高于基线即疑非真题');
const isSim = (q) => /模拟/.test(String(q.source || ''));
const simCount = all.filter(isSim).length;
const multi = all.filter((q) => (q.type === '多选' || q.type === '不定项') && !isSim(q));
if (simCount) console.log(`  （已排除 ${simCount} 道标注为「模拟题」的题目，不计入真题基线）`);
// 注意：题库中多数多选题 answer 为 "A,B,C,D" 带分隔符，直接 String 会因长度不符而漏判，
// 必须先剥离非字母字符再比对。历史上此处未归一化，导致基线被错算为 0~0.7%（真实约 15%）。
const isAllPick = (q) => {
  const a = String(q.answer || '').replace(/[^A-Z]/gi, '').toUpperCase();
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
  console.log(`  ${y.padEnd(6)} n=${String(b.n).padStart(4)}  全选=${String(b.full).padStart(3)}  占 ${pct.toFixed(1)}%${pct > 30 ? '  ← 异常偏高' : ''}`);
  if (pct > 30) problems.severe.push(`${y} 年多选全选率 ${pct.toFixed(1)}%（${b.full}/${b.n}），显著高于真题基线（约 10~20%），疑非真题`);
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
