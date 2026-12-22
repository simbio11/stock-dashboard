// 신호 기록과 채점 (순수 계산): 지난 브리핑이 낸 판정이 그 뒤 가격으로 맞았는지 센다.
// 가격은 각 브리핑 종목표에 적힌 값(직전 마감)이다. 기간이 "브리핑 n번 뒤"라 날짜 간격은 일정하지 않다.
// 투자 성과가 아니라 "판정이 가리킨 방향과 그 뒤 가격 방향이 같았는지"만 본다.
// 장이 오르는 날엔 무엇을 사도 맞으므로, 같은 기간 나스닥100(QQQ)과의 차이(rel, %p)도 함께 잰다.

// 신호 종류: 가격이 오르면 맞는 쪽(up)과 내리면 맞는 쪽(down)
export const KINDS = {
  buy: { name: '매수 가능', want: 'up', from: '눌림 표·종목표 "분할 매수 가능"' },
  take_profit: { name: '익절 검토', want: 'down', from: '종목표 🔥 익절' },
  alert: { name: 'VAL 이탈·신규 보류', want: 'down', from: '종목표 🚨 이탈' },
  gate_go: { name: '게이트 통과·매수기회', want: 'up', from: '위험 게이트 (QQQ로 봄)' },
  gate_red: { name: '게이트 위험', want: 'down', from: '위험 게이트 (QQQ로 봄)' },
};
export const HORIZONS = [1, 3];
const MAX_GAP_DAYS = { 1: 7, 3: 12 }; // 브리핑이 길게 빠진 구간을 건너 이어 붙이지 않는다
const BENCH = 'QQQ';
const SAME_SHARE = 0.8; // 직전 브리핑과 종목 가격이 80% 넘게 똑같으면 가격이 안 바뀐 브리핑으로 본다

const priceMap = (d) => {
  const m = {};
  for (const r of (d.master_table && d.master_table.rows) || []) if (typeof r.price === 'number') m[r.ticker] = r.price;
  for (const r of (d.pullback_candidates && d.pullback_candidates.rows) || []) if (typeof r.price === 'number' && m[r.ticker] === undefined) m[r.ticker] = r.price;
  return m;
};

// data/signal-archive.json(9~11월 보관본의 가격·판정만) → 채점 함수가 읽는 브리핑 모양
export function archiveDays(a) {
  return ((a && a.days) || []).map((d) => ({
    date: d.date,
    archive: true,
    regime: d.gate ? { gate: d.gate } : null,
    master_table: { rows: d.master },
    pullback_candidates: { rows: d.pullback.map((p) => ({ ticker: p.ticker, price: p.price, verdict: p.buy ? '매수 가능' : '' })) },
  }));
}

const dayGap = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
const mean = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;

// QQQ와의 차이가 우연인지 가늠한다. 같은 날 신호끼리는 함께 움직이고 기간도 겹치므로,
// 신호 하나하나가 아니라 "하루 평균"을 표본 하나로 세고 겹치는 만큼(h) 표본 수를 줄여 본다.
export function relStats(list, h) {
  const xs = list.filter((s) => s.fwd[h] && s.fwd[h].rel !== null);
  if (!xs.length) return { n: 0, avg: null, wins: 0, days: 0, clear: false };
  const byDay = {};
  for (const s of xs) (byDay[s.date] = byDay[s.date] || []).push(s.fwd[h].rel);
  const days = Object.values(byDay).map(mean);
  const m = mean(days);
  const sd = days.length > 1 ? Math.sqrt(days.reduce((a, x) => a + (x - m) ** 2, 0) / (days.length - 1)) : 0;
  const se = days.length > 1 ? sd / Math.sqrt(days.length / h) : Infinity;
  const avg = mean(xs.map((s) => s.fwd[h].rel));
  return {
    n: xs.length, avg, wins: xs.filter((s) => s.fwd[h].rel > 0).length, days: days.length,
    clear: days.length / h >= 10 && Math.abs(m) >= 2 * se && Math.sign(m) === Math.sign(avg),
  };
}

// 가격이 직전 브리핑과 거의 다 같은 날(복사된 표)을 찾는다
export function stalePriceDates(days) {
  const out = new Set();
  for (let i = 1; i < days.length; i++) {
    const a = days[i - 1].prices;
    const b = days[i].prices;
    const common = Object.keys(b).filter((t) => a[t] !== undefined);
    if (common.length >= 5 && common.filter((t) => a[t] === b[t]).length / common.length >= SAME_SHARE) out.add(days[i].date);
  }
  return out;
}

