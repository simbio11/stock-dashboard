// 포트폴리오 계산 (화면과 떨어진 순수 계산): 평가금액, 오늘 손익, 총 손익, 계좌별 합계, 손절선 근처.
import { dayChangeOf } from './live/hub.js';
import { sessionLabel } from './live/markets.js';
import { stopOf, CASH_LIKE } from './render/stocks.js';

// 브리핑 마스터 테이블에서 종목별 손절가·판정을 꺼낸다
export function briefingLevels(d) {
  const out = {};
  for (const r of (d && d.master_table && d.master_table.rows) || []) {
    out[r.ticker] = {
      stop: stopOf(r), action_type: r.action_type, action: r.action,
      ...(typeof r.val === 'number' ? { val: r.val } : {}),
      ...(typeof r.atr14 === 'number' && typeof r.price === 'number' ? { atr14: r.atr14, close: r.price } : {}),
      ...(r.sector ? { sector: r.sector } : {}),
    };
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

// 현금처럼 쓰는 단기채 ETF는 평단 기준 손절을 걸지 않는다 (목록은 종목 화면과 같이 씀)
export { CASH_LIKE };

// 손절가가 어디서 왔는지 사람이 읽는 말
export function stopWhose(r, short = false) {
  if (r.stopFrom === 'mine') return '내 손절가';
  if (r.stopFrom === 'avg') return short ? `평단 −${r.stopPct}%` : `내 손절가(평단 −${r.stopPct}%)`;
  if (r.stopFrom === 'atr') return short ? `ATR×${r.stopAtr}` : `내 손절가(종가 − ATR14×${r.stopAtr})`;
  if (r.stopFrom === 'briefing') return short ? '브리핑' : '브리핑 손절가';
  return '';
}

const sum = (rows, k) => rows.reduce((a, r) => a + (Number.isFinite(r[k]) ? r[k] : 0), 0);

// day: { open, live, brief } — 지금 정규장인지, 실시간 시세의 거래일, 브리핑 가격의 거래일(뉴욕 날짜).
// 주면 등락을 한 거래일 것끼리만 더하고, 그 날짜 이름(오늘 / 12/11(금))을 pf.dayWord에 붙인다.
// ATR 손절: 브리핑 종가에서 ATR14의 k배 아래. 브리핑에 ATR14가 있는 종목만.
export function atrStop(lv, k) {
  if (!(k > 0) || !lv || !(lv.atr14 > 0) || !(lv.close > 0)) return null;
  const v = Math.round((lv.close - k * lv.atr14) * 100) / 100;
  return v > 0 ? v : null;
}

export function computePortfolio(holdings, quotes, { levels = {}, nearPct = 3, myStopPct = 0, atrMult = 0, day = null, stopPctBy = {} } = {}) {
  const rows = holdings.map((h) => {
    const q = quotes[h.ticker] || null;
    const price = q ? q.price : null;
    const ch = dayChangeOf(q);
    const cost = h.qty * h.avg;
    const value = price ? h.qty * price : cost; // 가격을 모르면 산 값으로 둔다
    const lv = levels[h.ticker] || {};
    // 손절가 순서: 종목마다 내가 적은 값 → 평단 기준 규칙 → ATR 기준 규칙 → 브리핑 손절가
    const cashLike = CASH_LIKE.has(h.ticker);
    const pct = stopPctBy[h.ticker] > 0 ? stopPctBy[h.ticker] : myStopPct; // 계획에 적은 종목별 손절(%)이 먼저
    const avgStop = pct > 0 && h.avg > 0 && !cashLike ? Math.round(h.avg * (1 - pct / 100) * 100) / 100 : null;
    const aStop = !cashLike ? atrStop(lv, atrMult) : null;
    const stop = h.stop || avgStop || aStop || lv.stop || null;
    const stopFrom = h.stop ? 'mine' : avgStop ? 'avg' : aStop ? 'atr' : lv.stop ? 'briefing' : null;
    return {
      ...h,
      price,
      source: q ? q.source : 'none',
      delay: q ? q.delay : 0,
      ts: q ? q.ts : null,
      noPrice: !price,
      cost,
      value,
      pl: value - cost,
      plPct: cost ? ((value - cost) / cost) * 100 : 0,
      dayPl: ch ? h.qty * ch.abs : null,
      dayPct: ch ? ch.pct : null,
      dayBase: ch ? h.qty * ch.prev : null, // 그 전 거래일 종가로 친 금액
      dayDate: ch && ch.date ? ch.date : null, // 등락이 난 거래일(아는 때만)
      daySrc: ch ? (q.source === 'briefing' ? 'brief' : 'live') : null,
      stop,
      stopFrom,
      stopPct: stopFrom === 'avg' ? pct : null,
      stopAtr: stopFrom === 'atr' ? atrMult : null,
      briefStop: lv.stop || null,
      // 손절가에서 팔면 산 값 대비 얼마 (음수면 손실)
      atStop: stop ? h.qty * (stop - h.avg) : null,
      stopState: stopState(price, stop, nearPct),
      action_type: lv.action_type || null,
      weight: 0,
    };
  });
  const dayWord = pickDay(rows, day);
  const total = totals(rows);
  for (const r of rows) r.weight = total.value ? (r.value / total.value) * 100 : 0;
  const byAccount = {};
  for (const r of rows) (byAccount[r.account] = byAccount[r.account] || []).push(r);
  return {
    rows,
    total,
    dayWord,
    byAccount: Object.fromEntries(Object.entries(byAccount).map(([k, rs]) => [k, totals(rs)])),
    alerts: rows.filter((r) => r.stopState),
  };
}

// 등락을 어느 거래일 것으로 셀지 고르고, 다른 날 것은 빼 둔다
function pickDay(rows, day) {
  if (!day) return '오늘';
  const live = rows.some((r) => r.daySrc === 'live');
  // 정규장 중에는 브리핑(전날) 등락을 오늘 것으로 섞지 않는다
  const keep = live ? 'live' : day.open ? null : 'brief';
  for (const r of rows) {
    if (r.daySrc && (r.daySrc !== keep || (r.dayDate && r.dayDate !== day.live))) { r.dayPl = null; r.dayPct = null; }
  }
  const date = keep === 'live' ? day.live : keep === 'brief' ? day.brief : null;
  if (keep === 'live' && day.open) return '오늘';
  return date ? sessionLabel(date) : '오늘';
}

function totals(rows) {
  const value = sum(rows, 'value');
  const cost = sum(rows, 'cost');
  const known = rows.filter((r) => Number.isFinite(r.dayPl));
  const dayPl = known.length ? sum(known, 'dayPl') : null;
  const base = sum(known, 'dayBase');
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
  // 장이 닫혀 있으면 "오늘" 대신 그 등락이 난 거래일을 적는다
  const w = pf.dayWord || '오늘';
  const short = w === '오늘' ? '' : `${w.replace(/\(.\)$/, '')} `;
  const f = {
    'total.usd': { text: usd(t.value) },
    'total.krw': { text: fx ? krw(t.value * fx) : '환율 없음' },
    'total.day': { text: t.dayPl === null ? `${w} 손익 —` : `${w} ${usdSigned(t.dayPl)} (${pct(t.dayPct)})`, cls: t.dayPl === null ? 'flat' : dirOf(t.dayPl) },
    'total.dayShort': { text: t.dayPl === null ? '—' : `${short}${pct(t.dayPct)}`, cls: t.dayPl === null ? 'flat' : dirOf(t.dayPl) },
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
    f[`row.${r.id}.day`] = { text: r.dayPl === null ? `${w} —` : `${w} ${pct(r.dayPct)}`, cls: r.dayPl === null ? 'flat' : dirOf(r.dayPl) };
    f[`row.${r.id}.weight`] = { text: `${r.weight.toFixed(1)}%` };
  }
  return f;
}
