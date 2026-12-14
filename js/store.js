// 이 기기에만 저장하는 개인 데이터: 설정(API 키·중계 주소), 보유 종목, 내 분할매수 계획과 기록.
// 공개 리포·사이트로는 절대 올라가지 않는다. 브라우저에선 localStorage, 시험에선 메모리.
// (구글 드라이브 동기화는 docs/DRIVE-SYNC.md 설계대로 나중에 붙인다)

import { mergeTrades, rebuildPositions, tickerFor } from './trades.js';

export const KEY = 'sd.v1';

export const ACCOUNTS = [
  ['toss', '토스증권'],
  ['samsung', '삼성증권'],
  ['other', '기타'],
];
export const accountName = (id) => (ACCOUNTS.find(([k]) => k === id) || [id, id])[1];

// 게이트 신호별 할 일. 처음엔 비어 있고 사용자가 설정에서 적는다.
export const DEFAULT_GATE_TODO = { green: '', yellow: '', red: '' };
// 설정 칸의 예시 글(placeholder)과 "예시로 보기"에만 쓴다. 누군가의 실제 설정이 아니다.
export const EXAMPLE_GATE_TODO = {
  green: '예: 이번 회차 정상 집행. 추격 매수는 하지 않기.',
  yellow: '예: 정해진 회차만 분할로. 신규 위험자산은 분할로만.',
  red: '예: 매수 멈춤. 신규 위험자산은 쉬고 단기채로 방어.',
};
export const EXAMPLE_ACCEL = [{ dd: 20, extra: 1 }, { dd: 30, extra: 2 }];

// 분할매수 계획 하나. 종목·규칙은 모두 사용자가 정한다(앱에 정해진 종목 없음).
export const PLAN_DEFAULTS = {
  id: '',
  ticker: '', // 나눠 살 종목
  budget: 0, // 이 계획에 쓸 총 금액(달러)
  rounds: 0, // 몇 회로 나눌지
  every: '매주', // 집행 주기(글자 그대로 보여줌)
  ref: 'QQQ', // 하락 기준 종목(고점 대비)
  accel: [], // 기준 종목이 고점 대비 dd% 내리면 extra회분 앞당김 {dd, extra}
  stop: 0, // 이 종목 손절(평단 대비 %), 0이면 공통 설정
  tp: 0, // 익절 검토(평단 대비 +%), 0이면 안 씀
  thesis: '', // 왜 사는지(내 메모·비서가 같이 쓴 계획)
  done: [], // {id, date, amount, price, note}
};
export const MAX_PLANS = 12;

export function normalizePlan(raw) {
  const q = { ...PLAN_DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
  return {
    id: String(q.id || newId()),
    ticker: cleanTicker(q.ticker),
    budget: Math.max(0, num(q.budget)),
    rounds: Math.min(200, Math.max(0, Math.round(num(q.rounds)))),
    every: String(q.every || '매주').slice(0, 30),
    ref: cleanTicker(q.ref) || 'QQQ',
    accel: (Array.isArray(q.accel) ? q.accel : []).map((a) => ({ dd: num(a && a.dd), extra: Math.max(0, Math.round(num(a && a.extra))) })).filter((a) => a.dd > 0 && a.dd < 100).slice(0, 5),
    stop: Math.min(50, Math.max(0, num(q.stop))),
    tp: Math.min(1000, Math.max(0, num(q.tp))),
    thesis: String(q.thesis || '').slice(0, 2000),
    done: (Array.isArray(q.done) ? q.done : []).map((x) => ({ id: String(x.id || newId()), date: String(x.date || ''), amount: num(x.amount), price: num(x.price), note: String(x.note || '') })),
  };
}

// 예전 모양(strategy.qld 하나)을 계획 목록으로 옮긴다. 적어 둔 값이 있을 때만.
function plansFrom(st) {
  if (Array.isArray(st.plans)) return st.plans.map(normalizePlan).filter((p) => p.ticker).slice(0, MAX_PLANS);
  const q = st.qld;
  if (q && typeof q === 'object' && (num(q.budget) > 0 || num(q.rounds) > 0 || (Array.isArray(q.done) && q.done.length))) {
    return [normalizePlan({ ...q, id: 'qld', ticker: 'QLD', ref: 'QQQ' })];
  }
  return [];
}

export function defaults() {
  return {
    version: 1,
    settings: {
      finnhubKey: '',
      relayUrl: '',
      usdkrw: 0, // 중계 서버가 없을 때 쓸 환율(0이면 브리핑 값)
      stopNearPct: 3, // 손절가 위 몇 % 안이면 '손절선 근처'
      myStopPct: 0, // 평단 기준 손절(%). 0이면 안 씀 → 브리핑 손절가로 본다
      atrStopMult: 0, // 브리핑 종가 − ATR14×이 값. 0이면 안 씀(평단 기준이 먼저)
      aiProvider: 'gemini', // 비서가 쓸 AI: gemini(무료 사용분 있음)·claude
      aiKey: '', // 사용자 본인 AI 키 (이 기기에만, 백업 파일엔 빠짐)
      aiModel: '', // 비우면 알맞은 모델을 고른다
    },
    holdings: [], // {id, ticker, account, qty, avg, stop}
    trades: [], // 증권사 파일에서 읽은 매매 기록 {account, date, side, isin, name, qty, price, fee, tax, bal, cash, currency}
    priorAvg: {}, // '계좌:ISIN' → 파일 기간 전부터 있던 수량의 평단
    isinMap: {}, // 사용자가 적어 준 ISIN → 티커
    cash: {}, // 계좌별 예수금 {usd:{amount,date}, krw:{amount,date}}
    strategy: {
      plans: [], // 내 분할매수 계획 여러 개. 모양은 PLAN_DEFAULTS
      sgovTarget: 0, // 단기채·현금성(SGOV 등) 목표 비중(%)
      extraCash: 0, // 증권사 파일 예수금 말고 투자 대기 현금(달러, 직접 입력)
      conflictRule: 'show', // 브리핑 본문이 게이트보다 조심하라고 할 때: show(둘 다 보여 주기)·gate(게이트)·pause(쉬기)
      gateTodo: { ...DEFAULT_GATE_TODO },
    },
  };
}

const num = (v, d = 0) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[,\s$₩원]/g, ''));
  return Number.isFinite(n) ? n : d;
};
export const cleanTicker = (t) => String(t || '').trim().toUpperCase().replace(/[^A-Z0-9.\-:]/g, '');
const newId = () => Math.random().toString(36).slice(2, 10);

