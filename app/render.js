import { visibleStars, visibleFlowStars, decadalOrderForYear, LUNAR_MONTHS, LUNAR_DAYS } from './engine.js';
import { GRID } from './layout.js';
import { search, linksOf, consultationsOf, findPerson, relationSuggestions, allTags, filterByTag } from './model.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const MUT = ['祿', '權', '科', '忌']; // 對應 overlay.mutagen 的索引 0..3
const CERTAINTY = { exact: '確定', approx: '大約', unknown: '不確定' };
const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const thisYear = () => new Date().getFullYear();
// 三方四正：對宮、兩個三合（palace index 相差 6、4、8）；順序讓命宮顯示成「財帛、官祿、遷移」
const relatedOf = (i) => [(i + 8) % 12, (i + 4) % 12, (i + 6) % 12];

// 疊盤資料；某年排不出來（例如早於出生）就當沒疊，不讓整頁畫不出來
function overlaysOf(board, state) {
  const o = { d: null, y: null, m: null, dd: null, showAll: !!state.showAllFlow };
  const c = board.chart;
  if (!c) return o;
  try {
    if (board.decadalOrder) o.d = state.engine.decadalOverlay(c, board.decadalOrder);
  } catch { /* 略過 */ }
  try {
    if (board.year) o.y = state.engine.yearlyOverlay(c, board.year);
  } catch { /* 略過 */ }
  try {
    if (board.year && board.month) o.m = state.engine.monthlyOverlay(c, board.year, board.month);
  } catch { /* 略過 */ }
  try {
    if (board.year && board.month && board.day) o.dd = state.engine.dailyOverlay(c, board.year, board.month, board.day);
  } catch { /* 略過 */ }
  return o;
}

// 星柱：星名直排兩字，下面接亮度、再往下疊四化（本命→大限→流年→流月→流日）
function starHtml(s, o) {
  const bright = s.brightness ? `<span class="bright">${esc(s.brightness)}</span>` : '';
  const badge = s.mutagen ? `<span class="hua natal">${esc(s.mutagen)}</span>` : '';
  const di = o.d ? o.d.mutagen.indexOf(s.name) : -1;
  const yi = o.y ? o.y.mutagen.indexOf(s.name) : -1;
  const dBadge = di >= 0 ? `<span class="hua dec">${MUT[di]}</span>` : '';
  const yBadge = yi >= 0 ? `<span class="hua year">${MUT[yi]}</span>` : '';
  const mi = o.m ? o.m.mutagen.indexOf(s.name) : -1;
  const ddi = o.dd ? o.dd.mutagen.indexOf(s.name) : -1;
  const mBadge = mi >= 0 ? `<span class="hua month">${MUT[mi]}</span>` : '';
  const ddBadge = ddi >= 0 ? `<span class="hua day">${MUT[ddi]}</span>` : '';
  const kind = s.type === 'major' ? 'major' : s.type === 'adjective' ? 'adj' : 'minor';
  return `<span class="star ${kind}"><span class="sname">${esc(s.name)}</span>${bright}${badge}${dBadge}${yBadge}${mBadge}${ddBadge}</span>`;
}

const flowCols = (names, cls) => names.map((n) => `<span class="fs ${cls}">${esc(n)}</span>`).join('');

