// 브리핑 밖 종목 찾기. 키 없이도 아는 이름(한글 사전·브리핑)에서 찾고,
// Finnhub 키가 있으면 미국 상장 종목 전체에서 찾는다 (무료 /search).
import { KO_NAMES, savedNames } from './names.js';
import { readKey, writeKey } from './keep.js';

export const NAMES_KEY = 'sd.names';
const SYM = /^[A-Z][A-Z0-9.\-]{0,9}$/;

// 사용자가 친 글자를 티커 모양으로 (BRK.B, BRK-B 같은 것도 허용)
export function normSymbol(s) {
  const t = String(s || '').trim().toUpperCase().replace(/\s+/g, '');
  return SYM.test(t) ? t : '';
}

// 이 기기에 저장해 둔 종목 이름 {티커: 이름}
const namesKey = (storage) => readKey(storage || { getItem: () => null }, NAMES_KEY, (o) => { if (!o || typeof o !== 'object') throw new Error('이름 목록이 아니에요.'); return o; });
export const readNames = (storage) => namesKey(storage).value || {};
export function saveName(storage, symbol, name) {
  const sym = normSymbol(symbol);
  const n = String(name || '').trim().slice(0, 60);
  const was = namesKey(storage);
  const all = was.value || {};
  if (!sym || !n || n.toUpperCase() === sym) return all;
  all[sym] = n;
  try { if (storage) writeKey(storage, NAMES_KEY, all, was); } catch (e) { /* 저장 못 해도 티커로 보임 */ }
  return all;
}

// Finnhub 회사명은 대문자라 읽기 좋게 (NVIDIA CORP → Nvidia Corp)
export function tidyName(s) {
  const t = String(s || '').trim();
  if (!t || t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\b(Etf|Inc|Corp|Co|Ltd|Plc|Adr|Nv|Sa|Ag|Spdr|Ishares)\b/g, (m) => ({ Etf: 'ETF', Adr: 'ADR', Nv: 'NV', Sa: 'SA', Ag: 'AG', Spdr: 'SPDR', Ishares: 'iShares' }[m] || m));
}

const TYPE_KO = { 'Common Stock': '주식', ETP: 'ETF', ETF: 'ETF', ADR: 'ADR', REIT: '리츠', 'Closed-End Fund': '펀드' };

// 아는 이름에서 찾기 (키 없이도 됨)
export function localSearch(q, extra = {}) {
  const w = String(q || '').trim().toLowerCase();
  if (!w) return [];
  const pool = { ...savedNames(), ...extra, ...KO_NAMES };
  const out = [];
  for (const [sym, name] of Object.entries(pool)) {
    if (!SYM.test(sym)) continue;
    const s = sym.toLowerCase();
    const score = s === w ? 0 : s.startsWith(w) ? 1 : String(name).toLowerCase().includes(w) ? 2 : -1;
    if (score >= 0) out.push({ symbol: sym, name, score });
  }
  return out.sort((a, b) => a.score - b.score || a.symbol.localeCompare(b.symbol)).slice(0, 8).map(({ symbol, name }) => ({ symbol, name, type: '' }));
}

// { status: 'ok'|'nokey'|'badkey'|'limit'|'error', items: [{symbol,name,type}] }
export async function searchSymbols(q, { key = '', fetchFn = globalThis.fetch, extra = {}, cache = null } = {}) {
  const query = String(q || '').trim().slice(0, 40);
  const local = localSearch(query, extra);
  const exact = normSymbol(query);
  const merge = (more) => {
    const seen = new Set();
    const all = [...local, ...more];
    // 친 글자가 티커 모양이면 맨 앞에 "그대로 넣기"
    if (exact && !all.some((x) => x.symbol === exact)) all.unshift({ symbol: exact, name: '', type: '', typed: true });
    return all.filter((x) => (seen.has(x.symbol) ? false : seen.add(x.symbol))).slice(0, 12);
  };
  if (!query) return { status: 'ok', items: [] };
  if (!key) return { status: 'nokey', items: merge([]) };
  const ck = query.toLowerCase();
  if (cache && cache.has(ck)) return { status: 'ok', items: merge(cache.get(ck)) };
  let res;
  try {
    res = await fetchFn(`https://finnhub.io/api/v1/search?q=${encodeURIComponent(query)}&exchange=US&token=${encodeURIComponent(key)}`);
  } catch (e) { return { status: 'error', items: merge([]) }; }
  if (res.status === 401 || res.status === 403) return { status: 'badkey', items: merge([]) };
  if (res.status === 429) return { status: 'limit', items: merge([]) };
  if (!res.ok) return { status: 'error', items: merge([]) };
  let body;
  try { body = await res.json(); } catch (e) { return { status: 'error', items: merge([]) }; }
  const found = ((body && body.result) || [])
    .filter((x) => x && SYM.test(String(x.symbol || '')) && String(x.symbol) === String(x.displaySymbol || x.symbol))
    .map((x) => ({ symbol: x.symbol, name: KO_NAMES[x.symbol] || tidyName(x.description), type: TYPE_KO[x.type] || '' }));
  if (cache) cache.set(ck, found);
  return { status: 'ok', items: merge(found) };
}
