import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createEngine, timeIndexOf, visibleStars, visibleFlowStars, decadalOrderForYear, pickYear, pickDecadal } from '../app/engine.js';

globalThis.self ??= globalThis;
const iztro = createRequire(import.meta.url)('../vendor/iztro.min.js');
const { chart, decadalOverlay, yearlyOverlay, monthlyOverlay, dailyOverlay } = createEngine(iztro);
const golden = (n) => JSON.parse(readFileSync(new URL(`./golden/${n}.json`, import.meta.url)));
const label = (s) => s.name + (s.brightness || '') + (s.mutagen || '');
const gLabel = (s) => s.name + (s.brightness || '') + (s.mutagens || []).join('');
const mk = (g) => chart({ calendar: 'solar', date: g.date, time: g.time, gender: g.gender, fixLeap: true });

for (const n of ['A', 'B', 'C', 'D']) {
  test(`${n} 本命盤對照 golden`, () => {
    const g = golden(`${n}_natal`);
    const c = mk(g);
    assert.deepEqual(c.lunar, g.lunar);
    assert.deepEqual(c.pillars, g.pillars);
    for (const k of ['fiveElementsClass', 'soul', 'body', 'soulPalace', 'bodyPalace']) {
      assert.deepEqual(c[k], g[k], k);
    }
    for (const gp of g.palaces) {
      const p = c.palaces.find((x) => x.branch === gp.branch);
      assert.ok(p, `branch ${gp.branch}`);
      assert.deepEqual(p.name, gp.name);
      assert.deepEqual(p.stem, gp.stem);
      assert.deepEqual(p.range, gp.range);
      assert.deepEqual(p.isBody, gp.body);
      assert.deepEqual(visibleStars(p).map(label), gp.stars.map(gLabel), `${gp.branch} stars`);
    }
  });
}

test('A 四限 + 2026 流年疊盤', () => {
  const g = golden('A_decadal4_year2026');
  const c = mk(golden('A_natal'));
  const d = decadalOverlay(c, 4);
  const y = yearlyOverlay(c, 2026);
  assert.equal(d.stem, '庚');
  assert.equal(d.branch, '辰');
  assert.deepEqual(d.range, [33, 42]);
  assert.equal(y.stem + y.branch, '丙午');
  assert.equal(y.nominalAge, 42);
  assert.equal(y.realAge, 41);
  const MUT = ['祿', '權', '科', '忌'];
  for (const gp of g.palaces) {
    const p = c.palaces.find((x) => x.branch === gp.branch);
    const i = p.index;
    const ours = [
      d.shortNames[i], y.shortNames[i],
      ...visibleFlowStars(d.stars[i], 'decadal'),
      ...visibleFlowStars(y.stars[i], 'yearly'),
    ].sort();
    assert.deepEqual(ours, [...gp.overlays].sort(), `${gp.branch} overlays`);
    for (const gs of gp.stars) {
      const s = p.stars.find((x) => x.name === gs.name);
      const m = [];
      if (s.mutagen) m.push(s.mutagen);
      for (const ix of [d.mutagen.indexOf(s.name), y.mutagen.indexOf(s.name)]) {
        if (ix >= 0) m.push(MUT[ix]);
      }
      assert.deepEqual(m.sort(), [...(gs.mutagens || [])].sort(), `${gp.branch} ${gs.name} 四化`);
    }
  }
});

test('timeIndexOf', () => {
  for (const [h, i] of [[23, 12], [0, 0], [1, 1], [2, 1], [12, 6], [22, 11]]) assert.equal(timeIndexOf(h), i);
});

test('農曆輸入（閏月）等同國曆 C', () => {
  const c = mk(golden('C_natal'));
  const l = chart({ calendar: 'lunar', date: '1995-08-16', leap: true, time: '08:00', gender: 'F', fixLeap: true });
  assert.equal(l.solarDate, '1995-10-10');
  l.palaces.forEach((p, i) => {
    const q = c.palaces[i];
    assert.equal(p.name, q.name);
    assert.equal(p.stem, q.stem);
    assert.deepEqual(p.range, q.range);
    assert.deepEqual(visibleStars(p), visibleStars(q));
  });
});

test('fixLeap 開關', () => {
  const g = golden('C_natal');
  const c = chart({ calendar: 'solar', date: g.date, time: g.time, gender: g.gender, fixLeap: false });
  assert.equal(c.fiveElementsClass, '金四局');
});

test('showAll 顯示大馬', () => {
  const c = mk(golden('A_natal'));
  const d = decadalOverlay(c, 4);
  assert.ok(visibleFlowStars(d.stars.flat(), 'decadal', { showAll: true }).includes('大馬'));
  assert.ok(!visibleFlowStars(d.stars.flat(), 'decadal').includes('大馬'));
});

test('大限邊界', () => {
  const c = mk(golden('A_natal'));
  const d = decadalOverlay(c, 1);
  assert.equal(d.branch, '未');
  assert.deepEqual(d.range, [3, 12]);
  assert.throws(() => decadalOverlay(c, 13));
});

