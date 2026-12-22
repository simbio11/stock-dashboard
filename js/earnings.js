// 다음 실적 발표일. 두 곳에서 모은다.
// 1) data/earnings.json: 브리핑에 적힌 예상 기간 (tools/build_index.py 가 모음)
// 2) Finnhub 무료 "Earnings Calendar": 보유·관심 종목만 이 기기에서 바로 받아 하루 동안 담아 둔다
// 날짜는 회사가 확정하기 전까지 바뀔 수 있다. 화면은 js/render/earnings.js.
import { KO_NAMES } from './names.js';
import { CASH_LIKE, LEVERAGE, OTHER_ETF } from './etf.js';

export const EARN_CACHE_KEY = 'sd.earn.v1';
export const EARN_TTL_MS = 24 * 3600e3;
const AHEAD_DAYS = 130; // 한 분기를 조금 넘게

// ETF·단기채는 실적 발표가 없다
export const isFund = (t) => CASH_LIKE.has(t) || Boolean(LEVERAGE[t]) || OTHER_ETF.has(t) || /ETF/.test(KO_NAMES[t] || '');

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

// 보유·관심·계획 종목 (ETF 빼고, 겹치지 않게)
export function earnTickers(state, favs = []) {
  const plans = (state.strategy && state.strategy.plans) || [];
  return [...new Set([...state.holdings.map((h) => h.ticker), ...favs, ...plans.map((p) => p.ticker)])]
    .filter((t) => /^[A-Z][A-Z0-9.\-]{0,9}$/.test(t) && !isFund(t));
}

// book: { brief: {티커:{from,to,seen}}, device: {티커:{date,hour,eps}}, today: 'YYYY-MM-DD'(한국) }
// → { kind:'day'|'window', date, to, days, hour, eps, brief } 또는 null
export function nextEarnings(ticker, book) {
  if (!book || isFund(ticker)) return null;
  const b = book.brief && book.brief[ticker];
  const brief = b && isDate(b.from) && isDate(b.to) && b.to >= book.today ? b : null;
  const f = book.device && book.device[ticker];
  if (f && isDate(f.date) && f.date >= book.today) {
    return { kind: 'day', date: f.date, to: f.date, days: daysBetween(book.today, f.date), hour: f.hour || '', eps: typeof f.eps === 'number' ? f.eps : null, brief };
  }
  if (!brief) return null;
  return { kind: 'window', date: brief.from, to: brief.to, days: Math.max(0, daysBetween(book.today, brief.from)), hour: '', eps: null, brief };
}

// 날짜를 아는 것부터 가까운 순, 모르는 종목은 따로
export function earningsList(tickers, book) {
  const rows = tickers.filter((t) => !isFund(t)).map((t) => ({ ticker: t, e: nextEarnings(t, book) }));
  return {
    known: rows.filter((r) => r.e).sort((a, b) => a.e.days - b.e.days || a.ticker.localeCompare(b.ticker)),
    unknown: rows.filter((r) => !r.e).map((r) => r.ticker),
  };
}

// ---- 기기에서 받기 ----
function readCache(storage) {
  try { return JSON.parse((storage && storage.getItem(EARN_CACHE_KEY)) || '{}') || {}; } catch (e) { return {}; }
}
// 화면이 쓰는 모양 {티커: {date, hour, eps}}
export function deviceEarnings(storage) {
  return Object.fromEntries(Object.entries(readCache(storage)).filter(([, v]) => v && v.next).map(([k, v]) => [k, v.next]));
}

// Finnhub 응답에서 아직 발표 안 한 가장 가까운 것
export function pickNext(body, ticker, today) {
  const list = (body && Array.isArray(body.earningsCalendar) ? body.earningsCalendar : [])
    .filter((x) => x && isDate(x.date) && x.date >= today && (!x.symbol || x.symbol === ticker) && typeof x.epsActual !== 'number')
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length) return null;
  const x = list[0];
  return { date: x.date, hour: ['bmo', 'amc', 'dmh'].includes(x.hour) ? x.hour : '', eps: typeof x.epsEstimate === 'number' ? x.epsEstimate : null };
}

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
// 하루 지난 종목만 하나씩 천천히 받는다(무료 한도 분당 약 60회). 한도·키 문제면 멈춘다.
// → 'ok' | 'nokey' | 'badkey' | 'limit' | 'error'
export async function loadEarnings(tickers, { key = '', fetchFn = globalThis.fetch, storage = null, now = () => Date.now(), gapMs = 1100, onUpdate = () => {} } = {}) {
  if (!key) return 'nokey';
  const todo = tickers.filter((t) => { const hit = readCache(storage)[t]; return !hit || now() - hit.at >= EARN_TTL_MS; });
  for (let i = 0; i < todo.length; i++) {
    if (i) await wait(gapMs);
    const t = todo[i];
    const today = iso(now());
    let res;
    try {
      res = await fetchFn(`https://finnhub.io/api/v1/calendar/earnings?from=${today}&to=${iso(now() + AHEAD_DAYS * 86400000)}&symbol=${encodeURIComponent(t)}&token=${encodeURIComponent(key)}`);
    } catch (e) { return 'error'; }
    if (res.status === 401 || res.status === 403) return 'badkey';
    if (res.status === 429) return 'limit';
    if (!res.ok) return 'error';
    let body;
    try { body = await res.json(); } catch (e) { return 'error'; }
    const all = readCache(storage);
    all[t] = { at: now(), next: pickNext(body, t, today) };
    for (const [k, v] of Object.entries(all)) if (!v || now() - v.at > 14 * 86400000) delete all[k];
    try { if (storage) storage.setItem(EARN_CACHE_KEY, JSON.stringify(all)); } catch (e) { /* 저장 못 하면 다음에 다시 */ }
    onUpdate(t);
  }
  return 'ok';
}
