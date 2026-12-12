// 포트폴리오 계산 (화면과 떨어진 순수 계산): 평가금액, 오늘 손익, 총 손익, 계좌별 합계, 손절선 근처.
import { changeOf } from './live/hub.js';
import { stopOf } from './render/stocks.js';

// 브리핑 마스터 테이블에서 종목별 손절가·판정을 꺼낸다
export function briefingLevels(d) {
  const out = {};
  for (const r of (d && d.master_table && d.master_table.rows) || []) {
    out[r.ticker] = { stop: stopOf(r), action_type: r.action_type, action: r.action };
  }
  return out;
}

// 손절선 상태: 아래면 below, 위로 nearPct% 안이면 near
export function stopState(price, stop, nearPct = 3) {
  if (!(price > 0) || !(stop > 0)) return null;
  if (price <= stop) return 'below';
  if ((price - stop) / stop * 100 <= nearPct) return 'near';
  return null;
}

export function usdKrw(quotes, settings = {}, d = null) {
  const live = quotes['KRW=X'];
  if (live && live.price > 0) return { rate: live.price, source: 'live' };
  if (settings.usdkrw > 0) return { rate: settings.usdkrw, source: 'manual' };
  const row = d && (d.indicators || []).find((i) => i.name === '달러/원');
  const n = row ? Number(String(row.price).replace(/,/g, '')) : NaN;
  return Number.isFinite(n) && n > 0 ? { rate: n, source: 'briefing' } : { rate: 0, source: 'none' };
}

const sum = (rows, k) => rows.reduce((a, r) => a + (Number.isFinite(r[k]) ? r[k] : 0), 0);

export function computePortfolio(holdings, quotes, { levels = {}, nearPct = 3 } = {}) {
  const rows = holdings.map((h) => {
    const q = quotes[h.ticker] || null;
    const price = q ? q.price : null;
    const ch = changeOf(q);
    const cost = h.qty * h.avg;
    const value = price ? h.qty * price : cost; // 가격을 모르면 산 값으로 둔다
    const lv = levels[h.ticker] || {};
    const stop = h.stop || lv.stop || null;
    return {
      ...h,
      price,
      source: q ? q.source : 'none',
      delay: q ? q.delay : 0,
      noPrice: !price,
      cost,
      value,
      pl: value - cost,
      plPct: cost ? ((value - cost) / cost) * 100 : 0,
      dayPl: ch ? h.qty * ch.abs : null,
      dayPct: ch ? ch.pct : null,
      stop,
      stopFrom: h.stop ? 'mine' : lv.stop ? 'briefing' : null,
      stopState: stopState(price, stop, nearPct),
      action_type: lv.action_type || null,
      weight: 0,
    };
  });
  const total = totals(rows);
  for (const r of rows) r.weight = total.value ? (r.value / total.value) * 100 : 0;
  const byAccount = {};
  for (const r of rows) (byAccount[r.account] = byAccount[r.account] || []).push(r);
  return {
    rows,
    total,
    byAccount: Object.fromEntries(Object.entries(byAccount).map(([k, rs]) => [k, totals(rs)])),
    alerts: rows.filter((r) => r.stopState),
  };
}

function totals(rows) {
  const value = sum(rows, 'value');
  const cost = sum(rows, 'cost');
  const known = rows.filter((r) => Number.isFinite(r.dayPl));
  const dayPl = known.length ? sum(known, 'dayPl') : null;
  const base = known.reduce((a, r) => a + (r.value - r.dayPl), 0);
  return {
    value, cost, pl: value - cost, plPct: cost ? ((value - cost) / cost) * 100 : 0,
    dayPl, dayPct: dayPl !== null && base ? (dayPl / base) * 100 : null,
    count: rows.length, missing: rows.filter((r) => r.noPrice).length,
  };
}

// 숫자 모양
const MINUS = '−';
export const signed = (n, digits = 2) => (n > 0 ? '+' : n < 0 ? MINUS : '') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const usd = (n, digits = 2) => (n < 0 ? MINUS : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const usdSigned = (n) => (n > 0 ? '+' : n < 0 ? MINUS : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = (n) => (n === null || !Number.isFinite(n) ? '—' : `${signed(n)}%`);
export function krw(n) {
  if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  const s = n < 0 ? MINUS : '';
  if (a >= 1e8) return `${s}${(a / 1e8).toFixed(2)}억 원`;
  if (a >= 1e4) return `${s}${Math.round(a / 1e4).toLocaleString('ko-KR')}만 원`;
  return `${s}${Math.round(a).toLocaleString('ko-KR')}원`;
}
export const dirOf = (n) => (n > 0 ? 'up' : n < 0 ? 'down' : 'flat');

// 화면의 숫자 칸 이름 → 글자·색. 처음 그릴 때와 실시간으로 바꿀 때 같은 함수를 쓴다.
export function pfFields(pf, fx = 0) {
  const t = pf.total;
  const f = {
    'total.usd': { text: usd(t.value) },
    'total.krw': { text: fx ? krw(t.value * fx) : '환율 없음' },
    'total.day': { text: t.dayPl === null ? '오늘 손익 —' : `오늘 ${usdSigned(t.dayPl)} (${pct(t.dayPct)})`, cls: t.dayPl === null ? 'flat' : dirOf(t.dayPl) },
    'total.dayShort': { text: t.dayPl === null ? '—' : pct(t.dayPct), cls: t.dayPl === null ? 'flat' : dirOf(t.dayPl) },
    'total.pl': { text: `${usdSigned(t.pl)} (${pct(t.plPct)})`, cls: dirOf(t.pl) },
  };
  for (const [acc, a] of Object.entries(pf.byAccount)) {
    f[`acc.${acc}`] = { text: usd(a.value, 0) };
    f[`acc.${acc}.day`] = { text: a.dayPl === null ? '—' : pct(a.dayPct), cls: a.dayPl === null ? 'flat' : dirOf(a.dayPl) };
  }
  for (const r of pf.rows) {
    f[`row.${r.id}.price`] = { text: r.price ? usd(r.price) : '현재가 —' };
    f[`row.${r.id}.value`] = { text: usd(r.value) };
    f[`row.${r.id}.pl`] = r.noPrice ? { text: '산 값으로 셈', cls: 'flat' } : { text: `${usdSigned(r.pl)} (${pct(r.plPct)})`, cls: dirOf(r.pl) };
    f[`row.${r.id}.day`] = { text: r.dayPl === null ? '오늘 —' : `오늘 ${pct(r.dayPct)}`, cls: r.dayPl === null ? 'flat' : dirOf(r.dayPl) };
    f[`row.${r.id}.weight`] = { text: `${r.weight.toFixed(1)}%` };
  }
  return f;
}