// 읽어 온 값이 망가져 있어도 앱이 멈추지 않게 모양을 맞춘다
export function normalize(raw) {
  const base = defaults();
  const r = raw && typeof raw === 'object' ? raw : {};
  const s = { ...base.settings, ...(r.settings || {}) };
  s.finnhubKey = String(s.finnhubKey || '').trim();
  s.relayUrl = String(s.relayUrl || '').trim().replace(/\/+$/, '');
  s.usdkrw = num(s.usdkrw);
  s.stopNearPct = num(s.stopNearPct, 3);
  s.myStopPct = Math.min(50, Math.max(0, num(s.myStopPct)));
  s.atrStopMult = Math.min(10, Math.max(0, num(s.atrStopMult)));
  s.aiProvider = s.aiProvider === 'claude' ? 'claude' : 'gemini';
  s.aiKey = String(s.aiKey || '').trim();
  s.aiModel = String(s.aiModel || '').trim().replace(/[^A-Za-z0-9.\-_]/g, '').slice(0, 60);
  const holdings = (Array.isArray(r.holdings) ? r.holdings : [])
    .map((h) => ({
      id: String(h.id || newId()), ticker: cleanTicker(h.ticker), account: ACCOUNTS.some(([k]) => k === h.account) ? h.account : 'other',
      qty: num(h.qty), avg: num(h.avg), stop: num(h.stop) > 0 ? num(h.stop) : null, ...(h.fromFile === true ? { fromFile: true } : {}), // stop: 내가 정한 손절가(없으면 브리핑 값)
    }))
    .filter((h) => h.ticker && h.qty > 0);
  const trades = (Array.isArray(r.trades) ? r.trades : [])
    .map((t) => ({
      account: ACCOUNTS.some(([k]) => k === t.account) ? t.account : 'other', date: String(t.date || '').slice(0, 10),
      side: t.side === 'sell' ? 'sell' : 'buy', isin: String(t.isin || '').toUpperCase(), name: String(t.name || '').slice(0, 80),
      qty: num(t.qty), price: num(t.price), fee: num(t.fee), tax: num(t.tax), bal: num(t.bal, NaN), cash: num(t.cash, NaN),
      currency: t.currency === 'KRW' ? 'KRW' : 'USD',
    }))
    .filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.isin && t.qty > 0);
  const objOf = (o, f) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).map(([k, v]) => [k, f(v)]).filter(([, v]) => v));
  const priorAvg = objOf(r.priorAvg, (v) => (num(v) > 0 ? num(v) : 0));
  const isinMap = objOf(r.isinMap, (v) => cleanTicker(v));
  const cash = objOf(r.cash, (c) => {
    const one = (x) => (x && Number.isFinite(num(x.amount, NaN)) ? { amount: num(x.amount), date: String(x.date || '') } : undefined);
    const o = { usd: one(c && c.usd), krw: one(c && c.krw) };
    return o.usd || o.krw ? o : null;
  });
  const st = r.strategy || {};
  const plans = plansFrom(st);
  return {
    version: 1,
    settings: s,
    holdings,
    trades,
    priorAvg,
    isinMap,
    cash,
    strategy: {
      plans, sgovTarget: num(st.sgovTarget), extraCash: Math.max(0, num(st.extraCash)),
      conflictRule: ['show', 'gate', 'pause'].includes(st.conflictRule) ? st.conflictRule : 'show',
      gateTodo: { ...DEFAULT_GATE_TODO, ...(st.gateTodo || {}) } },
  };
}