function palaceHtml(p, o, bi, selected) {
  const pos = GRID[p.branch];
  const i = p.index;
  const list = visibleStars(p);
  const stars = list.map((s) => starHtml(s, o)).join('');
  const body = p.isBody ? '<span class="body-tag">|身</span>' : '';
  const df = o.d ? visibleFlowStars(o.d.stars[i], 'decadal', { showAll: o.showAll }) : [];
  const yf = o.y ? visibleFlowStars(o.y.stars[i], 'yearly', { showAll: o.showAll }) : [];
  const mf = o.m ? visibleFlowStars(o.m.stars[i], 'monthly', { showAll: o.showAll }) : [];
  const ddf = o.dd ? visibleFlowStars(o.dd.stars[i], 'daily', { showAll: o.showAll }) : [];
  // 流曜：日 → 月 → 年 → 大（新的層在前，文墨「年馬 年鉞 大昌」）
  const flows = ddf.length || mf.length || yf.length || df.length
    ? `<div class="flows">${flowCols(ddf, 'f-dd')}${flowCols(mf, 'f-m')}${flowCols(yf, 'f-y')}${flowCols(df, 'f-d')}</div>` : '';
  const dn = o.d?.shortNames[i];
  const yn = o.y?.shortNames[i];
  const mn = o.m?.shortNames[i];
  const ddn = o.dd?.shortNames[i];
  const tags = `${ddn === '日命' ? '<span class="ptag f-dd">流日命宮</span>' : ''}${mn === '月命' ? '<span class="ptag f-m">流月命宮</span>' : ''}${yn === '流命' ? '<span class="ptag f-y">流年命宮</span>' : ''}${dn === '大命' ? '<span class="ptag f-d">大限命宮</span>' : ''}`;
  const shortList = [[ddn, 'f-dd'], [mn, 'f-m'], [yn, 'f-y'], [dn, 'f-d']].filter(([n]) => n);
  const shorts = shortList.length ? `<div class="ovn">${shortList.map(([n, k]) => `<span class="${k}">${esc(n)}</span>`).join('')}</div>` : '';
  const cls = [
    'palace',
    p.name === '命宮' ? 'is-life' : '',
    selected === i ? 'sel' : selected != null && relatedOf(selected).includes(i) ? 'rel' : '',
  ].filter(Boolean).join(' ');
  return `<div class="${cls}" style="grid-row:${pos.row};grid-column:${pos.col}" data-action="palace" data-board="${bi}" data-index="${i}">
  <div class="stars${list.length >= 7 ? ' dense' : ''}" style="--n:${Math.max(list.length, 1)}">${stars}</div>
  <div class="foot">
    <div class="fl"></div>
    <div class="fm">${flows}${tags ? `<div class="ptags">${tags}</div>` : ''}${shorts}</div>
    <div class="fr">
      <div class="pnc"><span class="range">${esc(p.range[0])}–${esc(p.range[1])}</span><span class="pname"><span class="pn">${esc(p.name)}</span>${body}</span></div>
      <div class="gz">${esc(p.stem)}${esc(p.branch)}</div>
    </div>
  </div>
</div>`;
}

const YANG_STEMS = '甲丙戊庚壬';

// pairs = [[label, value], ...]，同一行用全形空白隔開
const lineOf = (...pairs) =>
  `<p class="ln">${pairs.map(([l, v]) => `<span class="lb">${esc(l)}：</span>${esc(v)}`).join('　')}</p>`;

// 中宮：照文墨的資訊順序
function centerHtml(c, input, selected, hideBirth) {
  const name = (input.name || '').trim() || '未命名';
  const yy = YANG_STEMS.includes(c.pillars[0][0]) ? '陽' : '陰';
  const sex = `${yy}${input.gender === 'M' ? '男' : '女'}`;
  const tri =
    selected != null
      ? `<p class="tri">${esc(c.palaces[selected].name)} ‧ 三方四正：${relatedOf(selected).map((j) => esc(c.palaces[j].name)).join('、')}</p>`
      : '';
  return `<div class="center">
  <h1 class="who">${esc(name)}</h1>
  <p class="meta">${esc(sex)} · ${esc(c.fiveElementsClass)}</p>
  ${hideBirth ? '' : lineOf(['國曆', `${c.solarDate} ${input.time}`])}
  ${hideBirth ? '' : lineOf(['農曆', `${c.lunar} ${c.timeName}`])}
  ${lineOf(['命主', c.soul], ['身主', c.body])}
  ${lineOf(['命宮', c.soulPalace], ['身宮', c.bodyPalace])}
  ${tri}
</div>`;
}

// ---------- 盤 + 控制列（chart / compare 共用） ----------

// 三方四正連線：選中→對宮、選中→兩個三合、兩個三合之間（viewBox 0 0 4 4）。
// 端點 = 宮格中心 clamp 到中宮範圍 [1,3]，線只畫在中宮裡（文墨、老師都這樣）
function linesHtml(c, sel) {
  const clamp = (v) => Math.min(3, Math.max(1, v));
  const ctr = (i) => {
    const g = GRID[c.palaces[i].branch];
    return [clamp(g.col - 0.5), clamp(g.row - 0.5)];
  };
  const [opp, tri1, tri2] = [(sel + 6) % 12, (sel + 4) % 12, (sel + 8) % 12];
  const line = (a, b) => {
    const [x1, y1] = ctr(a);
    const [x2, y2] = ctr(b);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  };
  return `<svg class="lines" viewBox="0 0 4 4" preserveAspectRatio="none" aria-hidden="true">${line(sel, opp)}${line(sel, tri1)}${line(sel, tri2)}${line(tri1, tri2)}</svg>`;
}

function boardHtml(board, state, bi) {
  const c = board.chart;
  if (!c) return '';
  const o = overlaysOf(board, state);
  return `<div class="board" data-board="${bi}">
${c.palaces.map((p) => palaceHtml(p, o, bi, board.selectedPalace)).join('\n')}
${centerHtml(c, board.draft, board.selectedPalace, state.hideBirth)}
${board.selectedPalace != null ? linesHtml(c, board.selectedPalace) : ''}
</div>`;
}