// briefings: 날짜 순서 상관없는 브리핑 JSON 목록
export function scoreSignals(briefings) {
  const days = briefings.filter(Boolean).slice().sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ date: d.date, d, prices: priceMap(d) }));
  const stale = stalePriceDates(days);
  const usable = days.filter((x) => !stale.has(x.date));
  // 종목 하나만 직전 브리핑과 가격이 똑같은 경우도 있다(고정 관심 종목 가격이 갱신 안 된 날). 그 값은 쓰지 않는다.
  const same = (i, t) => i > 0 && usable[i].prices[t] !== undefined && usable[i].prices[t] === usable[i - 1].prices[t];
  const sameCount = {};
  usable.forEach((day, i) => { for (const t of Object.keys(day.prices)) if (same(i, t)) (sameCount[t] = sameCount[t] || []).push(day.date); });
  const signals = [];
  let skipped = 0;
  // i번째 → j번째 브리핑 사이 QQQ 등락. 어느 쪽이든 값이 없거나 갱신이 안 됐으면 null
  const benchRet = (i, j) => {
    const [a, b] = [usable[i].prices[BENCH], usable[j].prices[BENCH]];
    return a > 0 && b > 0 && !same(i, BENCH) && !same(j, BENCH) ? ((b - a) / a) * 100 : null;
  };
  let before = new Set();
  usable.forEach((day, i) => {
    const d = day.d;
    const now = new Set();
    const add = (kind, ticker, note = '', price = null) => {
      const p0 = price > 0 ? price : day.prices[ticker];
      if (!(p0 > 0)) return;
      now.add(`${kind}|${ticker}`);
      if (same(i, ticker)) { skipped += 1; return; }
      const fwd = {};
      for (const h of HORIZONS) {
        const j = i + h;
        const later = usable[j] && dayGap(day.date, usable[j].date) <= MAX_GAP_DAYS[h] ? usable[j] : null;
        const p1 = later && !same(j, ticker) ? later.prices[ticker] : undefined;
        if (!(p1 > 0)) { fwd[h] = null; continue; }
        const ret = ((p1 - p0) / p0) * 100;
        const bench = ticker === BENCH ? null : benchRet(i, j);
        fwd[h] = { date: later.date, price: p1, ret, rel: bench === null ? null : ret - bench };
      }
      const want = KINDS[kind].want;
      const hit = (h) => (fwd[h] ? (want === 'up' ? fwd[h].ret > 0 : fwd[h].ret < 0) : null);
      signals.push({ kind, ticker, date: day.date, price: p0, note, archive: Boolean(d.archive), first: !before.has(`${kind}|${ticker}`), fwd, hit: Object.fromEntries(HORIZONS.map((h) => [h, hit(h)])) });
    };
    collect(d, add);
    before = now;
  });

  return {
    signals,
    summary: summarize(signals),
    from: usable.length ? usable[0].date : null,
    to: usable.length ? usable[usable.length - 1].date : null,
    days: usable.length,
    dates: usable.map((x) => x.date),
    stale: [...stale],
    sameCount,
    skipped,
  };
}

// 브리핑 하나가 낸 신호를 고른다
function collect(d, add) {
  const sig = d.regime && d.regime.gate ? d.regime.gate.signal : null;
  // 브리핑이 신호를 기계가 읽게 적어 주면(signals[]) 그것만 쓴다. 없으면 글에서 고른다.
  if (Array.isArray(d.signals) && d.signals.length) {
    for (const x of d.signals) {
      if (!x || !x.ticker) continue;
      const kind = x.kind === 'gate' ? (sig === 'red' ? 'gate_red' : 'gate_go') : x.kind;
      // 시장 전체 신호(MARKET)는 나스닥100(QQQ)으로 채점한다
      const ticker = x.ticker === 'MARKET' ? 'QQQ' : x.ticker;
      if (KINDS[kind]) add(kind, ticker, x.rule || '', typeof x.price === 'number' && x.ticker !== 'MARKET' ? x.price : null);
    }
    return;
  }
  for (const r of (d.master_table && d.master_table.rows) || []) {
    if (r.action_type === 'take_profit' || r.action_type === 'alert') add(r.action_type, r.ticker);
    // 12/14부터 종목표가 "✅ VAL 지지 — 분할 매수 가능"을 직접 낸다
    if (r.action_type === 'buy') add('buy', r.ticker);
  }
  const seen = new Set(((d.master_table && d.master_table.rows) || []).filter((r) => r.action_type === 'buy').map((r) => r.ticker));
  for (const r of (d.pullback_candidates && d.pullback_candidates.rows) || []) {
    if (!seen.has(r.ticker) && /분할\s*매수\s*가능|매수\s*가능/.test(String(r.verdict || ''))) add('buy', r.ticker);
  }
  if (sig === 'green' || sig === 'yellow') add('gate_go', 'QQQ', d.regime.gate.label || '');
  if (sig === 'red') add('gate_red', 'QQQ', d.regime.gate.label || '');
}

// 신호 목록 → 종류별 성적
export function summarize(signals) {
  return Object.keys(KINDS).map((kind) => {
    const list = signals.filter((s) => s.kind === kind);
    const by = Object.fromEntries(HORIZONS.map((h) => {
      const done = list.filter((s) => s.fwd[h]);
      const hits = done.filter((s) => s.hit[h]).length;
      const avg = done.length ? done.reduce((a, s) => a + s.fwd[h].ret, 0) / done.length : null;
      return [h, { n: done.length, hits, rate: done.length ? (hits / done.length) * 100 : null, avg, rel: relStats(done, h) }];
    }));
    return { kind, ...KINDS[kind], count: list.length, waiting: list.filter((s) => !s.fwd[HORIZONS[0]]).length, by };
  }).filter((x) => x.count);
}

// 규칙이 바뀐 때를 경계로 나눠 본다. 9~11월은 보관본, 12월부터 앱에 올라온 브리핑.
export const PERIODS = [['all', '전체'], ['old', '9~11월'], ['new', '12월부터']];
export const NEW_FROM = '2026-12-01';
export const inPeriod = (date, period) => (period === 'old' ? date < NEW_FROM : period === 'new' ? date >= NEW_FROM : true);
// first: 직전 브리핑에 같은 종목·같은 신호가 없던 것만 (며칠 이어진 신호의 겹침을 줄인다)
export function filterSignals(signals, { period = 'all', first = false } = {}) {
  return signals.filter((s) => inPeriod(s.date, period) && (!first || s.first));
}

// 한 종목의 신호만
export function tickerSignals(scored, ticker) {
  return scored.signals.filter((s) => s.ticker === ticker && !s.kind.startsWith('gate'));
}
