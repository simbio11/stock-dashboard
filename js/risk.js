// 포트폴리오 위험 요약 (순수 계산): 레버리지까지 친 실제 노출, 묶음별 쏠림, 시장 하락 시나리오, 손절가까지 남은 손실.
// 값은 모두 어림이다. 베타는 브리핑 베타 매트릭스(S&P +1% → 종목 등락)를 쓰고, 없으면 레버리지 배수로 어림한다.
import { CASH_LIKE } from './portfolio.js';

// 레버리지·인버스 ETF 배수 (기초지수 대비)
export const LEVERAGE = {
  QLD: 2, TQQQ: 3, SSO: 2, UPRO: 3, SPXL: 3, SOXL: 3, TECL: 3, USD: 2, ROM: 2, NVDL: 2, NVDU: 2, TSLL: 2, FNGU: 3, UDOW: 3, TNA: 3, URTY: 3,
  SQQQ: -3, QID: -2, PSQ: -1, SH: -1, SDS: -2, SPXU: -3, SOXS: -3,
};

// 묶음: 먼저 이 표, 없으면 브리핑 테마 덱, 그래도 없으면 '기타'
const GROUPS = [
  ['나스닥100', ['QQQ', 'QQQM', 'QLD', 'TQQQ', 'SQQQ', 'QID', 'PSQ', 'ONEQ']],
  ['S&P 500', ['SPY', 'VOO', 'IVV', 'SPLG', 'SSO', 'UPRO', 'SPXL', 'SH', 'SDS', 'SPXU']],
  ['반도체·AI', ['NVDA', 'AVGO', 'MU', 'AMD', 'TSM', 'SOXX', 'SMH', 'SOXL', 'SOXS', 'INTC', 'QCOM', 'ARM', 'MRVL', 'ASML', 'NVDL', 'NVDU', 'USD', 'PLTR', 'SMCI', 'AMAT', 'LRCX', 'KLAC']],
  ['빅테크', ['AAPL', 'MSFT', 'META', 'AMZN', 'GOOGL', 'GOOG', 'NFLX', 'TSLA', 'TSLL', 'FNGU', 'TECL']],
  ['단기채·현금', [...CASH_LIKE]],
];
// 나스닥·반도체·빅테크는 서로 겹치는 종목이 많아 함께 본다
export const TECH_GROUPS = new Set(['나스닥100', '반도체·AI', '빅테크']);

export function groupOf(ticker, d = null) {
  for (const [name, list] of GROUPS) if (list.includes(ticker)) return name;
  // 브리핑 종목표에 섹터가 적혀 있으면 그 섹터로
  const mr = d && d.master_table && (d.master_table.rows || []).find((r) => r.ticker === ticker);
  if (mr && mr.sector) return mr.sector;
  const th = d && (d.themes || []).find((t) => (t.stocks || []).some((s) => s.ticker === ticker));
  return th ? th.name : '기타';
}