// backend: { getItem, setItem } (localStorage 모양). 없으면 메모리.
export function createStore(backend = null, initial = null) {
  let mem = null;
  const io = backend || { getItem: () => mem, setItem: (_, v) => { mem = v; } };
  let state;
  try { state = normalize(initial || JSON.parse(io.getItem(KEY) || 'null')); } catch (e) { state = defaults(); }
  const listeners = new Set();
  const save = () => {
    try { io.setItem(KEY, JSON.stringify(withLegacy(state))); } catch (e) { /* 저장 못 하면 이번 화면에서만 */ }
    listeners.forEach((f) => f(state));
  };

  return {
    get: () => state,
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
    setSettings(patch) { state = normalize({ ...state, settings: { ...state.settings, ...patch } }); save(); },
    setStrategy(patch) {
      const st = state.strategy;
      state = normalize({ ...state, strategy: { ...st, ...patch, gateTodo: { ...st.gateTodo, ...(patch.gateTodo || {}) } } });
      save();
    },
    // 계획 추가·고치기. 같은 id면 바꾸고(기록은 유지), 없으면 붙인다.
    upsertPlan(p) {
      const plans = state.strategy.plans.slice();
      const i = p.id ? plans.findIndex((x) => x.id === p.id) : -1;
      const one = normalizePlan({ ...(i >= 0 ? plans[i] : {}), ...p, done: p.done || (i >= 0 ? plans[i].done : []) });
      if (!one.ticker) throw new Error('종목을 적어 주세요.');
      if (!(one.budget > 0 && one.rounds > 0)) throw new Error('총액과 회차를 적어 주세요.');
      if (i >= 0) plans[i] = one; else if (plans.length >= MAX_PLANS) throw new Error(`계획은 ${MAX_PLANS}개까지예요.`); else plans.push(one);
      this.setStrategy({ plans });
      return one;
    },
    removePlan(id) { this.setStrategy({ plans: state.strategy.plans.filter((x) => x.id !== id) }); },
    upsertHolding(h) {
      const one = normalize({ holdings: [h] }).holdings[0];
      if (!one) throw new Error('종목·수량을 확인해 주세요.');
      const i = state.holdings.findIndex((x) => x.id === h.id);
      const holdings = state.holdings.slice();
      if (i >= 0) holdings[i] = { ...one, id: h.id }; else holdings.push(one);
      state = { ...state, holdings };
      save();
      return one;
    },
    removeHolding(id) { state = { ...state, holdings: state.holdings.filter((x) => x.id !== id) }; save(); },
    // 같은 계좌·종목은 수량을 더하고 평단을 가중평균한다 (파일 가져오기용)
    mergeHoldings(list, { replaceAccount = '' } = {}) {
      let holdings = replaceAccount ? state.holdings.filter((h) => h.account !== replaceAccount) : state.holdings.slice();
      for (const h of normalize({ holdings: list }).holdings) {
        const same = holdings.find((x) => x.ticker === h.ticker && x.account === h.account);
        if (same) {
          const qty = same.qty + h.qty;
          holdings = holdings.map((x) => (x === same ? { ...x, qty, avg: (same.qty * same.avg + h.qty * h.avg) / qty } : x));
        } else holdings.push(h);
      }
      state = { ...state, holdings };
      save();
      return holdings.length;
    },
    // 증권사 거래내역 적용: 매매 기록을 합치고(중복 제외) 파일에 나온 종목만 보유 수량·평단을 다시 계산한다.
    // 파일에 거래가 없던 종목은 건드리지 않는다. tickers: {isin: 티커}, prior: {isin: 기간 전 평단}
    applyTradeImport(account, statement, { tickers = {}, prior = {} } = {}) {
      const plan = planTradeImport(state, account, statement, { tickers, prior });
      state = normalize({ ...state, ...plan.next });
      save();
      return plan.summary;
    },
    addRound(r, planId = '') {
      const x = { id: newId(), date: r.date || new Date().toISOString().slice(0, 10), amount: num(r.amount), price: num(r.price), note: r.note || '' };
      if (!(x.amount > 0)) throw new Error('금액을 확인해 주세요.');
      const plans = state.strategy.plans;
      const p = plans.find((y) => y.id === planId) || plans[0];
      if (!p) throw new Error('먼저 분할매수 계획을 만들어 주세요.');
      this.setStrategy({ plans: plans.map((y) => (y === p ? { ...y, done: [...y.done, x] } : y)) });
    },
    removeRound(id) { this.setStrategy({ plans: state.strategy.plans.map((y) => ({ ...y, done: y.done.filter((x) => x.id !== id) })) }); },
    // 기기 백업 파일 (내보내기·되살리기). API 키는 파일에 넣지 않는다.
    exportJson() {
      return JSON.stringify({ ...state, settings: { ...state.settings, finnhubKey: '', aiKey: '' }, exported_at: new Date().toISOString() }, null, 2);
    },
    importJson(text) {
      const next = normalize(JSON.parse(text));
      next.settings.finnhubKey = state.settings.finnhubKey;
      next.settings.aiKey = state.settings.aiKey;
      state = next;
      save();
    },
    reset() { state = defaults(); save(); },
  };
}

