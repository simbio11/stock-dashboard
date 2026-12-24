// 계좌 추이: 끝난 정규장마다 보유 수량과 종가를 하루 하나씩 남기고, 그 기록으로 QQQ와 견준다.
// 기록 모양: 거래일(뉴욕 날짜) → { qqq: 종가|null, rows: { 티커: [수량, 종가|null] } }
//   날짜가 열쇠라 백업 되살리기·드라이브 동기화 때 날짜로 합칠 수 있다(mergeHistory).
// 규칙
// - 남기는 때: 앱을 열었을 때, 마지막으로 끝난 정규장 것만. 열지 않은 거래일은 비워 두고 지어내지 않는다.
// - 다음 정규장이 열리기 전까지는 그날 수량을 고쳐 적고(거래내역서를 늦게 올려도 맞게), 열린 뒤에는 수량을 두고 빠진 종가만 채운다.
// - 수익률: 앞 기록의 수량으로 다음 기록까지의 등락만 세어 이어 붙인다. 그래서 돈을 넣고 빼거나 종목을 고쳐도 수익으로 보이지 않는다.
//   사고판 종목은 다음 기록부터 들어가고, 사고판 값과 그날 종가의 차이는 들어 있지 않다.
// - 종가를 못 받은 날은 마지막으로 안 종가를 쓴다(등락은 다음에 받을 때 한꺼번에). 한 번도 모르는 종목은 빼고 이름을 알린다.
import { usMarket, lastSessionDate, prevSession, tradingDay, addDays } from './live/markets.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const pos = (v) => (Number.isFinite(v) && v > 0 ? v : null);
const datesOf = (history) => Object.keys(history || {}).sort();

// 마지막으로 끝난 정규장 날짜
export function closedSession(now = Date.now()) {
  const day = lastSessionDate(now);
  return day && usMarket(now) === 'open' ? prevSession(day) : day;
}

// 시세 하나에서 그 거래일의 종가. 모르면 null (장중 체결을 종가로 쓰지 않는다)
export function closeOn(q, date) {
  const r = q && q.reg;
  if (!r) return null;
  if (r.date === date) return r.done ? pos(r.price) : null;
  return prevSession(r.date) === date ? pos(r.prev) : null;
}

// 지금 보유 종목과 시세로 하루치를 남긴 다음 기록. 남길 것이 없거나 그대로면 받은 state를 그대로 돌려준다.
export function recordDay(state, quotes, now = Date.now()) {
  const history = state.history || {};
  const date = closedSession(now);
  const dates = datesOf(history);
  if (!date || (dates.length && dates[dates.length - 1] > date)) return state; // 기기 시계가 과거면 손대지 않는다
  const { [date]: cur = null, ...rest } = history;
  const locked = cur && usMarket(now) === 'open';
  const beforeDate = dates.filter((x) => x < date).pop();
  const before = history[beforeDate] || null;

  const qty = {};
  if (locked) for (const [t, [n]] of Object.entries(cur.rows)) qty[t] = n;
  else {
    for (const h of state.holdings) qty[h.ticker] = (qty[h.ticker] || 0) + h.qty;
    // 앞 기록 뒤에 판 종목은 0주로 두고 종가만 적는다 (팔기 전까지의 등락을 세려고)
    if (before) for (const [t, [n]] of Object.entries(before.rows)) if (n > 0 && !(t in qty)) qty[t] = 0;
  }
  // 새 종가가 있으면 채운다. 이미 적은 것은 실시간 출처일 때만 바꾼다(브리핑 값이 덮지 않게)
  const price = (sym, had) => {
    const p = closeOn(quotes[sym], date);
    return p && (!had || quotes[sym].source === 'finnhub') ? p : had || null;
  };
  const rows = {};
  for (const t of Object.keys(qty).sort()) rows[t] = [qty[t], price(t, cur && cur.rows[t] && cur.rows[t][1])];
  if (!Object.keys(rows).length) return cur ? { ...state, history: rest } : state; // 넣었다가 바로 다 지움
  if (!cur && !Object.values(rows).some(([, p]) => p)) return state;
  const next = { ...history, [date]: { qqq: price('QQQ', cur && cur.qqq), rows } };
  // 앞 기록에 빠진 종가는 전일 종가로 채운다 (앱을 잠깐만 열어서 다 못 받은 날)
  if (before) {
    next[beforeDate] = {
      qqq: before.qqq || closeOn(quotes.QQQ, beforeDate),
      rows: Object.fromEntries(Object.entries(before.rows).map(([t, [n, p]]) => [t, [n, p || closeOn(quotes[t], beforeDate)]])),
    };
  }
  const same = (d) => JSON.stringify(history[d]) === JSON.stringify(next[d]);
  return same(date) && (!before || same(beforeDate)) ? state : { ...state, history: next };
}

