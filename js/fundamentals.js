// 종목 기업 지표(PER·PBR·배당 등): Finnhub 무료 "Basic Financials"(/stock/metric)를 이 기기에서 바로 받는다.
// 키는 설정에 넣은 비오님 키를 쓰고, 받은 값은 이 기기에만 12시간 담아 둔다(무료 한도 분당 약 60회).
import { esc, icon } from './format.js';
import { card } from './render/parts.js';

export const FUND_TTL_MS = 12 * 3600e3;
export const FUND_CACHE_KEY = 'sd.fund.v1';

// 보여 줄 순서. from 은 Finnhub 응답의 metric 키 후보(앞에 있는 것 먼저).
export const FUND_FIELDS = [
  { key: 'pe', label: 'PER', hint: '최근 12개월 이익 기준', from: ['peTTM', 'peBasicExclExtraTTM', 'peExclExtraTTM', 'peNormalizedAnnual'], fmt: 'x' },
  { key: 'peFwd', label: '선행 PER', hint: '내년 예상 이익 기준', from: ['forwardPE', 'peForward', 'forwardPeRatio'], fmt: 'x' },
  { key: 'pb', label: 'PBR', hint: '순자산 대비', from: ['pbQuarterly', 'pbAnnual'], fmt: 'x' },
  { key: 'ps', label: 'PSR', hint: '매출 대비', from: ['psTTM', 'psAnnual'], fmt: 'x' },
  { key: 'eps', label: 'EPS', hint: '최근 12개월 주당 이익', from: ['epsTTM', 'epsBasicExclExtraItemsTTM', 'epsExclExtraItemsTTM'], fmt: 'usd' },
  { key: 'div', label: '배당수익률', hint: '연간 예상', from: ['dividendYieldIndicatedAnnual', 'currentDividendYieldTTM'], fmt: 'pct' },
  { key: 'cap', label: '시가총액', from: ['marketCapitalization'], fmt: 'cap' },
  { key: 'roe', label: 'ROE', hint: '최근 12개월', from: ['roeTTM', 'roeRfy'], fmt: 'pct' },
  { key: 'margin', label: '순이익률', hint: '최근 12개월', from: ['netProfitMarginTTM', 'netProfitMarginAnnual'], fmt: 'pct' },
  { key: 'growth', label: '매출 성장', hint: '1년 전 대비', from: ['revenueGrowthTTMYoy', 'revenueGrowthQuarterlyYoy'], fmt: 'pct' },
  { key: 'hi', label: '52주 최고', from: ['52WeekHigh'], fmt: 'usd' },
  { key: 'lo', label: '52주 최저', from: ['52WeekLow'], fmt: 'usd' },
];

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Finnhub metric 객체 → 앱이 쓰는 값만 { pe: 31.2, ... }
export function pickFundamentals(metric) {
  const out = {};
  if (!metric || typeof metric !== 'object') return out;
  for (const f of FUND_FIELDS) {
    const k = f.from.find((x) => isNum(metric[x]));
    if (k) out[f.key] = metric[k];
  }
  return out;
}

const two = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: n >= 100 ? 0 : 1 });

// 시가총액은 Finnhub가 백만 달러 단위로 준다 (1억 달러 = 100)
export function fmtCap(millions) {
  if (!isNum(millions) || millions <= 0) return '—';
  if (millions >= 1e6) return `${(millions / 1e6).toFixed(2)}조 달러`;
  if (millions >= 100) return `${Math.round(millions / 100).toLocaleString('en-US')}억 달러`;
  return `${Math.round(millions * 100).toLocaleString('en-US')}만 달러`;
}

export function fmtFund(f, v) {
  if (!isNum(v)) return '—';
  if (f.fmt === 'x') return v <= 0 && (f.key === 'pe' || f.key === 'peFwd') ? '적자' : `${two(v)}배`;
  if (f.fmt === 'pct') return `${v > 0 && f.key === 'growth' ? '+' : ''}${v.toFixed(1)}%`;
  if (f.fmt === 'usd') return `$${two(v)}`;
  if (f.fmt === 'cap') return fmtCap(v);
  return String(v);
}

// 52주 범위 안에서 지금 가격 위치(0=최저, 100=최고)
export function rangePos(price, lo, hi) {
  if (!isNum(price) || !isNum(lo) || !isNum(hi) || hi <= lo) return null;
  return Math.max(0, Math.min(100, ((price - lo) / (hi - lo)) * 100));
}

function readCache(storage) {
  try { return JSON.parse((storage && storage.getItem(FUND_CACHE_KEY)) || '{}') || {}; } catch (e) { return {}; }
}
function writeCache(storage, all) {
  try { if (storage) storage.setItem(FUND_CACHE_KEY, JSON.stringify(all)); } catch (e) { /* 저장 못 하면 다음에 다시 받음 */ }
}

// { status: 'ok'|'empty'|'nokey'|'badkey'|'limit'|'error', data, at, cached }
export async function loadFundamentals(ticker, { key = '', fetchFn = globalThis.fetch, storage = null, now = Date.now() } = {}) {
  const sym = String(ticker || '').toUpperCase();
  if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(sym)) return { status: 'error' };
  const all = readCache(storage);
  const hit = all[sym];
  if (hit && now - hit.at < FUND_TTL_MS) return { status: Object.keys(hit.data || {}).length ? 'ok' : 'empty', data: hit.data || {}, at: hit.at, cached: true };
  if (!key) return { status: 'nokey' };
  let res;
  try {
    res = await fetchFn(`https://finnhub.io/api/v1/stock/metric?symbol=${encodeURIComponent(sym)}&metric=all&token=${encodeURIComponent(key)}`);
  } catch (e) {
    return hit ? { status: 'ok', data: hit.data, at: hit.at, cached: true, stale: true } : { status: 'error' };
  }
  if (res.status === 401 || res.status === 403) return { status: 'badkey' };
  if (res.status === 429) return hit ? { status: 'ok', data: hit.data, at: hit.at, cached: true, stale: true } : { status: 'limit' };
  if (!res.ok) return { status: 'error' };
  let body;
  try { body = await res.json(); } catch (e) { return { status: 'error' }; }
  const data = pickFundamentals(body && body.metric);
  all[sym] = { at: now, data };
  // 오래된 것은 버려 기기 저장소를 작게 유지
  for (const [k, v] of Object.entries(all)) if (!v || now - v.at > 7 * 24 * 3600e3) delete all[k];
  writeCache(storage, all);
  return { status: Object.keys(data).length ? 'ok' : 'empty', data, at: now, cached: false };
}

