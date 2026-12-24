// 올해 해외주식 실현손익과 기본공제까지 남은 금액 어림 (화면과 떨어진 순수 계산). 화면은 js/render/tax.js.
// 규칙은 국세청 '해외주식과 세금' 안내에서 확인했다(2026-12-24):
// - 그해에 결제된 매도끼리 이익과 손실을 합치고, 국내·해외 합쳐 한 해 250만 원을 한 번 뺀 뒤 22%(지방세 포함)
// - 판 돈은 들어온 날, 산 돈은 나간 날 환율. 수수료·제세금은 뺀다
// - 원칙은 선입선출이고, 증권사가 이동평균으로 계산하면 그것도 된다. 토스증권은 이동평균이라(디지털타임스 2025-04-10) 앱도 이동평균으로 센다
// 앱이 다르게 하는 것: 환율은 거래내역서에 적힌 거래일 환율(결제일 환율과 조금 다름)
import { rebuildPositions, tickerFor } from './trades.js';
import { addDays, tradingDay, prevSession } from './live/markets.js';

export const DEDUCTION = 2500000;
export const TAX_RATE = 0.22;

// 거래내역서의 거래일자는 미국 장 다음 날(한국 날짜)이고, 결제는 그다음 영업일이다.
// 그래서 12월 마지막 거래일자 것은 다음 해로 넘어간다. 예: 거래일자 12/30(미국 12/29) → 12/31 결제 → 올해.
const settleDay = (date) => { let d = addDays(date, 1); while (!tradingDay(d) || d.endsWith('-01-01')) d = addDays(d, 1); return d; };
export const taxYear = (date) => Number(settleDay(date).slice(0, 4));

// 그해 것으로 세는 거래일자의 처음과 끝, 그리고 마지막 날에 해당하는 미국 장 날짜
export function yearSpan(year) {
  let from = `${year}-01-01`;
  while (taxYear(addDays(from, -1)) === year) from = addDays(from, -1);
  let to = `${year}-12-31`;
  while (taxYear(to) !== year || !tradingDay(to)) to = addDays(to, -1);
  return { from, to, us: prevSession(to) };
}

// 올린 파일 기간에서 빠진 곳 (주말만 빠진 것은 빼고)
export function missingDays(periods, from, to) {
  const out = [];
  let at = from;
  for (const [a, b] of [...(periods || []), [addDays(to, 1), addDays(to, 1)]]) {
    if (b < at) continue;
    const end = addDays(a, -1) < to ? addDays(a, -1) : to;
    if (at <= end) {
      let d = at;
      while (d <= end && !tradingDay(d)) d = addDays(d, 1);
      if (d <= end) out.push([at, end]);
    }
    at = addDays(b, 1);
    if (at > to) break;
  }
  return out;
}

// state: 기기 기록, today: 한국 날짜, fx: 환율을 모르는 거래에 쓸 지금 환율
export function taxView(state, { year = 0, today, fx = 0 }) {
  const thisYear = Number(today.slice(0, 4));
  const usd = state.trades.filter((t) => t.currency === 'USD');
  const all = [];
  for (const account of new Set(usd.map((t) => t.account))) {
    const mine = usd.filter((t) => t.account === account);
    const priorAvg = Object.fromEntries(mine.map((t) => [t.isin, state.priorAvg[`${account}:${t.isin}`] || 0]));
    for (const p of rebuildPositions(mine, { priorAvg, fxNow: fx })) {
      for (const s of p.sells) all.push({ ...s, year: taxYear(s.date), account, isin: p.isin, name: p.name, ticker: tickerFor(p.isin, state.isinMap), gap: p.mismatch, split: p.split });
    }
  }
  const years = [...new Set([thisYear, ...all.map((s) => s.year).filter((y) => y <= thisYear), ...Object.keys(state.taxOther).map(Number)])].sort((a, b) => b - a);
  const y = years.includes(year) ? year : thisYear;
  const span = yearSpan(y);
  const sells = all.filter((s) => s.year === y);

  const by = new Map();
  for (const s of sells) {
    const k = `${s.account}:${s.isin}`;
    const r = by.get(k) || by.set(k, { account: s.account, isin: s.isin, ticker: s.ticker, name: s.name, krw: 0, usd: 0, count: 0, guess: false, gap: s.gap, split: s.split }).get(k);
    r.krw += s.krw; r.usd += s.usd; r.count += 1; r.guess = r.guess || s.guess;
  }
  const rows = [...by.values()].sort((a, b) => Math.abs(b.krw) - Math.abs(a.krw));
  const sum = rows.reduce((a, r) => a + r.krw, 0);
  const other = state.taxOther[String(y)];
  const total = sum + (other || 0);

  // 파일이 그해를 다 담았는지: 매매 기록이 있는 계좌마다
  const upto = today < span.to ? today : span.to;
  const cover = [...new Set(usd.map((t) => t.account))].map((account) => {
    const periods = state.periods[account] || [];
    const last = periods.length ? periods[periods.length - 1][1] : '';
    const missing = periods.length ? missingDays(periods, span.from, upto) : [];
    // 오늘 것은 아직 안 나왔을 수 있어, 맨 끝에 빠진 기간은 따로(마지막 거래일까지) 알린다
    const tail = missing.length && missing[missing.length - 1][1] === upto ? missing.pop() : null;
    return { account, known: periods.length > 0, last, missing, tail };
  });
  return {
    year: y, years, thisYear, span, rows, sum, other: other ?? null, total,
    left: DEDUCTION - total, tax: Math.max(0, total - DEDUCTION) * TAX_RATE,
    hasTrades: usd.length > 0, cover,
    // 보유 종목은 있는데 거래내역을 읽지 못하는 계좌(삼성증권 등). 거기서 판 것은 알 수 없다
    outside: [...new Set(state.holdings.map((h) => h.account))].filter((a) => !cover.some((c) => c.account === a)),
    guess: rows.filter((r) => r.guess && !r.gap).map((r) => r.ticker || r.name),
    gap: rows.filter((r) => r.gap).map((r) => r.ticker || r.name),
    split: rows.filter((r) => r.split && !r.gap).map((r) => r.ticker || r.name),
    noFx: sells.filter((s) => s.noFx).length, fx,
    wonTrades: state.trades.some((t) => t.currency === 'KRW'),
  };
}
