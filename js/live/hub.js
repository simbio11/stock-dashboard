// 시세 모음: 여러 곳(Finnhub·Coinbase·중계 서버·브리핑)에서 온 가격을 종목별로 하나로 모은다.
// 더 믿을 만한 곳(실시간)이 들어와 있으면 지연 값이 덮어쓰지 못한다.

export const RANK = { finnhub: 3, coinbase: 3, relay: 2, briefing: 1, demo: 1 };
export const SOURCE_LABEL = { finnhub: '실시간', coinbase: '실시간', relay: '중계', briefing: '브리핑 기준', demo: '예시' };
const STALE_MS = 5 * 60 * 1000;
const SPARK_MAX = 240;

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
    const next = {
      symbol: sym,
      price: q.price,
      prev: Number.isFinite(q.prev) && q.prev > 0 ? q.prev : (old && Number.isFinite(old.prev) ? old.prev : null),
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
  return { abs, pct, dir: abs > 0 ? 'up' : abs < 0 ? 'down' : 'flat' };
}

// 브리핑 마스터 테이블 가격(직전 마감)을 바닥값으로 깔아 둔다.
// 바로 앞 브리핑이 있으면 그 가격을 전일 종가로 써서, 주말·장 마감에도 직전 거래일 등락을 셀 수 있게 한다.
// 앞 브리핑과 값이 똑같으면(갱신 안 된 가격) 등락을 만들지 않는다.
export function seedFromBriefing(hub, d, prevD = null) {
  if (!d || !d.master_table) return 0;
  const ts = Date.parse(`${d.date}T00:00:00+09:00`) || 0;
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
    if (hub.set(r.ticker, { price: r.price, prev, source: 'briefing', ts })) n += 1;
  }
  return n;
}
