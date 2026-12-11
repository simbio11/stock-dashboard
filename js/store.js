// 이 기기에만 저장하는 개인 데이터: 설정(API 키·중계 주소), 보유 종목, QLD 글라이드 기록.
// 공개 리포·사이트로는 절대 올라가지 않는다. 브라우저에선 localStorage, 시험에선 메모리.
// (구글 드라이브 동기화는 docs/DRIVE-SYNC.md 설계대로 나중에 붙인다)

export const KEY = 'sd.v1';

export const ACCOUNTS = [
  ['toss', '토스증권'],
  ['samsung', '삼성증권'],
  ['other', '기타'],
];
export const accountName = (id) => (ACCOUNTS.find(([k]) => k === id) || [id, id])[1];

// 게이트 신호별 기본 할 일. 비오님이 설정에서 고쳐 쓸 수 있다.
export const DEFAULT_GATE_TODO = {
  green: 'QLD 글라이드 이번 회차 정상 집행. 추격 매수는 하지 않기.',
  yellow: 'QLD 글라이드는 정해진 회차만 분할로. 신규 위험자산은 분할로만.',
  red: 'QLD 매수 멈춤. 신규 위험자산 0%, SGOV로 방어.',
};

export function defaults() {
  return {
    version: 1,
    settings: {
      finnhubKey: '',
      relayUrl: '',
      usdkrw: 0, // 중계 서버가 없을 때 쓸 환율(0이면 브리핑 값)
      stopNearPct: 3, // 손절가 위 몇 % 안이면 '손절선 근처'
    },
    holdings: [], // {id, ticker, account, qty, avg, stop}
    strategy: {
      qld: {
        budget: 0, // 글라이드에 쓸 총 금액(달러)
        rounds: 0, // 몇 회로 나눌지
        every: '매주', // 집행 주기(글자 그대로 보여줌)
        accel: [ // QQQ 고점 대비 하락 시 앞당겨 집행할 회차
          { dd: 20, extra: 1 },
          { dd: 30, extra: 2 },
        ],
        done: [], // {id, date, amount, price, note}
      },
      sgovTarget: 0, // SGOV 목표 비중(%)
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
  const holdings = (Array.isArray(r.holdings) ? r.holdings : [])
    .map((h) => ({
      id: String(h.id || newId()), ticker: cleanTicker(h.ticker), account: ACCOUNTS.some(([k]) => k === h.account) ? h.account : 'other',
      qty: num(h.qty), avg: num(h.avg), stop: num(h.stop) > 0 ? num(h.stop) : null, // stop: 내가 정한 손절가(없으면 브리핑 값)
    }))
    .filter((h) => h.ticker && h.qty > 0);
  const st = r.strategy || {};
  const q = { ...base.strategy.qld, ...(st.qld || {}) };
  const qld = {
    budget: num(q.budget), rounds: Math.max(0, Math.round(num(q.rounds))), every: String(q.every || '매주'),
    accel: (Array.isArray(q.accel) ? q.accel : []).map((a) => ({ dd: num(a.dd), extra: Math.max(0, Math.round(num(a.extra))) })).filter((a) => a.dd > 0),
    done: (Array.isArray(q.done) ? q.done : []).map((x) => ({ id: String(x.id || newId()), date: String(x.date || ''), amount: num(x.amount), price: num(x.price), note: String(x.note || '') })),
  };
  return {
    version: 1,
    settings: s,
    holdings,
    strategy: { qld, sgovTarget: num(st.sgovTarget), gateTodo: { ...DEFAULT_GATE_TODO, ...(st.gateTodo || {}) } },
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
    try { io.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 못 하면 이번 화면에서만 */ }
    listeners.forEach((f) => f(state));
  };

  return {
    get: () => state,
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
    setSettings(patch) { state = normalize({ ...state, settings: { ...state.settings, ...patch } }); save(); },
    setStrategy(patch) {
      const st = state.strategy;
      state = normalize({ ...state, strategy: { ...st, ...patch, qld: { ...st.qld, ...(patch.qld || {}) }, gateTodo: { ...st.gateTodo, ...(patch.gateTodo || {}) } } });
      save();
    },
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
    addRound(r) {
      const x = { id: newId(), date: r.date || new Date().toISOString().slice(0, 10), amount: num(r.amount), price: num(r.price), note: r.note || '' };
      if (!(x.amount > 0)) throw new Error('금액을 확인해 주세요.');
      this.setStrategy({ qld: { done: [...state.strategy.qld.done, x] } });
    },
    removeRound(id) { this.setStrategy({ qld: { done: state.strategy.qld.done.filter((x) => x.id !== id) } }); },
    // 기기 백업 파일 (내보내기·되살리기). API 키는 파일에 넣지 않는다.
    exportJson() {
      return JSON.stringify({ ...state, settings: { ...state.settings, finnhubKey: '' }, exported_at: new Date().toISOString() }, null, 2);
    },
    importJson(text) {
      const next = normalize(JSON.parse(text));
      next.settings.finnhubKey = state.settings.finnhubKey;
      state = next;
      save();
    },
    reset() { state = defaults(); save(); },
  };
}