function summaryText(o, board) {
  const parts = [];
  if (o.d) parts.push(`${NUM[board.decadalOrder - 1] || ''}限 ${o.d.stem}${o.d.branch} ${o.d.range[0]}–${o.d.range[1]}`);
  if (o.y) parts.push(`${o.y.year} ${o.y.stem}${o.y.branch} 虛${o.y.nominalAge}`);
  if (o.m) parts.push(`${o.m.label} ${o.m.stem}${o.m.branch}`);
  if (o.dd) parts.push(`${o.dd.label} ${o.dd.stem}${o.dd.branch}`);
  return parts.length ? parts.join(' · ') : '本命';
}

const ICON = (paths) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const EYE = '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
const ICON_EYE = ICON(EYE);
const ICON_EYE_OFF = ICON(`${EYE}<path d="M3 3l18 18"/>`);
const ICON_SHARE = ICON('<path d="M12 15V3"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/>');

// 盤正上方工具列（寬 = 盤寬）：左 視圖狀態，右 隱藏生辰 toggle + 分享圖片
function boardBarHtml(board, state, bi) {
  if (!board.chart) return '';
  const hb = !!state.hideBirth;
  return `<div class="board-bar">
  <span class="bb-view">${esc(summaryText(overlaysOf(board, state), board))}</span>
  <span class="bb-acts">
    <button type="button" class="bb-btn${hb ? ' on' : ''}" data-action="hide-birth" aria-pressed="${hb}">${hb ? ICON_EYE_OFF : ICON_EYE}<span class="long">${hb ? '生辰已隱藏' : '隱藏生辰'}</span><span class="short">${hb ? '已隱藏' : '隱藏'}</span></button>
    <button type="button" class="bb-btn primary" data-action="share" data-board="${bi}"${state.sharing ? ' disabled' : ''}>${ICON_SHARE}<span class="long">分享圖片</span><span class="short">分享</span></button>
  </span>
</div>`;
}

function controlsHtml(board, state, bi) {
  const c = board.chart;
  if (!c) return '';
  const nowOrder = decadalOrderForYear(c, thisYear());
  const dRow = c.decadals
    .map(
      (d) => `<button type="button" class="cbtn dbtn${board.decadalOrder === d.order ? ' on' : ''}${nowOrder === d.order ? ' now' : ''}" data-action="decadal" data-board="${bi}" data-order="${d.order}" aria-pressed="${board.decadalOrder === d.order}">
<span class="lim">${NUM[d.order - 1]}限</span><span class="dgz">${esc(d.stem)}${esc(d.branch)}</span><span class="rng">${d.range[0]}–${d.range[1]}</span></button>`,
    )
    .join('');
  const ord = board.decadalOrder ?? nowOrder ?? 1;
  const dec = c.decadals.find((d) => d.order === ord);
  const yRow = Array.from({ length: 10 }, (_, k) => {
    // 跟老師一樣把 range 當實歲排年份（四限 33–42 → 2018–2027）；
    // 嚴格講 iztro 的 range 是虛歲、會晚一年，Yi 2026-11-24 指示結果跟老師。
    const yr = c.birthYear + dec.range[0] + k;
    let gz = '';
    let age = '';
    try {
      const y = state.engine.yearlyOverlay(c, yr);
      gz = y.stem + y.branch;
      age = `虛${y.nominalAge}`;
    } catch { /* 略過 */ }
    return `<button type="button" class="cbtn${board.year === yr ? ' on' : ''}${yr === thisYear() ? ' now' : ''}" data-action="year" data-board="${bi}" data-year="${yr}" aria-pressed="${board.year === yr}">
<span>${yr} ${esc(gz)}</span><span>${esc(age)}</span></button>`;
  }).join('');
  const eng = state.engine;
  const now = today();
  const rows = [];
  if (board.year) {
    const ty = board.year === thisYear();
    const mRow = [];
    let days = 30;
    for (let m = 1; m <= 12; m++) {
      let mo;
      try { mo = eng.monthlyOverlay(c, board.year, m); } catch { continue; }
      const isNow = ty && eng.lunarToSolar(board.year, m, 1) <= now && now <= eng.lunarToSolar(board.year, m, mo.days);
      if (board.month === m) days = mo.days;
      mRow.push(`<button type="button" class="cbtn${board.month === m ? ' on' : ''}${isNow ? ' now' : ''}" data-action="month" data-board="${bi}" data-month="${m}" aria-pressed="${board.month === m}">
<span>${mo.label}</span><span>${esc(mo.stem + mo.branch)}</span></button>`);
    }
    rows.push(`<div class="crow m12"><span class="rlab">流月</span>${mRow.join('')}</div>`);
    if (board.month) {
      const dRow2 = [];
      for (let d = 1; d <= days; d++) {
        let dd;
        try { dd = eng.dailyOverlay(c, board.year, board.month, d); } catch { continue; }
        const isNow = ty && dd.solarDate === now;
        dRow2.push(`<button type="button" class="cbtn${board.day === d ? ' on' : ''}${isNow ? ' now' : ''}" data-action="day" data-board="${bi}" data-day="${d}" aria-pressed="${board.day === d}">
<span>${LUNAR_DAYS[d - 1]}</span><span>${esc(dd.stem + dd.branch)}</span></button>`);
      }
      rows.push(`<div class="crow dd30"><span class="rlab">流日</span>${dRow2.join('')}</div>`);
    }
  }
  return `<div class="ctrl">
  <div class="crow d12"><span class="rlab">大限</span>${dRow}</div>
  <div class="crow y10"><span class="rlab">流年</span>${yRow}</div>
  ${rows.join('\n  ')}
  <div class="cfoot"><label class="chk"><input type="checkbox" data-action="showflow"${state.showAllFlow ? ' checked' : ''}> 顯示全部流曜</label></div>
</div>`;
}