// 저장할 때 예전 앱 버전이 읽던 strategy.qld도 같이 적어 둔다(QLD 계획이 있을 때만). 새 버전은 plans만 읽는다.
function withLegacy(state) {
  const p = state.strategy.plans.find((x) => x.ticker === 'QLD');
  if (!p) return state;
  const { budget, rounds, every, accel, done } = p;
  return { ...state, strategy: { ...state.strategy, qld: { budget, rounds, every, accel, done } } };
}

// 가져오기 계획 (미리보기와 적용이 같은 계산을 쓴다). 상태는 바꾸지 않고 다음 모양을 돌려준다.
export function planTradeImport(state, account, statement, { tickers = {}, prior = {} } = {}) {
  const isinMap = { ...state.isinMap };
  for (const [isin, t] of Object.entries(tickers)) if (cleanTicker(t)) isinMap[isin] = cleanTicker(t);
  const mine = state.trades.filter((t) => t.account === account);
  const others = state.trades.filter((t) => t.account !== account);
  const incoming = statement.trades.map((t) => ({ ...t, account }));
  const merged = mergeTrades(mine, incoming);
  const added = merged.length - mine.length;
  const usd = merged.filter((t) => t.currency === 'USD');
  const priorAvg = { ...state.priorAvg };
  const holdingOf = (ticker) => state.holdings.find((h) => h.account === account && h.ticker === ticker);
  const priorFor = {};
  for (const isin of new Set(usd.map((t) => t.isin))) {
    const key = `${account}:${isin}`;
    const typed = num(prior[isin]);
    const ticker = tickerFor(isin, isinMap);
    const h = ticker ? holdingOf(ticker) : null;
    const v = typed > 0 ? typed : priorAvg[key] > 0 ? priorAvg[key] : h && h.avg > 0 && !h.fromFile ? h.avg : 0;
    if (v > 0) { priorFor[isin] = v; priorAvg[key] = v; }
  }
  const positions = rebuildPositions(usd, { priorAvg: priorFor }).map((p) => ({ ...p, ticker: tickerFor(p.isin, isinMap) }));
  let holdings = state.holdings.slice();
  const skipped = [];
  for (const p of positions) {
    if (!p.ticker) { skipped.push(p); continue; }
    const i = holdings.findIndex((h) => h.account === account && h.ticker === p.ticker);
    if (p.qty > 0) {
      const h = { id: i >= 0 ? holdings[i].id : Math.random().toString(36).slice(2, 10), ticker: p.ticker, account, qty: p.qty, avg: Math.round(p.avg * 10000) / 10000, stop: i >= 0 ? holdings[i].stop : null, fromFile: true };
      if (i >= 0) holdings[i] = h; else holdings.push(h);
    } else if (i >= 0) holdings = holdings.filter((_, j) => j !== i);
  }
  const cash = { ...state.cash };
  const prev = cash[account] || {};
  const newer = (a, b) => (b && (!a || b.date >= a.date) ? b : a);
  cash[account] = { usd: newer(prev.usd, statement.cash && statement.cash.usd), krw: newer(prev.krw, statement.cash && statement.cash.krw) };
  return {
    positions,
    summary: { added, total: merged.length, positions, skipped, krwTrades: merged.filter((t) => t.currency === 'KRW').length, cash: cash[account] },
    next: { holdings, trades: [...others, ...merged], isinMap, priorAvg, cash },
  };
}