// 받아 둔 52주 고점 {티커: 값} (분할매수 계획의 하락 기준에 쓴다)
export function fundHighs(storage) {
  const out = {};
  for (const [k, v] of Object.entries(readCache(storage))) if (v && v.data && v.data.hi > 0) out[k] = v.data.hi;
  return out;
}

// 예시 화면용 가짜 숫자 (실제 값 아님)
export function demoFundamentals() {
  return { status: 'ok', demo: true, at: 0, data: { pe: 28.4, peFwd: 24.1, pb: 9.2, ps: 7.6, eps: 4.12, div: 0.8, cap: 1250000, roe: 32.5, margin: 24.3, growth: 11.2, hi: 150, lo: 90 } };
}

const STATUS_TEXT = {
  nokey: '설정 &gt; 실시간 시세에 Finnhub 키를 넣으면 PER·배당 같은 기업 지표가 보여요.',
  badkey: 'Finnhub 키가 맞지 않거나 이 지표를 받을 수 없는 키예요. 설정에서 키를 확인해 주세요.',
  limit: 'Finnhub 무료 한도(분당 약 60회)에 걸렸어요. 1분 뒤 다시 열어 주세요.',
  error: '기업 지표를 받지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.',
  empty: 'Finnhub에 이 종목 기업 지표가 없어요. ETF·지수형은 PER 같은 값이 보통 없어요.',
};

// 종목 상세의 "기업 지표" 카드. r 은 브리핑 종목표 줄(가격·52주 위치 계산에 씀)
export function fundCard(ticker, result, price = null) {
  const wrap = (body) => `<div data-fund="${esc(ticker)}"${isNum(price) ? ` data-price="${price}"` : ''}>${card('기업 지표', body, { icon: 'layers', sub: 'Finnhub', cls: 'fund-card' })}</div>`;
  if (!result || result.status === 'loading') return wrap('<p class="small muted fund-loading">기업 지표를 불러오는 중이에요…</p>');
  if (result.status !== 'ok') {
    const link = result.status === 'nokey' || result.status === 'badkey' ? `<a class="more-link small-link" href="#/settings">설정 열기${icon('chev-r')}</a>` : '';
    return wrap(`<p class="small muted">${STATUS_TEXT[result.status] || STATUS_TEXT.error}</p>${link}`);
  }
  const d = result.data || {};
  const cells = FUND_FIELDS.filter((f) => f.key !== 'hi' && f.key !== 'lo' && isNum(d[f.key]))
    .map((f) => `<div class="dstat"><span>${esc(f.label)}${f.hint ? ` <small>${esc(f.hint)}</small>` : ''}</span><b class="${f.key === 'growth' ? (d[f.key] > 0 ? 'up' : d[f.key] < 0 ? 'down' : '') : ''}">${esc(fmtFund(f, d[f.key]))}</b></div>`).join('');
  const pos = rangePos(price, d.lo, d.hi);
  const range = isNum(d.hi) && isNum(d.lo) ? `<div class="fund-range">
      <div class="fr-row small"><span>52주 최저 ${esc(fmtFund(FUND_FIELDS.find((f) => f.key === 'lo'), d.lo))}</span><span>최고 ${esc(fmtFund(FUND_FIELDS.find((f) => f.key === 'hi'), d.hi))}</span></div>
      ${pos === null ? '' : `<div class="fr-bar" role="img" aria-label="52주 범위의 ${Math.round(pos)}% 위치"><i style="left:${pos.toFixed(1)}%"></i></div>
      <p class="small muted">지금 가격은 52주 범위의 ${Math.round(pos)}% 위치예요${pos >= 90 ? ' (최고가 근처)' : pos <= 10 ? ' (최저가 근처)' : ''}.</p>`}
    </div>` : '';
  const when = result.demo ? '예시 화면이라 가짜 숫자예요.'
    : `Finnhub 기준${result.at ? ` · ${new Date(result.at + 9 * 3600e3).toISOString().slice(5, 16).replace('-', '/').replace('T', ' ')} 받음` : ''}${result.stale ? ' · 새로 받지 못해 전에 받은 값' : ''}. 투자 판단의 참고용이에요.`;
  return wrap(`${cells ? `<div class="dstats fund-grid">${cells}</div>` : ''}${range}<p class="small muted">${esc(when)}</p>`);
}

// 화면에 "기업 지표" 자리가 있으면 받아서 채운다. 다른 화면으로 넘어갔으면 건드리지 않는다.
export async function hydrateFund(el, load) {
  const box = el && el.querySelector && el.querySelector('[data-fund]');
  if (!box) return false;
  const ticker = box.dataset.fund;
  const price = Number(box.dataset.price);
  const result = await load(ticker);
  if (!box.isConnected && box.isConnected !== undefined) return false;
  box.outerHTML = fundCard(ticker, result, Number.isFinite(price) && price > 0 ? price : null);
  return true;
}