const pctNum = (v) => {
  const t = String(v ?? '').replace(/[−–]/g, '-').replace(/[^\d.+-]/g, '');
  if (!/\d/.test(t)) return null; // "—" 같은 빈 칸은 0이 아니라 없음
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

// 브리핑 베타 매트릭스: 기준 지수와 종목별 베타.
// 옛 모양은 S&P +1%일 때 종목 등락(%), 12/14부터는 QQQ 기준 β 열(basis: 'QQQ').
export function marketBetas(d) {
  const out = {};
  const b = d && d.beta;
  if (!b || !Array.isArray(b.rows)) return { basis: 'SPX', betas: out };
  const cols = b.columns || [];
  const qqq = b.basis === 'QQQ';
  const i = qqq ? Math.max(0, cols.findIndex((c) => /^β$|베타/.test(c))) : Math.max(0, cols.findIndex((c) => /S&P|SPY|SPX/.test(c)));
  for (const r of b.rows) {
    const v = pctNum(r.values && r.values[i]);
    if (v !== null) out[r.ticker] = v;
  }
  if (qqq && out.QQQ === undefined) out.QQQ = 1; // 기준 지수 자신
  return { basis: qqq ? 'QQQ' : 'SPX', betas: out };
}
export const spxBetas = (d) => { const m = marketBetas(d); return m.basis === 'SPX' ? m.betas : {}; };
export const BASIS_NAME = { SPX: 'S&P', QQQ: '나스닥100' };

export const LIMITS = { single: 25, group: 40, tech: 60, lev: 1.3 };

export function riskSummary(pf, d = null, { scenarios = [-10, -20], limits = LIMITS } = {}) {
  const rows = pf.rows;
  const total = pf.total.value;
  if (!rows.length || !(total > 0)) return null;
  const { basis, betas } = marketBetas(d);
  const cash = rows.filter((r) => CASH_LIKE.has(r.ticker)).reduce((a, r) => a + r.value, 0);
  const risky = total - cash;

  // 레버리지까지 친 노출
  let exposure = 0;
  const levRows = [];
  for (const r of rows) {
    if (CASH_LIKE.has(r.ticker)) continue;
    const lev = LEVERAGE[r.ticker] || 1;
    exposure += r.value * lev;
    if (lev !== 1) levRows.push({ ticker: r.ticker, lev, value: r.value });
  }

  // 묶음별
  const g = {};
  for (const r of rows) {
    const name = groupOf(r.ticker, d);
    const x = (g[name] = g[name] || { name, value: 0, exposure: 0, tickers: [] });
    x.value += r.value;
    x.exposure += CASH_LIKE.has(r.ticker) ? 0 : r.value * (LEVERAGE[r.ticker] || 1);
    if (!x.tickers.includes(r.ticker)) x.tickers.push(r.ticker);
  }
  const groups = Object.values(g).map((x) => ({ ...x, pct: (x.value / total) * 100 })).sort((a, b) => b.value - a.value);
  const tech = groups.filter((x) => TECH_GROUPS.has(x.name));
  const techValue = tech.reduce((a, x) => a + x.value, 0);
  const techExposure = tech.reduce((a, x) => a + x.exposure, 0);

  // 종목별(같은 티커는 계좌가 달라도 합친다)
  const byT = {};
  for (const r of rows) byT[r.ticker] = (byT[r.ticker] || 0) + r.value;
  const top = Object.entries(byT).map(([ticker, value]) => ({ ticker, value, pct: (value / total) * 100 })).sort((a, b) => b.value - a.value);

  // 기준 지수(S&P 또는 나스닥100)가 n% 움직이면
  const estimated = [];
  const betaOf = (t) => {
    if (CASH_LIKE.has(t)) return 0;
    if (betas[t] !== undefined) return betas[t];
    if (!estimated.includes(t)) estimated.push(t);
    return LEVERAGE[t] || 1;
  };
  const scen = scenarios.map((s) => {
    const amount = rows.reduce((a, r) => a + r.value * betaOf(r.ticker) * (s / 100), 0);
    return { spx: s, move: s, basis, amount, pct: (amount / total) * 100 };
  });

  // 지금 가격에서 손절가까지 다 내려가면 (이미 아래인 종목은 0)
  let toStop = 0;
  let stopCount = 0;
  const noStop = [];
  for (const r of rows) {
    if (CASH_LIKE.has(r.ticker)) continue;
    if (!r.stop || !r.price) { if (!r.stop) noStop.push(r.ticker); continue; }
    stopCount += 1;
    if (r.price > r.stop) toStop += r.qty * (r.price - r.stop);
  }
  const stopFromBrief = rows.some((r) => r.stopFrom === 'briefing');

  const warnings = [];
  if (top[0] && top[0].pct > limits.single && !CASH_LIKE.has(top[0].ticker)) warnings.push({ key: 'single', text: `${top[0].ticker} 한 종목이 계좌의 ${top[0].pct.toFixed(1)}%예요.` });
  if (risky > 0 && techValue / total * 100 > limits.tech) warnings.push({ key: 'tech', text: `나스닥·반도체·빅테크가 계좌의 ${(techValue / total * 100).toFixed(1)}%예요. 서로 같이 움직이는 종목들이에요.` });
  else {
    const big = groups.find((x) => x.name !== '단기채·현금' && x.pct > limits.group);
    if (big) warnings.push({ key: 'group', text: `${big.name} 묶음이 계좌의 ${big.pct.toFixed(1)}%예요.` });
  }
  if (risky > 0 && exposure / risky > limits.lev) warnings.push({ key: 'lev', text: `레버리지 ETF 때문에 실제 주식 노출이 투자금의 ${(exposure / risky).toFixed(2)}배예요.` });

  return {
    total, cash, risky, exposure, exposurePct: (exposure / total) * 100, levRows,
    groups, techValue, techExposure, techPct: (techValue / total) * 100, top,
    scenarios: scen, basis, estimated, toStop, stopCount, noStop, stopFromBrief, warnings,
  };
}
