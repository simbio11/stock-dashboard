// 시세 모음: 여러 곳(Finnhub·Coinbase·중계 서버·브리핑)에서 온 가격을 종목별로 하나로 모은다.
// 더 믿을 만한 곳(실시간)이 들어와 있으면 지연 값이 덮어쓰지 못한다.
import { tradeSession, lastSessionDate, prevSession, briefSession } from './markets.js';

export const RANK = { finnhub: 3, coinbase: 3, relay: 2, briefing: 1, demo: 1 };
export const SOURCE_LABEL = { finnhub: '실시간', coinbase: '실시간', relay: '중계', briefing: '브리핑 기준', demo: '예시' };
const STALE_MS = 5 * 60 * 1000;
const SPARK_MAX = 240;

// 미국 종목 체결 하나를 거래일에 맞춘다. 등락은 늘 "바로 앞 정규장 종가"와 견준다.
// reg = 마지막으로 받은 정규장 값 { date, price, prev(그 전 거래일 종가), done(마감 뒤 값이라 종가로 써도 됨) }
// - 정규장 체결: 받은 전일 종가 → 같은 날 받아 둔 것 → 바로 앞 거래일 종가
// - 정규장 밖 체결(프리마켓·애프터마켓·밤 세션): 직전 정규장 종가. 모르면 등락을 만들지 않는다
function fitSession(q, t, old) {
  const s = tradeSession(t);
  const was = (old && old.reg) || null;
  if (s.regular) {
    const given = q.prev > 0 ? q.prev : null;
    const prev = given || (was && was.date === s.date ? was.prev : was && was.done && was.date === prevSession(s.date) ? was.price : null);
    return { prev, reg: { date: s.date, price: q.price, prev, done: s.close } };
  }
  return { prev: was && was.done && was.date === lastSessionDate(t) ? was.price : null, reg: was };
}

export function createHub({ now = () => Date.now() } = {}) {
  const quotes = new Map();
  const ticks = new Map(); // 종목별 최근 가격 흐름 (작은 선 그래프용)
  const listeners = new Set();
  const status = {}; // 출처별 연결 상태: { finnhub: 'live' | 'nokey' | 'error' | ... }

  function set(symbol, q) {
    const sym = String(symbol).toUpperCase();
    if (!(q && Number.isFinite(q.price) && q.price > 0)) return false;
    const old = quotes.get(sym);
    const rank = RANK[q.source] || 0;
    const t = q.ts || now();
    if (old && (RANK[old.source] || 0) > rank && now() - old.at < STALE_MS) {
      // 더 좋은 출처가 살아 있으면 전일 종가만 보충
      if (!Number.isFinite(old.prev) && Number.isFinite(q.prev)) quotes.set(sym, { ...old, prev: q.prev });
      return false;
    }
    const us = q.source === 'finnhub';
    // 새 체결을 먼저 받은 뒤에 온 종가: 가격은 두고, 견줄 종가만 채운다 (마감 직후 체결은 뒤에 온 종가가 이긴다)
    if (us && old && old.source === 'finnhub' && t < old.ts && !(tradeSession(t).close && tradeSession(old.ts).close)) {
      const { reg } = fitSession(q, t, null);
      const fit = reg && fitSession({ price: old.price }, old.ts, { reg });
      if (!fit || (old.prev > 0 && (!(fit.prev > 0) || (old.reg && old.reg.date > reg.date)))) return false;
      quotes.set(sym, { ...old, at: now(), ...fit });
      listeners.forEach((f) => f(sym, quotes.get(sym)));
      return true;
    }
    const next = {
      symbol: sym,
      price: q.price,
      prev: Number.isFinite(q.prev) && q.prev > 0 ? q.prev : (old && Number.isFinite(old.prev) ? old.prev : null),
      reg: q.reg || (old && old.reg) || null,
      ...(us ? fitSession(q, t, old) : {}),
      ts: t,
      at: now(), // 받은 시각 (장 마감 뒤 오래된 체결 시각과 구분)
      source: q.source || 'unknown',
      delay: q.delay || 0,
      name: q.name || (old && old.name) || '',
    };
    quotes.set(sym, next);
    if (rank >= 2) {
      const arr = ticks.get(sym) || [];
      if (!arr.length || arr[arr.length - 1][1] !== q.price || t - arr[arr.length - 1][0] > 30000) arr.push([t, q.price]);
      if (arr.length > SPARK_MAX) arr.splice(0, arr.length - SPARK_MAX);
      ticks.set(sym, arr);
    }
    listeners.forEach((f) => f(sym, next));
    return true;
  }

  return {
    set,
    get: (sym) => quotes.get(String(sym).toUpperCase()) || null,
    snapshot: () => Object.fromEntries(quotes),
    ticks: (sym) => (ticks.get(String(sym).toUpperCase()) || []).slice(),
    on: (f) => { listeners.add(f); return () => listeners.delete(f); },
    status,
    setStatus(src, s) { status[src] = s; listeners.forEach((f) => f(null, null)); },
  };
}

