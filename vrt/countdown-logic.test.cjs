/* 倒计时考期逻辑回归测试（纯函数，不依赖 DOM）
   运行：node vrt/countdown-logic.test.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'countdown.js'), 'utf8');
function grab(re) {
  const m = src.match(re);
  if (!m) throw new Error('未匹配到片段: ' + re);
  return m[0];
}

const snippets = [
  /var EXAM_SCHEDULE = \{[\s\S]*?\n  \};/,
  /var LEGACY_TARGETS = [^\n]*\n/,
  /var DEFAULTS = \{[\s\S]*?\n  \};/,
  /function nthWeekday[\s\S]*?\n  \}/,
  /function estimateTarget[\s\S]*?\n  \}/,
  /function phaseTarget[\s\S]*?\n  \}/,
  /function resolvePhase[^\n]*\n/,
  /function isEstimated[^\n]*\n/,
  /function pad[^\n]*\n/,
  /function weekday[^\n]*\n/,
  /function fmtExam[\s\S]*?\n  \}/,
];

const script = `
${snippets.map(grab).join('\n')}
var state = JSON.parse(JSON.stringify(DEFAULTS));
globalThis.__api = { phaseTarget, resolvePhase, isEstimated, fmtExam, DEFAULTS, LEGACY_TARGETS };
globalThis.__setState = function (s) { state = s; };
globalThis.__getState = function () { return state; };
`;

const ctx = vm.createContext({ Date, JSON, String, isNaN, globalThis: null });
ctx.globalThis = ctx;
vm.runInContext(script, ctx);

const api = ctx.__api;
let fail = 0;
function check(name, cond, extra) {
  if (cond) { console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  → ' + extra : '')); }
}

console.log('【1】2026 备考季内必须显示官方日期（冻结到 2026-06-01）');
{
  const RealDate = Date;
  const frozen = new RealDate('2026-06-01T10:00:00+08:00').getTime();
  const OrigNow = Date.now;
  Date.now = () => frozen;
  ctx.__setState(JSON.parse(JSON.stringify(api.DEFAULTS)));
  const o = api.phaseTarget('objective');
  const s = api.phaseTarget('subjective');
  check('客观题目标为 2026-09-12', o.date.getFullYear() === 2026 && o.date.getMonth() === 8 && o.date.getDate() === 12,
    api.fmtExam(o.date));
  check('主观题目标为 2026-10-18', s.date.getFullYear() === 2026 && s.date.getMonth() === 9 && s.date.getDate() === 18,
    api.fmtExam(s.date));
  check('官方表内的日期不标记为预估', o.estimated === false && s.estimated === false);
  Date.now = OrigNow;
}

console.log('【2】历史错误考期必须被纠正（老用户 localStorage 迁移）');
{
  check('9/20 被识别为客观题的旧值', api.LEGACY_TARGETS['2026-09-20T09:00'] === 'objective');
  check('11/30 被识别为主观题的旧值', api.LEGACY_TARGETS['2026-11-30T18:00'] === 'subjective');
  check('默认值已不含错误日期',
    !Object.values(api.DEFAULTS.phases).some(p => p.target === '2026-09-20T09:00' || p.target === '2026-11-30T18:00'));
}

console.log('【3】考期已过时必须顺延到下一考季，且不再出现「已开考」死循环');
{
  // 模拟 2027-12 访问：2026 考期早已结束，表中无 2027 → 走预估
  const RealDate = Date;
  const frozen = new RealDate('2027-12-05T10:00:00+08:00').getTime();
  const OrigNow = Date.now;
  Date.now = () => frozen;
  ctx.__setState(JSON.parse(JSON.stringify(api.DEFAULTS)));
  const o = api.phaseTarget('objective');
  const s = api.phaseTarget('subjective');
  check('客观题顺延到 2028 年（非停留在 2026）', o.date.getFullYear() >= 2028, api.fmtExam(o.date));
  check('客观题顺延后落在周末', o.date.getDay() === 6 || o.date.getDay() === 0,
    '周' + o.date.getDay());
  check('主观题顺延到 2028 年', s.date.getFullYear() >= 2028, api.fmtExam(s.date));
  check('主观题顺延后月份仍为 10 月（不会漂到 12 月）', s.date.getMonth() === 9, api.fmtExam(s.date));
  check('主观题顺延后落在周末', s.date.getDay() === 6 || s.date.getDay() === 0, '周' + s.date.getDay());
  check('预估考期必须被标记', o.estimated === true && s.estimated === true);
  Date.now = OrigNow;
}

console.log('【4】用户自定义的未来日期优先于官方表');
{
  const st = JSON.parse(JSON.stringify(api.DEFAULTS));
  st.phases.objective.target = '2027-09-18T09:00';
  ctx.__setState(st);
  const o = api.phaseTarget('objective');
  check('自定义日期被原样采用', o.date.getFullYear() === 2027 && o.date.getDate() === 18, api.fmtExam(o.date));
  check('自定义日期不标记预估', o.estimated === false);
}

console.log('');
if (fail) { console.log('结果：' + fail + ' 项失败'); process.exit(1); }
console.log('结果：全部通过');
