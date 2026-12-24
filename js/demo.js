// "예시로 보기"(주소에 ?demo=1)용 보유 종목. 화면 구경용이고 저장되지 않는다. 실제 계좌 값이 아니다.
import { normalize, EXAMPLE_GATE_TODO, EXAMPLE_ACCEL } from './store.js';

const DEMO_TRADES = [
  ['2026-02-10', 'buy', 'US67066G1040', '엔비디아', 30, 118.4, 30, 1452],
  ['2026-03-04', 'buy', 'US25459W4583', 'SOXL', 40, 31.2, 40, 1441],
  ['2026-04-08', 'sell', 'US25459W4583', 'SOXL', 40, 24.6, 0, 1428],
  ['2026-06-17', 'buy', 'US74347R2067', 'QLD', 60, 66.3, 60, 1379],
  ['2026-09-02', 'sell', 'US67066G1040', '엔비디아', 18, 163.7, 12, 1361],
  ['2026-10-28', 'sell', 'US74347R2067', 'QLD', 25, 79.8, 35, 1349],
];

export function demoState() {
  return normalize({
    settings: { stopNearPct: 3 },
    holdings: [
      { id: 'd1', ticker: 'QLD', account: 'toss', qty: 150, avg: 72.4 },
      { id: 'd2', ticker: 'SGOV', account: 'toss', qty: 40, avg: 100.3 },
      { id: 'd3', ticker: 'PG', account: 'samsung', qty: 12, avg: 151.2 },
      { id: 'd4', ticker: 'MSFT', account: 'samsung', qty: 6, avg: 402.5 },
      { id: 'd5', ticker: 'NVDA', account: 'toss', qty: 20, avg: 141.8 },
    ],
    periods: { toss: [['2025-12-31', '2026-12-11']] },
    trades: DEMO_TRADES.map(([date, side, isin, name, qty, price, bal, fx]) => ({ account: 'toss', date, side, isin, name, qty, price, bal, fx, fee: Math.round(qty * price * 0.1) / 100, tax: 0, currency: 'USD' })),
    strategy: {
      gateTodo: Object.fromEntries(Object.entries(EXAMPLE_GATE_TODO).map(([k, v]) => [k, v.replace(/^예: /, '')])),
      plans: [{ id: 'demo-qld', ticker: 'QLD', budget: 20000, rounds: 20, every: '매주', ref: 'QQQ', accel: EXAMPLE_ACCEL, stop: 0, tp: 30, thesis: '예시 계획이에요. 나스닥100 2배 ETF를 20주에 나눠 사고, 위험 게이트가 빨강이면 쉬어요.', done: [
        { date: '2026-11-03', amount: 1000, price: 78.1 }, { date: '2026-11-10', amount: 1000, price: 76.9 },
        { date: '2026-11-17', amount: 1000, price: 74.2 }, { date: '2026-11-24', amount: 1000, price: 72.8 },
        { date: '2026-12-01', amount: 1000, price: 70.5 }, { date: '2026-12-08', amount: 1000, price: 68.0 },
      ] }],
      sgovTarget: 20,
    },
  });
}

// 예시 화면에서 읽기·저장이 안 될 때의 안내를 보여 줄 가짜 저장소. how: 'read' | 'save' | 없음(null)
export function demoBroken(how) {
  if (how === 'read') return { getItem() { throw new Error('예시로 만든 읽기 오류'); }, setItem() {}, removeItem() {} };
  const text = JSON.stringify(demoState());
  if (how === 'save') return { getItem: () => text, setItem() { throw Object.assign(new Error('예시로 만든 저장 오류'), { name: 'QuotaExceededError' }); }, removeItem() {} };
  return null;
}
