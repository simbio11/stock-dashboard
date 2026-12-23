// "예시로 보기"(주소에 ?demo=1)용 보유 종목. 화면 구경용이고 저장되지 않는다. 실제 계좌 값이 아니다.
import { normalize, EXAMPLE_GATE_TODO, EXAMPLE_ACCEL } from './store.js';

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