// 오늘 등락: 전일 종가가 있어야 계산한다
export function changeOf(q) {
  if (!q || !Number.isFinite(q.price) || !Number.isFinite(q.prev) || !q.prev) return null;
  const abs = q.price - q.prev;
  const pct = (abs / q.prev) * 100;
  return { abs, pct, prev: q.prev, dir: abs > 0 ? 'up' : abs < 0 ? 'down' : 'flat' };
}
// 거래일 하루의 등락(계좌 손익용): 정규장 밖 체결이 들어와도 마지막 정규장 것으로 센다. date는 그 거래일.
export function dayChangeOf(q) {
  if (!q || q.source !== 'finnhub' || !q.ts) return changeOf(q);
  const c = changeOf(q.reg);
  return c && { ...c, date: q.reg.date };
}

// 브리핑 마스터 테이블 가격(직전 마감)을 바닥값으로 깔아 둔다.
// 바로 앞 브리핑이 있으면 그 가격을 전일 종가로 써서, 주말·장 마감에도 직전 거래일 등락을 셀 수 있게 한다.
// 앞 브리핑과 값이 똑같으면(갱신 안 된 가격) 등락을 만들지 않는다.
export function seedFromBriefing(hub, d, prevD = null) {
  if (!d || !d.master_table) return 0;
  const ts = Date.parse(`${d.date}T00:00:00+09:00`) || 0;
  const date = briefSession(d);
  const before = new Map();
  if (prevD && prevD.master_table && prevD.date < d.date) {
    for (const r of prevD.master_table.rows) if (typeof r.price === 'number' && r.price > 0) before.set(r.ticker, r.price);
  }
  let n = 0;
  for (const r of d.master_table.rows) {
    if (typeof r.price !== 'number') continue;
    // 그 전 거래일 종가: 브리핑의 prev_close → 전일비(%)로 되짚은 값 → 앞 브리핑 가격(같으면 갱신 안 된 값이라 안 씀)
    const p0 = before.get(r.ticker);
    const fromPct = typeof r.change_pct === 'number' && r.change_pct > -100 ? Math.round((r.price / (1 + r.change_pct / 100)) * 100) / 100 : undefined;
    const prev = typeof r.prev_close === 'number' && r.prev_close > 0 ? r.prev_close : fromPct || (p0 && p0 !== r.price ? p0 : undefined);
    // 앞 브리핑과 똑같은 가격은 갱신 안 된 값일 수 있어 종가로 쓰지 않는다
    const reg = date && (prev || !p0) ? { date, price: r.price, prev: prev || null, done: true } : null;
    if (hub.set(r.ticker, { price: r.price, prev, reg, source: 'briefing', ts })) n += 1;
  }
  return n;
}
