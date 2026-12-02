// 排盤 engine：純函式、不碰 DOM、iztro 由外部注入。
export const FLOW_WHITELIST = {
  decadal: ['運祿', '運羊', '運陀'],
  yearly: ['流祿', '流羊', '流陀', '流鸞', '流喜'],
  monthly: ['月祿', '月羊', '月陀', '月鸞', '月喜'],
  daily: ['日祿', '日羊', '日陀', '日鸞', '日喜'],
};
export const LUNAR_MONTHS = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
export const LUNAR_DAYS = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];
export const VISIBLE_ADJECTIVE_STARS = ['紅鸞', '天喜'];
export const SHORT_PALACE = {
  命宮: '命', 兄弟: '兄', 夫妻: '夫', 子女: '子', 財帛: '財', 疾厄: '疾',
  遷移: '遷', 僕役: '友', 官祿: '官', 田宅: '田', 福德: '福', 父母: '父',
};

export function timeIndexOf(hour) {
  return hour === 23 ? 12 : Math.floor((hour + 1) / 2);
}

const fixRun = (s) => String(s).replaceAll('闰', '閏');

export function visibleStars(palace, { showAll = false } = {}) {
  return palace.stars.filter(
    (s) => showAll || s.type !== 'adjective' || VISIBLE_ADJECTIVE_STARS.includes(s.name),
  );
}

export function visibleFlowStars(names, scope, { showAll = false } = {}) {
  const list = showAll ? names : names.filter((n) => FLOW_WHITELIST[scope].includes(n));
  return scope === 'decadal' ? list.map((n) => (n.startsWith('運') ? '大' + n.slice(1) : n)) : list;
}

// 該年落在哪個大限（1..12）；照老師網站的實歲算法：年份 = 出生年 + range[0] + k（跟流年列同一套），
// 不用 iztro 的虛歲（會差一年：2027 虛歲算五限，老師的四限列卻是 2018–2027）。太小或太老 → null
export function decadalOrderForYear(c, year) {
  const d = c.decadals.find((x) => year >= c.birthYear + x.range[0] && year <= c.birthYear + x.range[1]);
  return d ? d.order : null;
}

// 大限 ↔ 流年連動（照老師網站）：點流年 → 大限跟著該年；點大限 → 流年跳該限第一年；
// 取消大限 → 流年流月流日一起清。v = {decadalOrder, year, month, day}（board 或問事的 view）。
export function setYear(v, c, year) {
  v.year = year;
  v.day = null; // 換年保留月、清日
  if (year == null) { v.month = null; return; }
  if (c) v.decadalOrder = decadalOrderForYear(c, year) ?? v.decadalOrder;
}
export function pickYear(v, c, year) {
  setYear(v, c, v.year === year ? null : year);
}
export function pickDecadal(v, c, order) {
  if (v.decadalOrder === order) { v.decadalOrder = null; setYear(v, c, null); return; }
  const d = c.decadals.find((x) => x.order === order);
  if (!d) return;
  v.decadalOrder = order;
  setYear(v, c, c.birthYear + d.range[0]);
}