const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('zh-TW', { hour12: false }) : '');
const today = () => new Date().toLocaleDateString('sv-SE');

function birthLine(b) {
  const cal = b.calendar === 'lunar' ? '農曆' : '國曆';
  return `${cal} ${b.date} ${b.time}${b.calendar === 'lunar' && b.leap ? ' 閏' : ''}`;
}

// ---------- library ----------

// 命盤縮影：命宮主星（最多兩顆）；空宮借對宮主星；排不出盤顯示「—」
function miniHtml(c) {
  const soul = c?.palaces?.findIndex((x) => x.branch === c.soulPalace);
  if (!c || soul == null || soul < 0) return '<span class="lr-mini"><b class="lm-star">—</b></span>';
  const majors = (i) => c.palaces[i].stars.filter((s) => s.type === 'major').slice(0, 2).map((s) => s.name);
  const own = majors(soul);
  let head = `<b class="lm-star">${esc(own.join(' '))}</b>`;
  if (!own.length) {
    const opp = c.palaces[(soul + 6) % 12] ? majors((soul + 6) % 12) : [];
    head = `<b class="lm-empty">空宮</b>${opp.length ? `<span class="lm-borrow"> · 借${esc(opp.join(' '))}</span>` : ''}`;
  }
  return `<span class="lr-mini"><span class="lm-top">${head}</span><span class="lm-el">${esc(c.fiveElementsClass || '')}</span></span>`;
}

function rowHtml(doc, p, chartOf) {
  const cs = consultationsOf(doc, p.id);
  const nl = linksOf(doc, p.id).length;
  const cert = p.timeCertainty && p.timeCertainty !== 'exact' ? `（時辰${CERTAINTY[p.timeCertainty]}）` : '';
  const c = cs[0];
  let last = '<span class="lr-none">還沒有問事紀錄</span>';
  if (c) {
    const text = (c.question || '').trim() || (c.analysis || '').trim().slice(0, 40);
    const other = c.ownerId !== p.id ? `（記在 ${esc(c.ownerName || '未命名')} 的盤）` : '';
    last = `上次 ${esc(c.date)}${text ? ` · ${esc(text)}` : ''}${other}`;
  }
  const meta = [cs.length ? `問事 ${cs.length} 筆` : '', nl ? `關聯 ${nl} 人` : '', p.updatedAt ? `更新 ${p.updatedAt.slice(0, 10)}` : '']
    .filter(Boolean).join(' · ');
  return `<button type="button" class="lib-row" data-action="open" data-id="${esc(p.id)}">
  ${miniHtml(chartOf(p))}
  <span class="lr-body">
  <span class="lr-top"><b class="lr-name">${esc(p.name || '未命名')}</b><span class="lr-sex">${p.gender === 'M' ? '男' : '女'}</span><span class="lr-birth">${esc(birthLine(p.birth))}${esc(cert)}</span></span>
  ${p.tags.length ? `<span class="lr-tags">${p.tags.map((t) => `<i>${esc(t)}</i>`).join('')}</span>` : ''}
  <span class="lr-last">${last}</span>
  <span class="lr-meta">${esc(meta)}</span>
  </span>
</button>`;
}

