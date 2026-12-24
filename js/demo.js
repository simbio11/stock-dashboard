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

// 계좌 추이 예시: [거래일, QQQ, { 티커: [수량, 종가] }]. 12/17은 앱을 열지 않은 날로 비워 둔다
const DEMO_DAYS = [
  ['2026-12-10', 628.86, [130, 66.55], [40, 100.53], [12, 171.9], [6, 439.77], [20, 125.57]],
  ['2026-12-11', 640.57, [130, 69.11], [40, 100.55], [12, 173.06], [6, 439.91], [20, 127.53]],
  ['2026-12-14', 631.8, [130, 67.25], [40, 100.56], [12, 172.4], [6, 428.19], [20, 123.62]],
  ['2026-12-15', 626.53, [150, 66.07], [40, 100.57], [12, 171.2], [6, 422.28], [20, 119.22]],
  ['2026-12-16', 638.94, [150, 68.65], [40, 100.58], [12, 170.8], [6, 422.29], [20, 123.28]],
  ['2026-12-18', 677.9, [150, 77.1], [40, 100.29], [12, 172.1], [6, 452.15], [20, 141.22]],
  ['2026-12-21', 677.99, [150, 77.42], [40, 100.3], [12, 172.6], [6, 458.76], [20, 141.44]],
  ['2026-12-22', 669.19, [150, 75.39], [40, 100.3], [12, 173.3], [6, 458.91], [20, 134.93]],
  ['2026-12-23', 677.26, [150, 77.05], [40, 100.33], [12, 173.9], [6, 460.21], [20, 140.81]],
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
    history: Object.fromEntries(DEMO_DAYS.map(([date, qqq, QLD, SGOV, PG, MSFT, NVDA]) => [date, { qqq, rows: { QLD, SGOV, PG, MSFT, NVDA } }])),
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