export function createEngine(iztro) {
  // 老師流派：庚干 陽武同相，其餘預設
  iztro.astro.config({ mutagens: { 庚: ['太陽', '武曲', '天同', '天相'] } });

  const mapStars = (p) => {
    const out = [];
    for (const [list, type] of [[p.majorStars, 'major'], [p.minorStars, 'minor'], [p.adjectiveStars, 'adjective']]) {
      for (const s of list || []) {
        const o = { name: s.name };
        if (s.brightness) o.brightness = s.brightness;
        if (s.mutagen) o.mutagen = s.mutagen;
        o.type = type;
        out.push(o);
      }
    }
    return out;
  };

  const genderOf = (input) => (input.gender === 'M' ? '男' : '女');

  const raw = (input) => {
    const [y, m, d] = input.date.split('-').map(Number);
    const ti = timeIndexOf(Number(input.time.split(':')[0]));
    const fixLeap = input.fixLeap !== false;
    if (input.calendar === 'lunar') {
      return iztro.astro.byLunar(`${y}-${m}-${d}`, ti, genderOf(input), !!input.leap, fixLeap, 'zh-TW');
    }
    return iztro.astro.bySolar(input.date, ti, genderOf(input), fixLeap, 'zh-TW');
  };

  function chart(input) {
    const a = raw(input);
    const hour = Number(input.time.split(':')[0]);
    // iztro 晚子時 lunarDate 會進位到隔天；老師顯示未調整的日期
    const a0 = hour === 23
      ? iztro.astro.bySolar(a.solarDate, 0, genderOf(input), input.fixLeap !== false, 'zh-TW')
      : a;
    const palaces = a.palaces.map((p, index) => ({
      index,
      name: p.name,
      stem: p.heavenlyStem,
      branch: p.earthlyBranch,
      isBody: p.isBodyPalace,
      range: [...p.decadal.range],
      stars: mapStars(p),
    }));
    const decadals = palaces
      .map((p) => ({ palaceIndex: p.index, stem: p.stem, branch: p.branch, range: p.range }))
      .sort((x, y) => x.range[0] - y.range[0])
      .map((d, i) => ({ order: i + 1, ...d }));
    const c = {
      input,
      birthYear: Number(a.solarDate.split('-')[0]),
      solarDate: a.solarDate,
      lunar: fixRun(a0.lunarDate),
      pillars: a.chineseDate.split(' '),
      fiveElementsClass: a.fiveElementsClass,
      soul: a.soul,
      body: a.body,
      soulPalace: a.earthlyBranchOfSoulPalace,
      bodyPalace: a.earthlyBranchOfBodyPalace,
      timeName: a.time,
      zodiac: a.zodiac,
      sign: a.sign,
      palaces,
      decadals,
    };
    // 保留 iztro astrolabe 供疊盤用；不可列舉，避免 deepEqual / JSON 帶出
    Object.defineProperty(c, '_raw', { value: a, enumerable: false });
    // 流月流日的 memo（byLunar ≈16ms、horoscope ≈7ms，按鈕列每次 draw 都會問）
    Object.defineProperty(c, '_memo', { value: new Map(), enumerable: false });
    return c;
  }

  const overlayBase = (h, prefix) => ({
    palaceNames: h.palaceNames,
    shortNames: h.palaceNames.map((n) => prefix + SHORT_PALACE[n]),
    stars: h.stars.map((l) => l.map((s) => s.name)),
    mutagen: h.mutagen,
  });

  function decadalOverlay(c, order) {
    const d = c.decadals.find((x) => x.order === order);
    if (!d) throw new Error(`invalid decadal order: ${order}`);
    const year = c.birthYear + d.range[0] + 4;
    const h = c._raw.horoscope(`${year}-07-01`);
    if (h.decadal.earthlyBranch !== d.branch) {
      throw new Error(`decadal branch mismatch: iztro ${h.decadal.earthlyBranch} vs palace ${d.branch}`);
    }
    return {
      order, palaceIndex: d.palaceIndex, stem: d.stem, branch: d.branch, range: d.range,
      ...overlayBase(h.decadal, '大'),
    };
  }

  function yearlyOverlay(c, year) {
    const h = c._raw.horoscope(`${year}-07-01`);
    return {
      year, stem: h.yearly.heavenlyStem, branch: h.yearly.earthlyBranch,
      nominalAge: h.age.nominalAge, realAge: year - c.birthYear,
      ...overlayBase(h.yearly, '流'),
    };
  }

  const memo = (c, key, fn) => {
    if (!c._memo.has(key)) c._memo.set(key, fn());
    return c._memo.get(key);
  };

  // 農曆 → 國曆 'YYYY-MM-DD'；無效日期回 null。
  // 刻意簡化：不處理閏月（iztro 把閏月的流月當本月算，干支相同，所以只列 12 個月）。
  const solarPad = (s) => s.split('-').map((v, i) => (i ? v.padStart(2, '0') : v)).join('-');
  function lunarToSolar(year, month, day) {
    try {
      return solarPad(iztro.astro.byLunar(`${year}-${month}-${day}`, 0, '男', false, true, 'zh-TW').solarDate);
    } catch {
      return null;
    }
  }

  const daysIn = (c, year, month) =>
    memo(c, `days:${year}:${month}`, () => (lunarToSolar(year, month, 30) ? 30 : 29));

  function monthlyOverlay(c, year, month) {
    if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error(`invalid lunar month: ${month}`);
    return memo(c, `m:${year}:${month}`, () => {
      const solar = lunarToSolar(year, month, 1);
      if (!solar) throw new Error(`invalid lunar date: ${year}-${month}-1`);
      const h = c._raw.horoscope(solar, 0); // timeIndex 固定 0，避免晚子時把流日干支推到隔天
      return {
        year, month, label: LUNAR_MONTHS[month - 1], stem: h.monthly.heavenlyStem, branch: h.monthly.earthlyBranch,
        solarStart: solar, days: daysIn(c, year, month), ...overlayBase(h.monthly, '月'),
      };
    });
  }

  function dailyOverlay(c, year, month, day) {
    if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error(`invalid lunar month: ${month}`);
    if (!Number.isInteger(day) || day < 1 || day > daysIn(c, year, month)) throw new Error(`invalid lunar day: ${year}-${month}-${day}`);
    return memo(c, `d:${year}:${month}:${day}`, () => {
      const solar = lunarToSolar(year, month, day);
      const h = c._raw.horoscope(solar, 0);
      return {
        year, month, day, label: LUNAR_DAYS[day - 1], stem: h.daily.heavenlyStem, branch: h.daily.earthlyBranch,
        solarDate: solar, ...overlayBase(h.daily, '日'),
      };
    });
  }

  return { chart, decadalOverlay, yearlyOverlay, monthlyOverlay, dailyOverlay, lunarToSolar };
}
