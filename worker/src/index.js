// Pythia 시세 중계 서버 (Cloudflare Workers 무료 요금제용)
// 야후 파이낸스 1분 봉에서 지수·선물·VIX·환율·종목 가격을 모아 앱에 돌려준다.
// GET /quotes?s=^GSPC,ES=F,KRW=X  →  { updated, quotes: { "^GSPC": { price, prev, time, delay } } }
// GET /health                    →  { ok: true }
// 개인 정보(보유 종목·키)는 받지도 저장하지도 않는다. 기호 목록만 받는다.

export const DEFAULT_SYMBOLS = ['^GSPC', '^IXIC', '^NDX', '^DJI', '^RUT', '^SOX', 'ES=F', 'NQ=F', '^VIX', '^TNX', 'KRW=X', 'GC=F', 'CL=F', '^KS11', '^KQ11'];
export const MAX_SYMBOLS = 40;
const SYMBOL_RE = /^[A-Z0-9^=.\-]{1,15}$/;
const CACHE_SECONDS = 60;

// 허용 출처: 환경 변수 ALLOWED_ORIGINS(쉼표 구분)가 있으면 그것, 없으면 Pythia 사이트와 내 컴퓨터
export function allowedOrigin(origin, env = {}) {
  const list = String(env.ALLOWED_ORIGINS || 'https://simbio11.github.io,http://localhost:8080,http://127.0.0.1:8080')
    .split(',').map((s) => s.trim()).filter(Boolean);
  return origin && list.includes(origin) ? origin : '';
}

export function parseSymbols(raw) {
  const list = String(raw || '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => SYMBOL_RE.test(s));
  return [...new Set(list.length ? list : DEFAULT_SYMBOLS)].slice(0, MAX_SYMBOLS);
}

// 야후 차트 응답 → { price, prev, time, delay }
export function parseChart(j) {
  const r = j && j.chart && j.chart.result && j.chart.result[0];
  const m = r && r.meta;
  if (!m || !(m.regularMarketPrice > 0)) return null;
  const prev = m.chartPreviousClose || m.previousClose || null;
  return {
    price: m.regularMarketPrice,
    prev: prev > 0 ? prev : null,
    time: m.regularMarketTime || null,
    delay: Math.round((m.exchangeDataDelayedBy || 0) / 60) || 0, // 분
    state: m.marketState || '',
  };
}

async function quoteOne(sym, fetchFn) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1m&range=1d`;
  const res = await fetchFn(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; pythia-relay/1.0)', Accept: 'application/json' },
    cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
  });
  if (!res.ok) return null;
  return parseChart(await res.json());
}

function json(body, status, origin) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` };
  if (origin) { headers['Access-Control-Allow-Origin'] = origin; headers.Vary = 'Origin'; }
  return new Response(JSON.stringify(body), { status, headers });
}

export async function handle(request, env = {}, fetchFn = fetch) {
  const url = new URL(request.url);
  const origin = allowedOrigin(request.headers.get('Origin'), env);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : {} });
  }
  if (request.method !== 'GET') return json({ error: 'GET만 받아요' }, 405, origin);
  if (url.pathname === '/health') return json({ ok: true }, 200, origin);
  if (url.pathname !== '/quotes') return json({ error: '없는 주소예요' }, 404, origin);
  const symbols = parseSymbols(url.searchParams.get('s'));
  const quotes = {};
  const settled = await Promise.allSettled(symbols.map((s) => quoteOne(s, fetchFn)));
  settled.forEach((r, i) => { if (r.status === 'fulfilled' && r.value) quotes[symbols[i]] = r.value; });
  return json({ updated: Math.floor(Date.now() / 1000), quotes }, 200, origin);
}

export default { fetch: (request, env) => handle(request, env) };