test('decadalOrderForYear', () => {
  const c = mk(golden('A_natal'));
  assert.equal(decadalOrderForYear(c, 2026), 4);
  assert.equal(decadalOrderForYear(c, 1995), 1);
  assert.equal(decadalOrderForYear(c, 2027), 4); // 老師實歲：四限列 2018–2027
  assert.equal(decadalOrderForYear(c, 2028), 5);
  assert.equal(decadalOrderForYear(c, 1985), null);
});

// 以下鎖定 iztro 行為，待文墨天機截圖驗證（不是老師或文墨驗過的 golden）
const c85 = () => chart({ calendar: 'solar', date: '1985-03-20', time: '14:00', gender: 'M', fixLeap: true });

test('流月：2026 正月庚寅、十二月辛丑、二月 29 天', () => {
  const c = c85();
  const m1 = monthlyOverlay(c, 2026, 1);
  assert.equal(m1.stem + m1.branch, '庚寅');
  assert.equal(m1.label, '正月');
  assert.equal(m1.solarStart, '2026-02-17');
  const m12 = monthlyOverlay(c, 2026, 12);
  assert.equal(m12.stem + m12.branch, '辛丑');
  assert.equal(monthlyOverlay(c, 2026, 2).days, 29);
  assert.throws(() => monthlyOverlay(c, 2026, 13));
});

test('流日：2026 正月初一壬戌、國曆 2026-02-17；二月三十 throw', () => {
  const c = c85();
  const d = dailyOverlay(c, 2026, 1, 1);
  assert.equal(d.stem + d.branch, '壬戌');
  assert.equal(d.solarDate, '2026-02-17');
  assert.equal(d.label, '初一');
  assert.throws(() => dailyOverlay(c, 2026, 2, 30));
});

test('流月流日流曜白名單與 memo', () => {
  const c = c85();
  assert.deepEqual(visibleFlowStars(['月祿', '月曲', '月喜'], 'monthly'), ['月祿', '月喜']);
  assert.deepEqual(visibleFlowStars(['日祿', '日曲'], 'daily'), ['日祿']);
  assert.equal(monthlyOverlay(c, 2026, 3), monthlyOverlay(c, 2026, 3));
  assert.equal(dailyOverlay(c, 2026, 3, 5), dailyOverlay(c, 2026, 3, 5));
});

// 流月流日唯一的外部對照：文墨天機截圖（test/golden/E_wenmo_2044.json 的 _source）
test('流月流日對文墨天機截圖（E，2044 甲子 四月己巳 初六壬子）', () => {
  const g = golden('E_wenmo_2044');
  const c = chart({ ...g.input, leap: false, fixLeap: true });
  const d = decadalOverlay(c, c.decadals.find((x) => x.branch === g.decadalBranch).order);
  const y = yearlyOverlay(c, g.year);
  const m = monthlyOverlay(c, g.year, g.month);
  const dd = dailyOverlay(c, g.year, g.month, g.day);
  assert.equal(y.stem + y.branch, g.yearGz);
  assert.equal(y.nominalAge, g.nominalAge);
  assert.equal(m.stem + m.branch, g.monthGz);
  assert.equal(dd.stem + dd.branch, g.dayGz);
  assert.equal(dd.solarDate, g.daySolar);
  assert.deepEqual(Array.from({ length: 12 }, (_, i) => { const o = monthlyOverlay(c, g.year, i + 1); return o.stem + o.branch; }), g.months);
  assert.deepEqual(m.mutagen, g.monthMutagen);
  assert.deepEqual(dd.mutagen, g.dayMutagen);
  const sorted = (a) => [...a].sort();
  for (const p of c.palaces) {
    const e = g.palaces[p.branch];
    assert.equal(p.name, e.name, p.branch);
    assert.equal(d.shortNames[p.index], e.d, p.branch);
    assert.equal(y.shortNames[p.index], e.y.replace('年', '流'), p.branch); // 文墨叫 年X，我們照老師叫 流X
    assert.equal(m.shortNames[p.index], e.m, p.branch);
    assert.equal(dd.shortNames[p.index], e.dd, p.branch);
    assert.deepEqual(sorted(m.stars[p.index]), sorted(e.mStars), `${p.branch} 月曜`);
    assert.deepEqual(sorted(dd.stars[p.index]), sorted(e.ddStars), `${p.branch} 日曜`);
  }
});

test('大限 ↔ 流年連動（照老師）', () => {
  const c = mk(golden('A_natal'));
  const v = { decadalOrder: null, year: null, month: 3, day: 5 };
  pickYear(v, c, 2026);
  assert.deepEqual(v, { decadalOrder: 4, year: 2026, month: 3, day: null }); // 大限跟著亮；換年保留月、清日
  pickDecadal(v, c, 5);
  assert.deepEqual(v, { decadalOrder: 5, year: 2028, month: 3, day: null }); // 流年跳該限第一年
  pickDecadal(v, c, 5);
  assert.deepEqual(v, { decadalOrder: null, year: null, month: null, day: null }); // 取消大限全清
  pickYear(v, c, 2027);
  assert.equal(v.decadalOrder, 4); // 2027 在四限列裡，不是五限
  pickYear(v, c, 2027);
  assert.deepEqual(v, { decadalOrder: 4, year: null, month: null, day: null }); // 取消流年：大限留著
});
