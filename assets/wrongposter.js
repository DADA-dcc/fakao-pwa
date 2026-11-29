/* ============================================================
 * 法考错题本 → 一键生成分享海报（原生实现）
 * - 顶部导航「错题海报」按钮 + 弹层
 * - 自动读取本项目真实错题：window.allQuestions / wrongQuestions / userProgress
 *   （读不到时回退 localStorage: fakao_wrong_questions / fakao_progress）
 * - 勾选若干道错题 → Canvas 生成竖版分享海报（分组/题干摘要/答案对照）→ 下载 PNG
 * - 提供「示例数据」便于在错题本为空时预览；跟随站点主题；无外链、离线、符合 CSP
 * ============================================================ */
(function () {
  'use strict';
  if (window.__fkwpInit) return;
  window.__fkwpInit = true;

  var MAX_SELECT = 10; // 海报最多展示题数，避免过长

  var SAMPLE = [
    { id: 9001, subject: '民法', title: '甲将名画借乙展览，乙擅自以自己名义卖给不知情的丙并交付，丙又赠与丁并交付。下列哪些说法正确？', answer: 'ABC', myAnswer: 'AB' },
    { id: 9002, subject: '刑法', title: '关于正当防卫与紧急避险的界限，下列哪一说法是正确的？', answer: 'D', myAnswer: 'B' },
    { id: 9003, subject: '法理学', title: '关于法律解释方法的位阶与立法解释、司法解释权限，下列说法错误的是？', answer: 'C', myAnswer: 'A' },
    { id: 9004, subject: '民诉法', title: '关于举证责任倒置的情形，下列哪一选项符合现行规定？', answer: 'B', myAnswer: 'C' }
  ];

  var els = {}, sel = {}, usingSample = false, filterSubject = 'ALL', curList = [];

  /* ---------- 取数（优先全局，回退 localStorage） ---------- */
  function bank() {
    try { if (typeof allQuestions !== 'undefined' && Array.isArray(allQuestions) && allQuestions.length) return allQuestions; } catch (e) {}
    try { if (typeof questions !== 'undefined' && Array.isArray(questions) && questions.length) return questions; } catch (e) {}
    return [];
  }
  function wrongIds() {
    try { if (typeof wrongQuestions !== 'undefined' && Array.isArray(wrongQuestions)) return wrongQuestions.slice(); } catch (e) {}
    try { return JSON.parse(localStorage.getItem('fakao_wrong_questions') || '[]'); } catch (e) { return []; }
  }
  function progressMap() {
    try { if (typeof userProgress !== 'undefined' && userProgress && typeof userProgress === 'object') return userProgress; } catch (e) {}
    try { return JSON.parse(localStorage.getItem('fakao_progress') || '{}'); } catch (e) { return {}; }
  }
  function ansStr(a) { if (a == null) return ''; if (Array.isArray(a)) return a.join(''); return String(a); }
  function optsText(q) {
    var o = q && q.options; if (!o) return '';
    if (Array.isArray(o)) return o.map(function (x, i) { return (String.fromCharCode(65 + i)) + '.' + (typeof x === 'string' ? x : (x && x.text) || ''); }).join('  ');
    if (typeof o === 'object') return Object.keys(o).sort().map(function (k) { return k + '.' + o[k]; }).join('  ');
    return '';
  }

  function collectReal() {
    var ids = wrongIds(); var pm = progressMap(); var bk = bank(); var map = {};
    bk.forEach(function (q) { if (q && q.id != null) map[String(q.id)] = q; });
    var list = [];
    ids.forEach(function (id) {
      var q = map[String(id)];
      if (!q) return;
      var rec = pm[id] || {};
      list.push({ id: id, subject: q.subject || '未分类', title: q.title || '', answer: ansStr(q.answer), myAnswer: ansStr(rec.userAnswer) });
    });
    return { list: list, missing: ids.length - list.length, bankLoaded: bk.length > 0, rawCount: ids.length };
  }

  /* ---------- 样式 ---------- */
  function injectStyles() {
    if (document.getElementById('fkwpStyles')) return;
    var css = ''
      + '.fkwp-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0 8px}'
      + '.fkwp-mini{padding:6px 11px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid var(--border-color);background:var(--bg-card);color:var(--text-main)}'
      + '.fkwp-mini.primary{background:var(--brand-accent);border-color:var(--brand-accent);color:#fff}'
      + '.fkwp-count{font-size:12px;color:var(--text-muted);margin-left:auto}'
      + '.fkwp-list{max-height:44vh;overflow-y:auto;border:1px solid var(--border-color);border-radius:12px;background:var(--bg-subtle)}'
      + '.fkwp-row{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-bottom:1px solid var(--border-color);cursor:pointer}'
      + '.fkwp-row:last-child{border-bottom:0}'
      + '.fkwp-row:hover{background:color-mix(in srgb,var(--bg-card) 60%,transparent)}'
      + '.fkwp-cb{width:18px;height:18px;margin-top:2px;flex:0 0 auto;accent-color:var(--brand-accent)}'
      + '.fkwp-rowmain{min-width:0;flex:1}'
      + '.fkwp-subj{display:inline-block;font-size:10px;font-weight:800;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--brand-accent) 16%,transparent);color:var(--brand-accent);border:1px solid color-mix(in srgb,var(--brand-accent) 30%,transparent);margin-right:6px}'
      + '.fkwp-title{font-size:12.5px;color:var(--text-main);line-height:1.5;margin-top:3px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}'
      + '.fkwp-ans{font-size:11px;margin-top:4px}'
      + '.fkwp-mine{color:#e11d48;font-weight:700}.fkwp-correct{color:#16a34a;font-weight:700}'
      + '.fkwp-empty{text-align:center;color:var(--text-muted);font-size:12.5px;padding:26px 12px;line-height:1.6}'
      + '.fkwp-cardwrap{margin-top:12px;border-top:1px dashed var(--border-color);padding-top:12px}'
      + '.fkwp-cardwrap canvas{width:100%;max-width:320px;display:block;margin:0 auto;border-radius:12px;box-shadow:0 10px 30px -16px rgba(2,8,23,.6)}'
      + '.fkwp-card-actions{display:flex;gap:8px;margin-top:10px;justify-content:center}'
      + '.fkwp-card-actions .fkwp-mini{flex:1;max-width:200px}'
      + '.fkwp-subjbar{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}'
      + '.fkwp-subjbar[hidden]{display:none}'
      + '.fkwp-chip{font-size:11.5px;padding:4px 10px;border-radius:999px;border:1px solid var(--border-color);background:var(--bg-card);color:var(--text-muted);cursor:pointer;font-weight:600;line-height:1}'
      + '.fkwp-chip.is-active{background:var(--brand-accent);border-color:var(--brand-accent);color:#fff}';
    var st = document.createElement('style'); st.id = 'fkwpStyles'; st.textContent = css; document.head.appendChild(st);
  }

  /* ---------- 导航按钮 ---------- */
  function injectButton() {
    if (document.getElementById('fkwpOpenBtn')) return;
    var anchor = document.getElementById('fkcdOpenBtn') || document.getElementById('openAiModalBtn') || document.getElementById('openReportModalBtn');
    if (!anchor || !anchor.parentNode) return;
    var btn = document.createElement('button');
    btn.id = 'fkwpOpenBtn'; btn.type = 'button'; btn.title = '错题分享海报';
    btn.className = 'px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium flex items-center gap-1 transition';
    btn.innerHTML = '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4v5"/></svg><span class="hidden sm:inline">错题海报</span>';
    btn.addEventListener('click', openModal);
    anchor.parentNode.insertBefore(btn, anchor);
  }

  /* ---------- 弹层 ---------- */
  function buildModal() {
    if (document.getElementById('fkwpModal')) return;
    var wrap = document.createElement('div');
    wrap.id = 'fkwpModal';
    wrap.className = 'hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4';
    wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'fkwpTitle');
    wrap.innerHTML =
      '<div class="theme-card w-full max-w-xl rounded-t-2xl sm:rounded-2xl p-4 sm:p-5 max-h-[88vh] overflow-y-auto shadow-2xl">' +
        '<div class="modal-head">' +
          '<div class="modal-head-main"><span class="modal-head-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4v5"/></svg></span>' +
            '<div class="min-w-0"><h3 class="modal-title" id="fkwpTitle">错题分享海报</h3><p class="modal-sub">勾选你的错题 → 一键生成可分享的竖版海报</p></div></div>' +
          '<button id="fkwpClose" type="button" class="modal-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button>' +
        '</div>' +
        '<div class="fkwp-toolbar">' +
          '<button type="button" class="fkwp-mini" id="fkwpSelAll">全选</button>' +
          '<button type="button" class="fkwp-mini" id="fkwpClear">清空</button>' +
          '<button type="button" class="fkwp-mini" id="fkwpSample">用示例数据</button>' +
          '<span class="fkwp-count" id="fkwpCount">已选 0 道</span>' +
        '</div>' +
        '<div class="fkwp-subjbar" id="fkwpSubjBar"></div>' +
        '<div class="fkwp-list" id="fkwpList"></div>' +
        '<div class="fkwp-toolbar"><button type="button" class="fkwp-mini primary" id="fkwpGen" style="flex:1">生成海报</button></div>' +
        '<div class="fkwp-cardwrap hidden" id="fkwpCardWrap">' +
          '<canvas id="fkwpCanvas"></canvas>' +
          '<div class="fkwp-card-actions"><button type="button" class="fkwp-mini primary" id="fkwpDownload">下载 PNG</button><button type="button" class="fkwp-mini" id="fkwpCardClose">收起</button></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);
    els.modal = wrap;
    els.list = wrap.querySelector('#fkwpList');
    els.subjBar = wrap.querySelector('#fkwpSubjBar');
    els.count = wrap.querySelector('#fkwpCount');
    els.cardWrap = wrap.querySelector('#fkwpCardWrap');
    els.canvas = wrap.querySelector('#fkwpCanvas');
    wrap.querySelector('#fkwpClose').addEventListener('click', closeModal);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) closeModal(); });
    wrap.querySelector('#fkwpGen').addEventListener('click', generate);
    wrap.querySelector('#fkwpDownload').addEventListener('click', download);
    wrap.querySelector('#fkwpCardClose').addEventListener('click', function () { els.cardWrap.classList.add('hidden'); });
    wrap.querySelector('#fkwpSample').addEventListener('click', function () {
      usingSample = true; sel = {}; SAMPLE.forEach(function (q, i) { sel['s' + i] = true; }); renderList();
    });
    wrap.querySelector('#fkwpSelAll').addEventListener('click', function () {
      sel = {}; curList.forEach(function (q) { if (Object.keys(sel).length < MAX_SELECT) sel[q.__k] = true; });
      renderList();
    });
    wrap.querySelector('#fkwpClear').addEventListener('click', function () { sel = {}; renderList(); });
  }

  function current() {
    if (usingSample) {
      var n = SAMPLE.map(function (q, i) { return { __k: 's' + i, id: q.id, subject: q.subject, title: q.title, answer: q.answer, myAnswer: q.myAnswer }; });
      return { normalized: n, missing: 0, bankLoaded: true, rawCount: SAMPLE.length, sample: true };
    }
    var r = collectReal();
    var n = r.list.map(function (q, i) { return { __k: 'r' + i, id: q.id, subject: q.subject, title: q.title, answer: q.answer, myAnswer: q.myAnswer }; });
    return { normalized: n, missing: r.missing, bankLoaded: r.bankLoaded, rawCount: r.rawCount, sample: false };
  }

  function renderList() {
    var data = current();
    var all = data.normalized;
    // 科目集合（按错题里实际出现的科目）
    var subjects = [];
    all.forEach(function (q) { if (q.subject && subjects.indexOf(q.subject) < 0) subjects.push(q.subject); });
    if (filterSubject !== 'ALL' && subjects.indexOf(filterSubject) < 0) filterSubject = 'ALL';
    // 渲染科目筛选 chips
    if (els.subjBar) {
      if (all.length) {
        var chips = ['<button type="button" class="fkwp-chip' + (filterSubject === 'ALL' ? ' is-active' : '') + '" data-subj="ALL">全部(' + all.length + ')</button>'];
        subjects.forEach(function (s) {
          var c = all.filter(function (q) { return q.subject === s; }).length;
          chips.push('<button type="button" class="fkwp-chip' + (filterSubject === s ? ' is-active' : '') + '" data-subj="' + esc(s) + '">' + esc(s) + '(' + c + ')</button>');
        });
        els.subjBar.innerHTML = chips.join('');
        els.subjBar.hidden = false;
        Array.prototype.forEach.call(els.subjBar.querySelectorAll('.fkwp-chip'), function (b) {
          b.addEventListener('click', function () { filterSubject = b.getAttribute('data-subj'); renderList(); });
        });
      } else { els.subjBar.innerHTML = ''; els.subjBar.hidden = true; }
    }
    if (all.length === 0) {
      var msg;
      if (!data.sample && data.rawCount > 0 && !data.bankLoaded) msg = '题库还在加载中，请稍后再点开（或先用「示例数据」预览效果）。';
      else if (!data.sample && data.rawCount > 0 && data.missing > 0) msg = '错题本有 ' + data.rawCount + ' 道，但题库尚未加载完，暂无法取到题目内容。';
      else msg = '错题本还是空的——先去刷几道题、答错后会自动收录，再来生成海报。也可点上方「用示例数据」预览。';
      els.list.innerHTML = '<div class="fkwp-empty">' + msg + '</div>';
      els.count.textContent = '已选 0 道';
      curList = [];
      return;
    }
    var list = (filterSubject === 'ALL') ? all.slice() : all.filter(function (q) { return q.subject === filterSubject; });
    curList = list;
    if (list.length === 0) {
      els.list.innerHTML = '<div class="fkwp-empty">该科目下暂无错题。</div>';
      var c0 = Object.keys(sel).length;
      els.count.textContent = '已选 ' + c0 + ' 道（当前科目无题）';
      return;
    }
    var html = list.map(function (q) {
      var checked = sel[q.__k] ? ' checked' : '';
      return '<label class="fkwp-row" data-key="' + q.__k + '">' +
        '<input type="checkbox" class="fkwp-cb"' + checked + '>' +
        '<div class="fkwp-rowmain">' +
          '<span class="fkwp-subj">' + esc(q.subject) + '</span>' +
          '<span style="font-size:10px;color:var(--text-muted)">#' + esc(q.id) + '</span>' +
          '<div class="fkwp-title">' + esc(q.title || '（无题干）') + '</div>' +
          '<div class="fkwp-ans">我的答案：<span class="fkwp-mine">' + (esc(q.myAnswer) || '—') + '</span>　正确答案：<span class="fkwp-correct">' + (esc(q.answer) || '—') + '</span></div>' +
        '</div></label>';
    }).join('');
    els.list.innerHTML = html;
    var cnt = Object.keys(sel).length;
    var scope = (filterSubject === 'ALL') ? ('共 ' + all.length + ' 道') : ('当前科目 ' + list.length + ' 道 / 共 ' + all.length + ' 道');
    els.count.textContent = '已选 ' + cnt + ' 道 · ' + scope + (cnt > MAX_SELECT ? '（最多展示 ' + MAX_SELECT + ' 道）' : '');
    // 勾选交互
    Array.prototype.forEach.call(els.list.querySelectorAll('.fkwp-row'), function (row) {
      var cb = row.querySelector('input');
      row.addEventListener('click', function (e) {
        if (e.target !== cb) { cb.checked = !cb.checked; }
        var k = row.getAttribute('data-key');
        if (cb.checked) {
          if (Object.keys(sel).length >= MAX_SELECT && !sel[k]) { cb.checked = false; return; }
          sel[k] = true;
        } else { delete sel[k]; }
        els.count.textContent = '已选 ' + Object.keys(sel).length + ' 道 · ' + scope;
      });
    });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  /* ---------- Canvas 海报 ---------- */
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function wrapLines(ctx, text, maxW, maxLines) {
    var chars = String(text).split(''); var line = '', lines = [];
    for (var i = 0; i < chars.length; i++) {
      var t = line + chars[i];
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = chars[i]; if (lines.length >= maxLines) { break; } }
      else line = t;
    }
    if (line && lines.length < maxLines) lines.push(line);
    return lines;
  }
  function generate() {
    var data = current();
    var picked = data.normalized.filter(function (q) { return sel[q.__k]; }).slice(0, MAX_SELECT);
    if (picked.length === 0) { alert('请先勾选至少 1 道错题'); return; }
    var W = 720, padX = 48, per = 118;
    var H = 176 + picked.length * per + 132;
    var scale = 2, cv = els.canvas;
    cv.width = W * scale; cv.height = H * scale;
    var ctx = cv.getContext('2d'); ctx.setTransform(scale, 0, 0, scale, 0, 0);
    // 背景
    var g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0a1420'); g.addColorStop(0.55, '#12233b'); g.addColorStop(1, '#0a1420');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var rg = ctx.createRadialGradient(W * 0.8, 90, 0, W * 0.8, 90, 360); rg.addColorStop(0, 'rgba(201,155,60,0.26)'); rg.addColorStop(1, 'rgba(201,155,60,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(201,155,60,0.5)'; ctx.lineWidth = 2; rr(ctx, 22, 22, W - 44, H - 44, 20); ctx.stroke();
    // 头
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c9a24b'; ctx.font = '700 30px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('法考智练 · 错题分享', padX, 78);
    ctx.fillStyle = 'rgba(243,230,196,0.72)'; ctx.font = '400 16px "PingFang SC",sans-serif';
    ctx.fillText(dateStr() + ' · 精选 ' + picked.length + ' 道错题', padX, 108);
    ctx.strokeStyle = 'rgba(201,155,60,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(padX, 130); ctx.lineTo(W - padX, 130); ctx.stroke();
    // 逐题
    var y = 176;
    picked.forEach(function (q, idx) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)'; rr(ctx, padX, y - 26, W - padX * 2, per - 14, 14); ctx.fill();
      ctx.strokeStyle = 'rgba(201,155,60,0.28)'; ctx.lineWidth = 1; rr(ctx, padX, y - 26, W - padX * 2, per - 14, 14); ctx.stroke();
      // 科目 chip
      ctx.fillStyle = '#e9c766'; ctx.font = '800 15px "PingFang SC",sans-serif';
      ctx.fillText('[' + q.subject + ']', padX + 16, y);
      ctx.fillStyle = 'rgba(243,230,196,0.5)'; ctx.font = '400 13px "PingFang SC",sans-serif';
      ctx.fillText('#' + q.id, padX + 16 + ctx.measureText('[' + q.subject + ']').width + 120, y);
      // 题干（最多2行，截断）
      ctx.fillStyle = '#f3e6c4'; ctx.font = '400 17px "PingFang SC","Microsoft YaHei",sans-serif';
      var lines = wrapLines(ctx, q.title || '（无题干）', W - padX * 2 - 32, 2);
      for (var li = 0; li < lines.length; li++) ctx.fillText(lines[li], padX + 16, y + 28 + li * 24);
      // 答案对照
      var ay = y + 28 + lines.length * 24 + 8;
      ctx.font = '700 15px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillStyle = '#fb7185'; ctx.fillText('我的：' + (q.myAnswer || '—'), padX + 16, ay);
      ctx.fillStyle = '#34d399'; ctx.fillText('正确：' + (q.answer || '—'), padX + 16 + 200, ay);
      y += per;
    });
    // 页脚
    var fy = H - 70;
    ctx.strokeStyle = 'rgba(201,155,60,0.4)'; ctx.beginPath(); ctx.moveTo(padX, fy - 26); ctx.lineTo(W - padX, fy - 26); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(243,230,196,0.92)'; ctx.font = '400 18px "PingFang SC",sans-serif';
    ctx.fillText('每一道错题，都是考场上少挖的一个坑。', W / 2, fy + 4);
    ctx.fillStyle = '#c9a24b'; ctx.font = '700 18px "PingFang SC",sans-serif';
    ctx.fillText('法考智练 FAKAO · 刷题 · 背诵 · 错题 · 离线守护', W / 2, fy + 40);
    els.cardWrap.classList.remove('hidden');
    try { els.cardWrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
  }
  function dateStr() { var d = new Date(); var p = function (v) { return ('0' + v).slice(-2); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function download() {
    try {
      var url = els.canvas.toDataURL('image/png');
      var a = document.createElement('a'); a.href = url; a.download = '法考错题海报_' + dateStr() + '.png';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    } catch (e) {}
  }

  function openModal() {
    buildModal();
    if (!usingSample) sel = {};
    try { var selEl = document.getElementById('wrongFilterSubject'); filterSubject = (selEl && selEl.value && selEl.value !== 'ALL') ? selEl.value : 'ALL'; } catch (e) { filterSubject = 'ALL'; }
    els.modal.classList.remove('hidden'); els.cardWrap.classList.add('hidden'); renderList();
  }
  function closeModal() { if (els.modal) els.modal.classList.add('hidden'); }

  function bindEntry() { var b = document.getElementById('wrongPosterEntryBtn'); if (b && !b.__fkwpBound) { b.__fkwpBound = true; b.addEventListener('click', openModal); } }
  function init() { injectStyles(); buildModal(); injectButton(); bindEntry(); document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && els.modal && !els.modal.classList.contains('hidden')) closeModal(); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