// 저장된 모양 맞추기. 알아볼 수 없는 날은 뺀다
export function cleanHistory(raw) {
  const out = {};
  for (const date of datesOf(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})) {
    const d = raw[date];
    if (!DAY.test(date) || !d || typeof d !== 'object' || !d.rows || typeof d.rows !== 'object') continue;
    const rows = Object.fromEntries(Object.entries(d.rows)
      .filter(([t, r]) => /^[A-Z0-9.\-:]+$/.test(t) && Array.isArray(r) && Number.isFinite(r[0]) && r[0] >= 0)
      .map(([t, r]) => [t, [r[0], pos(r[1])]]));
    if (Object.keys(rows).length) out[date] = { qqq: pos(d.qqq), rows };
  }
  return out;
}

// 두 기록을 날짜로 합친다. 같은 날이 둘 다 있으면 종가를 더 많이 아는 쪽, 같으면 b
export function mergeHistory(a = {}, b = {}) {
  const known = (d) => Object.values(d.rows).filter(([, p]) => p).length + (d.qqq ? 1 : 0);
  const out = {};
  for (const date of [...new Set([...datesOf(a), ...datesOf(b)])].sort()) out[date] = !b[date] || (a[date] && known(a[date]) > known(b[date])) ? a[date] : b[date];
  return out;
}

// 마지막 기록에 있는 종목 (판 뒤에도 종가를 받아 두려고)
export function trendTickers(history) {
  const last = datesOf(history).pop();
  return last ? Object.entries(history[last].rows).filter(([, [n]]) => n > 0).map(([t]) => t) : [];
}

// 두 기록 사이 등락이 주식 분할·병합으로 보일 만큼 큰지. 사이가 길면 정말 그만큼 오르내렸을 수 있어 문턱을 높인다
const jumped = (ratio, days) => (days <= 10 ? ratio >= 1.8 || ratio <= 0.55 : ratio >= 4 || ratio <= 0.3);
const daysApart = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

// 화면에 쓸 한 벌.
// days: [{ date, value(평가금액, 달러), rough(마지막으로 안 종가를 썼음), changed(앞 기록과 수량이 다름), mine·qqq(견주기 시작한 날부터의 %) }]
export function trendView(history) {
  const dates = datesOf(history);
  const px = {}; // 티커 → { p: 마지막으로 안 종가, n: 그때 수량, date }
  const split = new Set();
  const days = [];
  let prev = null; // 앞 기록의 rows
  let idx = 1; // 내 수익률(곱)
  let q = null; // QQQ { p, date, idx }
  for (const date of dates) {
    const { rows, qqq } = history[date];
    let from = 0;
    let to = 0;
    for (const [t, [n, p]] of Object.entries(rows)) {
      const old = px[t];
      if (!old || !p) continue;
      let k = p / old.p;
      if (jumped(k, daysApart(old.date, date))) {
        const same = n > 0 && old.n > 0 ? k * (n / old.n) : 0; // 수량이 거꾸로 바뀌었으면 분할·병합을 뺀 등락
        split.add(t);
        k = same > 0.75 && same < 1.33 ? same : 1;
      }
      old.k = k;
    }
    for (const [t, [n]] of Object.entries(prev || {})) {
      if (!(n > 0) || !px[t]) continue;
      from += n * px[t].p;
      to += n * px[t].p * (px[t].k || 1);
    }
    if (from > 0) idx *= to / from;
    for (const [t, [n, p]] of Object.entries(rows)) if (p) px[t] = { p, n, date };
    if (qqq) {
      const k = q ? qqq / q.p : 1;
      q = { p: qqq, date, idx: (q ? q.idx : 1) * (q && jumped(k, daysApart(q.date, date)) ? 1 : k) };
    }
    const held = Object.entries(rows).filter(([, [n]]) => n > 0);
    const known = held.filter(([t]) => px[t]);
    const had = Object.entries(prev || {}).filter(([, [n]]) => n > 0);
    days.push({
      date,
      value: known.reduce((a, [t, [n]]) => a + n * px[t].p, 0),
      rough: known.some(([, [, p]]) => !p),
      unknown: held.filter(([t]) => !px[t]).map(([t]) => t),
      changed: !!prev && (had.length !== held.length || held.some(([t, [n]]) => !prev[t] || Math.abs(prev[t][0] - n) > 1e-9)),
      idx,
      q: qqq ? q.idx : null,
    });
    prev = rows;
  }
  // 견주기는 QQQ 종가를 처음 받은 날부터. 둘 다 그날을 0%로 둔다
  const at = days.findIndex((d) => d.q);
  const base = days[Math.max(0, at)];
  const pct = (v, b) => (v / b - 1) * 100;
  const out = days.map(({ idx: i, q: x, ...d }, k) => ({ ...d, mine: k >= Math.max(0, at) ? pct(i, base.idx) : null, qqq: at >= 0 && x ? pct(x, base.q) : null }));
  const end = out[out.length - 1] || null;
  let empty = 0;
  if (out.length > 1) for (let d = addDays(dates[0], 1); d < end.date; d = addDays(d, 1)) if (tradingDay(d) && !history[d]) empty += 1;
  return { days: out, from: base ? base.date : null, hasQqq: at >= 0, empty, unknown: end ? end.unknown : [], split: [...split] };
}
