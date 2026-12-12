// 브리핑 점검 (순수 계산): 같은 브리핑 안에서 표끼리 엇갈리는 곳, 갱신 안 된 가격, 새어 나온 내부 파일 이름.
// 브리핑을 고치는 쪽이 바로잡을 곳이고, 앱은 안전장치로 알려만 준다.
import { stopOf } from './render/stocks.js';

const AVOID = /신규[^.。,]{0,8}보류|매수[^.。,]{0,4}(보류|금지)|물타기[^.。,]{0,8}(금지|보류)|전면\s*보류/;
const BUY = /분할\s*매수\s*가능|지금\s*매수\s*가능|매수\s*가능/;
const FILE = /\b[\w-]+\.(?:json|py|csv|md|txt|ya?ml)\b/g;

const num = (v) => {
  const n = Number(String(v ?? '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/)?.[0]);
  return Number.isFinite(n) ? n : null;
};
const valIn = (text) => {
  const m = String(text || '').match(/VAL\s*([\d,]+(?:\.\d+)?)/);
  return m ? Number(m[1].replace(/,/g, '')) : null;
};
const gap = (a, b) => Math.abs(a - b) / b * 100;

// 종목마다 각 표가 뭐라고 하는지
export function tickerViews(d) {
  const v = {};
  const at = (t) => (v[t] = v[t] || { ticker: t, says: [], prices: [], vals: [] });
  for (const r of (d.master_table && d.master_table.rows) || []) {
    const x = at(r.ticker);
    x.master = r;
    const act = String(r.action || '');
    x.says.push({ from: '종목표', kind: r.action_type === 'alert' || AVOID.test(act) ? 'avoid' : r.action_type === 'take_profit' ? 'tp' : BUY.test(act) ? 'buy' : 'other', text: act });
    if (typeof r.price === 'number') x.prices.push({ from: '종목표', price: r.price });
    const val = valIn(act);
    if (val) x.vals.push({ from: '종목표', val });
  }
  for (const r of (d.pullback_candidates && d.pullback_candidates.rows) || []) {
    const x = at(r.ticker);
    const verdict = String(r.verdict || '');
    x.says.push({ from: '눌림 표', kind: BUY.test(verdict) && !AVOID.test(verdict) ? 'buy' : AVOID.test(verdict) ? 'avoid' : 'other', text: verdict });
    if (typeof r.price === 'number') x.prices.push({ from: '눌림 표', price: r.price });
    if (typeof r.val === 'number') x.vals.push({ from: '눌림 표', val: r.val });
  }
  for (const t of d.themes || []) {
    for (const s of t.stocks || []) {
      const x = at(s.ticker);
      const verdict = String(s.verdict || '');
      x.says.push({ from: `테마 덱(${t.name})`, kind: AVOID.test(verdict) ? 'avoid' : BUY.test(verdict) ? 'buy' : 'other', text: verdict });
      const p = num(s.stats);
      if (p) x.prices.push({ from: '테마 덱', price: p });
    }
  }
  return v;
}

export function briefingChecks(d, prev = null) {
  if (!d) return [];
  const out = [];
  const views = tickerViews(d);
  for (const x of Object.values(views)) {
    const buy = x.says.filter((s) => s.kind === 'buy');
    const avoid = x.says.filter((s) => s.kind === 'avoid');
    if (buy.length && avoid.length) {
      out.push({ key: `buy-avoid-${x.ticker}`, level: 'warn', ticker: x.ticker, kind: 'verdict',
        text: `${x.ticker}: ${[...new Set(buy.map((s) => s.from))].join('·')}는 매수 가능, ${[...new Set(avoid.map((s) => s.from))].join('·')}는 신규 보류라고 해요.` });
    }
    // VAL 값이 표마다 다르면
    const vals = x.vals;
    if (vals.length >= 2) {
      const lo = Math.min(...vals.map((a) => a.val));
      const hi = Math.max(...vals.map((a) => a.val));
      if (gap(hi, lo) > 2) out.push({ key: `val-${x.ticker}`, level: 'warn', ticker: x.ticker, kind: 'val', text: `${x.ticker}: VAL이 표마다 달라요(${vals.map((a) => `${a.from} ${a.val.toLocaleString('en-US')}`).join(' · ')}).` });
    }
    // 가격이 표마다 다르면 (1% 넘게)
    const ps = x.prices;
    if (ps.length >= 2) {
      const lo = Math.min(...ps.map((a) => a.price));
      const hi = Math.max(...ps.map((a) => a.price));
      if (gap(hi, lo) > 1) out.push({ key: `price-${x.ticker}`, level: 'info', ticker: x.ticker, kind: 'price', text: `${x.ticker}: 가격이 표마다 달라요(${[...new Map(ps.map((a) => [a.from, a])).values()].map((a) => `${a.from} ${a.price.toLocaleString('en-US')}`).join(' · ')}).` });
    }
    // 손절가 아래인데 익절·보유로 봄
    const r = x.master;
    const stop = r ? stopOf(r) : null;
    if (r && stop && typeof r.price === 'number' && r.price < stop && r.action_type === 'take_profit') {
      out.push({ key: `stop-tp-${x.ticker}`, level: 'warn', ticker: x.ticker, kind: 'stop', text: `${x.ticker}: 가격 ${r.price}이 손절가 ${stop} 아래인데 종목표는 익절 검토라고 해요.` });
    }
  }
  // 체온계와 게이트
  const th = d.thermometer && d.thermometer.signal;
  const gate = d.regime && d.regime.gate;
  if (th === 'red' && gate && (gate.signal === 'green' || gate.signal === 'yellow')) {
    out.push({ key: 'thermo-gate', level: 'warn', kind: 'regime', text: `체온계는 ${d.thermometer.label || '빨강'}인데 위험 게이트는 ${gate.label || gate.signal}예요. 어느 쪽을 따를지 브리핑에 한 줄로 정해 두면 좋아요.` });
  }
  // 직전 브리핑과 가격이 똑같은 종목
  if (prev && prev.date !== d.date) {
    const pm = Object.fromEntries(((prev.master_table && prev.master_table.rows) || []).map((r) => [r.ticker, r.price]));
    const same = ((d.master_table && d.master_table.rows) || []).filter((r) => typeof r.price === 'number' && pm[r.ticker] === r.price).map((r) => r.ticker);
    if (same.length) out.push({ key: 'stale', level: 'warn', kind: 'stale', tickers: same, text: `${same.join(', ')}의 가격이 ${Number(prev.date.slice(5, 7))}/${Number(prev.date.slice(8, 10))} 브리핑과 똑같아요. 가격이 갱신 안 됐을 수 있어요.` });
  }
  // 내부 파일 이름이 글에 남음
  const files = [...new Set(JSON.stringify(d).match(FILE) || [])];
  if (files.length) out.push({ key: 'files', level: 'info', kind: 'files', text: `글 안에 내부 파일 이름이 보여요(${files.join(', ')}).` });
  const order = { warn: 0, info: 1 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

export const checksFor = (checks, ticker) => checks.filter((c) => c.ticker === ticker || (c.tickers || []).includes(ticker));