const SORTS = [['recent', '最近動靜'], ['name', '姓名'], ['birth', '生日']];

// 標籤篩選列 + 排序；只列有人用的 tag
function filterBarHtml(state) {
  const people = state.doc.people;
  const used = allTags(state.doc).map((t) => [t, people.filter((p) => p.tags.includes(t)).length]).filter(([, n]) => n);
  const chip = (tag, label, n) => {
    const on = (state.filterTag || null) === tag;
    return `<button type="button" class="fchip${on ? ' on' : ''}" data-action="filter-tag"${tag ? ` data-tag="${esc(tag)}"` : ''} aria-pressed="${on}">${esc(label)}<small>${n}</small></button>`;
  };
  return `<div class="filterbar">${chip(null, '全部', people.length)}${used.map(([t, n]) => chip(t, t, n)).join('')}
<select class="sortsel" data-role="sort" aria-label="排序">${SORTS.map(([v, l]) => `<option value="${v}"${(state.sort || 'recent') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>`;
}

// 搜尋／篩選／排序時只重畫這一塊（不重畫整頁，搜尋框才不會掉焦點）
export function listHtml(state, chartOf = state.chartOf || (() => null)) {
  if (!state.doc.people.length) return '<p class="hint">還沒有命盤，按右上角新增</p>';
  const list = filterByTag(search(state.doc, state.q, state.sort || 'recent'), state.filterTag);
  const body = list.length
    ? `<div class="cards">${list.map((p) => rowHtml(state.doc, p, chartOf)).join('\n')}</div>`
    : '<p class="hint">找不到符合的命盤</p>';
  return filterBarHtml(state) + body;
}

function libraryHtml(state) {
  return `<main class="lib">
<header class="topbar"><h1 class="title">紫微排盤</h1>
<button type="button" class="btn ghost" data-action="export-own">匯出</button>
<button type="button" class="btn ghost" data-action="export-teacher" title="老師網站的格式">匯出（老師格式）</button>
<button type="button" class="btn ghost" data-action="import">匯入</button>
<input type="file" accept=".json,application/json" data-role="import" hidden>
<button type="button" class="btn ghost" data-action="lock">鎖定</button>
<button type="button" class="btn" data-action="new">＋ 新增</button></header>
<input class="search" data-role="search" type="search" placeholder="搜尋姓名、標籤、問題與分析" value="${esc(state.q)}" autocomplete="off">
${msgHtml(state)}
<div id="list" class="list">${listHtml(state)}</div>
</main>`;
}

function msgHtml(state) {
  return `${state.notice ? `<p class="notice">${esc(state.notice)}</p>` : ''}${state.error ? `<p class="error">${esc(state.error)}</p>` : ''}`;
}

// ---------- chart view ----------

// 新增模式：排盤＋儲存；已儲存：欄位一改就重算，只剩儲存（有變更才實心）＋收合
function formBtns(saved, state) {
  if (!saved) return '<button type="submit" name="op" value="chart" class="btn ghost">排盤</button><button type="submit" name="op" value="save" class="btn">儲存</button>';
  return `${state.dirty
    ? '<button type="submit" name="op" value="save" class="btn">儲存</button>'
    : '<button type="submit" name="op" value="save" class="btn ghost" disabled>已儲存</button>'}<button type="button" class="btn ghost" data-action="form-close">收合</button>`;
}

// 已儲存命盤的收合摘要；隱藏生辰時畫面上不能有生辰，也不給編輯鈕
function summaryHtml(d, hideBirth) {
  const tags = (d.tagsText || '').split(/[,，、]/).map((t) => t.trim()).filter(Boolean);
  const when = hideBirth ? '生辰已隱藏' : `${d.calendar === 'lunar' ? '農曆 ' : ''}${d.date.replaceAll('-', '/')} ${d.time}${d.leap ? ' 閏' : ''}`;
  const text = [when, d.gender === 'M' ? '男' : '女', tags.join('、')].filter(Boolean).join(' · ');
  return `<div class="form-summary"><span>${esc(text)}</span>${hideBirth ? '' : '<button type="button" class="btn ghost sm" data-action="form-open">編輯</button>'}</div>`;
}

function formHtml(d, saved, doc, state) {
  const lunar = d.calendar === 'lunar';
  const chk = (b) => (b ? ' checked' : '');
  const sel = (v) => (d.timeCertainty === v ? ' selected' : '');
  const mine = (d.tagsText || '').split(/[,，、]/).map((t) => t.trim()).filter(Boolean);
  const tags = [...allTags(doc), ...mine.filter((t) => !allTags(doc).includes(t))]; // 草稿裡還沒存的自訂 tag 也留成 chip
  const chips = tags
    .map((t) => `<label class="chip-opt"><input type="checkbox" name="tags" value="${esc(t)}"${chk(mine.includes(t))}>${esc(t)}</label>`)
    .join('');
  return `<form class="inputs" data-form="person" autocomplete="off">
  <div class="frow">
    <label class="f-name">姓名 <input name="name" type="text" value="${esc(d.name)}" placeholder="必填"></label>
    <span class="grp f-cal">
      <label><input type="radio" name="calendar" value="solar"${chk(!lunar)}> 國曆</label>
      <label><input type="radio" name="calendar" value="lunar"${chk(lunar)}> 農曆</label>
    </span>
    <label class="f-date">日期 <input name="date" type="date" value="${esc(d.date)}" required></label>
    <label class="f-time">時間 <input name="time" type="time" value="${esc(d.time)}" required></label>
    <span class="grp f-quick">
      <label>快速輸入 <input name="quick" data-role="quick" type="text" inputmode="numeric" class="quick" placeholder="例如：199405111430"></label>
      <button type="button" class="btn ghost sm" data-action="quick">套用</button>
    </span>
    <span class="grp f-gender">
      <label><input type="radio" name="gender" value="M"${chk(d.gender === 'M')}> 男</label>
      <label><input type="radio" name="gender" value="F"${chk(d.gender === 'F')}> 女</label>
    </span>
    ${lunar ? `<label class="f-leap"><input type="checkbox" name="leap"${chk(d.leap)}> 閏月</label>` : ''}
    <label class="f-cert">時辰
      <select name="timeCertainty">
        <option value="exact"${sel('exact')}>${CERTAINTY.exact}</option>
        <option value="approx"${sel('approx')}>${CERTAINTY.approx}</option>
        <option value="unknown"${sel('unknown')}>${CERTAINTY.unknown}</option>
      </select>
    </label>
  </div>
  <div class="frow">
    <span class="grp">標籤 ${chips}</span>
    <input name="tagsExtra" type="text" placeholder="其他，逗號分隔">
    <span class="grp" data-role="btns">${formBtns(saved, state)}</span>
  </div>
</form>`;
}

function infoTab(p) {
  if (!p) return '<p class="hint">尚未儲存。</p>';
  return `<dl class="kv">
  <dt>標籤</dt><dd>${p.tags.length ? p.tags.map((t) => `<span class="chip tag">${esc(t)}</span>`).join(' ') : '—'}</dd>
  <dt>時辰確定度</dt><dd>${esc(CERTAINTY[p.timeCertainty] || '')}</dd>
  <dt>建立</dt><dd>${esc(fmtTime(p.createdAt))}</dd>
  <dt>更新</dt><dd>${esc(fmtTime(p.updatedAt))}</dd>
</dl>
<div class="danger-zone"><button type="button" class="linkbtn" data-action="delete">刪除這張命盤</button></div>`;
}

function consultForm(state, v, formName, cid) {
  const others = state.doc.people.filter((p) => p.id !== state.selectedId);
  const withs = new Set(v.with || []);
  const checks = others.length
    ? others
        .map(
          (p) =>
            `<label class="chk"><input type="checkbox" name="with" value="${esc(p.id)}"${withs.has(p.id) ? ' checked' : ''}> ${esc(p.name || '未命名')}</label>`,
        )
        .join('')
    : '<span class="hint">還沒有其他人</span>';
  return `<form class="cform" data-form="${formName}" data-draft="${formName === 'consult-new' ? 'consult' : ''}" autocomplete="off">
  ${cid ? `<input type="hidden" name="cid" value="${esc(cid)}">` : ''}
  <label>日期 <input name="date" type="date" value="${esc(v.date || today())}" required></label>
  <label class="block">問題 <textarea name="question" rows="2">${esc(v.question)}</textarea></label>
  <label class="block">分析 <textarea name="analysis" rows="5">${esc(v.analysis)}</textarea></label>
  <fieldset><legend>一起看的人</legend>${checks}</fieldset>
  <div class="acts"><button type="submit" class="btn">${cid ? '儲存修改' : '＋ 新增分析'}</button>${cid ? '<button type="button" class="btn ghost" data-action="cons-cancel">取消</button>' : ''}</div>
</form>`;
}

// 紀錄上的盤面摘要，例如「四限 庚辰 · 2026 · 官祿」；沒有任何盤面資訊就回空字串
function viewSummary(v, chart) {
  const parts = [];
  if (v?.decadalOrder) {
    const d = chart?.decadals.find((x) => x.order === v.decadalOrder);
    parts.push(`${NUM[v.decadalOrder - 1]}限${d ? ` ${d.stem}${d.branch}` : ''}`);
  }
  if (v?.year) parts.push(String(v.year));
  if (v?.year && v?.month) parts.push(LUNAR_MONTHS[v.month - 1]);
  if (v?.year && v?.month && v?.day) parts.push(LUNAR_DAYS[v.day - 1]);
  if (v?.palace != null && chart?.palaces[v.palace]) parts.push(chart.palaces[v.palace].name);
  return parts.join(' · ');
}

function consultTab(state) {
  const id = state.selectedId;
  if (!id) return '<p class="hint">請先儲存這個人，才能記問題與分析。</p>';
  const chart = state.boards[0]?.chart;
  const items = consultationsOf(state.doc, id)
    .map((c) => {
      const own = c.ownerId === id;
      if (own && state.editingConsult === c.id) {
        return `<article class="cons">${consultForm(state, c, 'consult-edit', c.id)}</article>`;
      }
      const withs = c.with.filter((w) => w !== id);
      const owner = own ? '' : `<span class="owner">（記在 ${esc(c.ownerName || '未命名')} 的盤）</span>`;
      const sum = own ? viewSummary(c.view, chart) : '';
      const withHtml = withs
        .map((w) => {
          const o = findPerson(state.doc, w);
          return `<span class="withp">${esc(o?.name || '?')}${o ? ` <button type="button" class="btn ghost sm" data-action="compare" data-id="${esc(w)}">並列</button>` : ''}</span>`;
        })
        .join('、');
      return `<article class="cons">
  <div class="c-head"><time>${esc(c.date)}</time> <b>${esc(c.question || '（未填問題）')}</b> ${owner}</div>
  ${sum ? `<div class="vsum"><small>${esc(sum)}</small> <button type="button" class="btn ghost sm" data-action="cons-view" data-cid="${esc(c.id)}">回到盤面</button></div>` : ''}
  ${c.analysis ? `<p class="analysis">${esc(c.analysis)}</p>` : ''}
  ${withs.length ? `<small class="with">合盤：${withHtml}</small>` : ''}
  ${own ? `<div class="acts"><button type="button" class="btn ghost sm" data-action="cons-edit" data-cid="${esc(c.id)}">編輯</button><button type="button" class="btn ghost sm" data-action="cons-del" data-cid="${esc(c.id)}">刪除</button></div>` : ''}
</article>`;
    })
    .join('');
  return `${items || '<p class="hint">還沒有紀錄。</p>'}${consultForm(state, state.forms.consult || {}, 'consult-new')}`;
}

function linksTab(state) {
  const id = state.selectedId;
  if (!id) return '<p class="hint">請先儲存這個人，才能關聯其他命盤。</p>';
  const links = linksOf(state.doc, id);
  const chips = links
    .map((l) => {
      const label = `${l.direction === 'in' ? '← ' : ''}`;
      const rel = l.relation ? ` · ${esc(l.relation)}` : '';
      return `<li class="chip link"><span>${label}<button type="button" class="linkname" data-action="open" data-id="${esc(l.id)}">${esc(l.name || '未命名')}</button>${rel}</span><button type="button" class="btn ghost sm" data-action="compare" data-id="${esc(l.id)}">並列</button>${
        l.direction === 'out' ? `<button type="button" class="x" data-action="link-del" data-id="${esc(l.id)}" aria-label="移除關聯">×</button>` : ''
      }${l.note ? `<small class="note">${esc(l.note)}</small>` : ''}</li>`;
    })
    .join('');
  const linked = new Set(findPerson(state.doc, id).links.map((l) => l.id));
  const options = state.doc.people.filter((p) => p.id !== id && !linked.has(p.id));
  const v = state.forms.link || {};
  const dl = relationSuggestions(state.doc).map((r) => `<option value="${esc(r)}">`).join('');
  const form = options.length
    ? `<form class="cform" data-form="link-new" data-draft="link" autocomplete="off">
  <label>選人 <select name="to">${options
    .map((p) => `<option value="${esc(p.id)}"${v.to === p.id ? ' selected' : ''}>${esc(p.name || '未命名')}</option>`)
    .join('')}</select></label>
  <label>關係 <input name="relation" type="text" list="relations" value="${esc(v.relation)}" placeholder="例：配偶、父親、主管"></label>
  <datalist id="relations">${dl}</datalist>
  <label>備註 <input name="note" type="text" value="${esc(v.note)}" placeholder="可空"></label>
  <div class="acts"><button type="submit" class="btn">＋ 新增關聯</button></div>
</form>`
    : '<p class="hint">沒有其他可關聯的人。</p>';
  return `${links.length ? `<ul class="chips">${chips}</ul>` : '<p class="hint">還沒有關聯。</p>'}${form}`;
}

function panelHtml(state) {
  const p = state.selectedId ? findPerson(state.doc, state.selectedId) : null;
  const tabs = [['info', '命盤資訊'], ['consult', '問題與分析'], ['links', '關聯命盤']];
  const body = state.panelTab === 'consult' ? consultTab(state) : state.panelTab === 'links' ? linksTab(state) : infoTab(p);
  return `<aside class="panel">
  <div class="tabs" role="tablist">${tabs
    .map(([k, t]) => `<button type="button" role="tab" class="tab${state.panelTab === k ? ' on' : ''}" aria-selected="${state.panelTab === k}" data-action="tab" data-tab="${k}">${t}</button>`)
    .join('')}</div>
  <div class="tabbody">${body}</div>
</aside>`;
}

function chartViewHtml(state) {
  const board = state.boards[0];
  const saved = state.selectedId ? findPerson(state.doc, state.selectedId) : null;
  return `<main class="chart-view">
<header class="topbar"><button type="button" class="btn ghost" data-action="library">‹ 列表</button><h1 class="title">${esc(saved ? saved.name : '新增命盤')}</h1></header>
${!saved || state.formOpen ? formHtml(board.draft, !!saved, state.doc, state) : summaryHtml(board.draft, state.hideBirth)}
${msgHtml(state)}
<div class="chart-layout">
<div class="board-col">${boardBarHtml(board, state, 0)}${boardHtml(board, state, 0)}</div>
${controlsHtml(board, state, 0)}
${panelHtml(state)}
</div>
</main>`;
}

// ---------- compare view ----------

function compareViewHtml(state) {
  const [a, b] = state.boards;
  const { side, syncYear } = state.compare;
  const nm = (bd) => (bd.draft.name || '').trim() || '未命名';
  const col = (bd, i) =>
    `<section class="cmp-col${i === side ? '' : ' off'}">${boardBarHtml(bd, state, i)}${boardHtml(bd, state, i)}${controlsHtml(bd, state, i)}</section>`;
  const seg = [a, b]
    .map((bd, i) => `<button type="button" class="${i === side ? 'on' : ''}" data-action="side" data-side="${i}">${i === 0 ? '甲' : '乙'} ${esc(nm(bd))}</button>`)
    .join('');
  return `<main class="compare-view">
<header class="topbar"><button type="button" class="btn ghost" data-action="compare-back">‹ 返回</button><h1 class="title">${esc(nm(a))} × ${esc(nm(b))}</h1><label class="chk"><input type="checkbox" data-action="sync"${syncYear ? ' checked' : ''}> 同步流年</label></header>
${msgHtml(state)}
<div class="seg" role="group" aria-label="切換命盤">${seg}</div>
<div class="cmp-cols">${col(a, 0)}${col(b, 1)}</div>
</main>`;
}

// ---------- unlock / setup ----------

const gateHtml = (state, formName, lead, fields, submit) => `<main class="gate">
<h1 class="title">紫微排盤</h1>
${lead ? `<p class="hint">${lead}</p>` : ''}
<form class="gate-form" data-form="${formName}" autocomplete="off">
${fields}
<label class="remember"><input type="checkbox" name="remember"> 記住這台裝置</label>
${msgHtml(state)}
<button type="submit" class="btn">${submit}</button>
</form>
</main>`;

const passField = (name, label, auto) =>
  `<label>${label}<input type="password" name="${name}" autocomplete="${auto}" required autofocus></label>`;

export function unlockHtml(state) {
  return gateHtml(state, 'unlock', '', passField('pass', 'passphrase', 'current-password'), '解鎖');
}

export function setupHtml(state) {
  return gateHtml(
    state, 'setup',
    '第一次使用，請設定 passphrase。忘了就沒人能解開，請存進密碼管理器。',
    passField('pass', 'passphrase', 'new-password') + passField('pass2', '再輸入一次', 'new-password').replace(' autofocus', ''),
    '設定並開始',
  );
}

export function render(state, root) {
  root.innerHTML =
    state.view === 'unlock' ? unlockHtml(state)
    : state.view === 'setup' ? setupHtml(state)
    : state.view === 'library' ? libraryHtml(state)
    : state.view === 'compare' ? compareViewHtml(state)
    : chartViewHtml(state);
}
