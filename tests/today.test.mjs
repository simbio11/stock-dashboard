// 내 계좌 기준 "오늘 할 일": 게이트 + 내 분할매수 계획 회차 + 현금·단기채 비중을 행동 한 줄로. 값은 모두 가짜.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf, assertBalanced } from './helpers.mjs';
import { normalize } from '../js/store.js';
import { computePortfolio } from '../js/portfolio.js';
import { todayPlan, briefCaution, cashOf } from '../js/today.js';
import { todayTodos } from '../js/strategy.js';
import { planCard } from '../js/render/today.js';
import { nextUsOpen, seoulWhen, usMarket } from '../js/live/markets.js';
import { createApp, liveContext } from '../js/app.js';
import { createStore } from '../js/store.js';

const d = readJson('data/briefing/2026-12-11.json'); // 게이트 매수기회 + 본문 "하지 말고" 경고가 같이 있는 날
const SAT = Date.parse('2026-12-12T01:20:00Z'); // 서울 토요일 아침
const q = (p) => ({ price: p, prev: p, source: 'finnhub', ts: SAT });

function setup(over = {}) {
  const state = normalize({
    holdings: [
      { id: 'a', ticker: 'QLD', account: 'toss', qty: 10, avg: 70 },
      { id: 'b', ticker: 'SGOV', account: 'toss', qty: 10, avg: 100 },
      { id: 'c', ticker: 'MSFT', account: 'samsung', qty: 1, avg: 400, stop: 450 },
    ],
    cash: { toss: { usd: { amount: 1000, date: '2026-12-11' } } },
    strategy: { qld: { budget: 10000, rounds: 10, every: '매주', accel: [{ dd: 20, extra: 1 }], done: [{ date: '2026-12-08', amount: 1000, price: 70 }] }, gateTodo: { yellow: '정해진 회차만' }, ...over },
  });
  const quotes = { QLD: q(70), SGOV: q(100), MSFT: q(400) };
  const pf = computePortfolio(state.holdings, quotes, {});
  return { state, quotes, pf };
}

test('브리핑 본문 경고 문장 찾기', () => {
  assert.match(briefCaution(d), /하지 말고/);
  assert.equal(briefCaution({ ...d, regime: { ...d.regime, action: '정상 집행하되 신규 위험자산은 분할로만.' } }), null);
  assert.equal(briefCaution({ ...d, regime: { ...d.regime, gate: { signal: 'red' } } }), null);
});

test('현금: 예수금 + 원화÷환율 + 직접 입력', () => {
  const st = normalize({ cash: { toss: { usd: { amount: 500, date: '2026-12-10' }, krw: { amount: 140000, date: '2026-12-11' } } }, strategy: { extraCash: 300 } });
  const c = cashOf(st, 1400);
  assert.equal(c.amount, 900);
  assert.match(c.note, /토스증권 예수금 12\/11 \+ 직접 입력/);
  assert.equal(cashOf(st, 0).missingFx, true);
  assert.equal(cashOf(normalize({}), 1400).known, false);
});

test('게이트와 본문이 다르면 기본은 "정해야 해요" + 경고', () => {
  const { state, quotes, pf } = setup();
  const p = todayPlan({ d, state, pf, quotes, fx: 1400, now: SAT });
  assert.equal(p.level, 'hold');
  assert.match(p.headline, /QLD 2\/10회차\(\$1,000\), 할지 정해야 해요/);
  assert.ok(p.warnings.some((w) => w.key === 'conflict' && /게이트는 매수기회/.test(w.text)));
  const cash = p.facts.find((f) => f.key === 'cash');
  // 현금 1000 + SGOV 1000 = 2000 / (보유 2100 + 현금 1000) = 65%
  assert.equal(cash.label, '현금·단기채');
  assert.equal(cash.value, '64.5%');
  assert.match(cash.note, /2회분/);
  assert.match(p.marketNote, /12\/14\(월\) 밤 11:30/);
  assert.ok(p.facts.some((f) => f.key === 'gate' && f.src === '12/11 브리핑'));
});

test('내 규칙: 게이트 따르기 → 할 수 있어요, 본문 따라 쉬기 → 쉬어요', () => {
  const a = setup({ conflictRule: 'gate' });
  const pa = todayPlan({ d, state: a.state, pf: a.pf, quotes: a.quotes, fx: 1400, now: SAT });
  assert.equal(pa.level, 'go');
  assert.match(pa.headline, /QLD 2\/10회차 분할매수 가능 · \$1,000/);
  assert.match(pa.detail, /내 게이트 규칙: 정해진 회차만/);
  assert.ok(!pa.warnings.some((w) => w.key === 'conflict'));
  const b = setup({ conflictRule: 'pause' });
  const pb = todayPlan({ d, state: b.state, pf: b.pf, quotes: b.quotes, fx: 1400, now: SAT });
  assert.equal(pb.level, 'stop');
  assert.match(pb.headline, /오늘은 QLD 2\/10회차를 쉬어요/);
});

test('QQQ 하락 기준에 닿으면 앞당김 금액, 현금 모자라면 경고', () => {
  const a = setup({ conflictRule: 'gate' });
  a.quotes.QQQ = q(600); // 52주 고점 759.66 대비 −21%
  const p = todayPlan({ d, state: a.state, pf: a.pf, quotes: a.quotes, fx: 1400, now: SAT });
  assert.match(p.headline, /\$2,000$/);
  assert.match(p.detail, /1회분을 앞당기는 내 기준\(−20%\)/);
  const poor = normalize({ ...a.state, cash: {}, holdings: a.state.holdings.filter((h) => h.ticker !== 'SGOV'), strategy: { ...a.state.strategy, extraCash: 100 } });
  const pf = computePortfolio(poor.holdings, a.quotes, {});
  const p2 = todayPlan({ d, state: poor, pf, quotes: a.quotes, fx: 1400, now: SAT });
  assert.ok(p2.warnings.some((w) => w.key === 'short'));
});

test('글라이드 미설정·회차 기록한 날·현금 모름', () => {
  const st = normalize({ holdings: [{ id: 'x', ticker: 'NVDA', qty: 1, avg: 100 }] });
  const pf = computePortfolio(st.holdings, { NVDA: q(100) }, {});
  const p = todayPlan({ d, state: st, pf, quotes: {}, fx: 1400, now: SAT });
  assert.match(p.headline, /위험 게이트 매수기회/);
  assert.match(p.detail, /분할매수 계획\(종목·총액·회차\)/);
  assert.ok(p.facts.some((f) => f.key === 'cash' && f.value === '모름'));
  const a = setup({ conflictRule: 'gate' });
  a.state.strategy.plans[0].done.push({ date: '2026-12-12', amount: 1000, price: 69 });
  const p2 = todayPlan({ d, state: a.state, pf: a.pf, quotes: a.quotes, fx: 1400, now: SAT });
  assert.equal(p2.level, 'info');
  assert.match(p2.headline, /오늘 QLD 2\/10회차를 기록했어요/);
});

test('브리핑 손절가 아래는 참고(내 손절가와 구분)', () => {
  const st = normalize({ holdings: [{ id: 'n', ticker: 'NVDA', qty: 1, avg: 140 }, { id: 'm', ticker: 'MSFT', qty: 1, avg: 400, stop: 450 }] });
  const pf = computePortfolio(st.holdings, { NVDA: q(125), MSFT: q(400) }, { levels: { NVDA: { stop: 147.67 } } });
  const t = todayTodos({ d, state: st, pf, quotes: {} });
  const nv = t.find((x) => x.ticker === 'NVDA');
  assert.equal(nv.level, 'hold');
  assert.match(nv.title, /브리핑 손절선 아래/);
  assert.match(nv.text, /내 평단과 무관/);
  const ms = t.find((x) => x.ticker === 'MSFT');
  assert.equal(ms.level, 'stop');
  assert.match(ms.title, /내 손절선 아래/);
});

test('카드 그리기와 홈 연결', async () => {
  const { state, quotes, pf } = setup();
  const p = todayPlan({ d, state, pf, quotes, fx: 1400, now: SAT });
  const html = planCard(p, { todos: [{ key: 'z', level: 'hold', title: 'SGOV 비중', text: '목표 대비' }] });
  assertBalanced(html);
  const text = textOf(html);
  assert.match(text, /내 계좌 기준/);
  assert.match(text, /정할 것/);
  assert.match(text, /투자 조언이 아니에요/);
  assert.match(html, /href="#\/settings\?to=gates"/);
  const c = liveContext({ d, state, quotes });
  assert.ok(c.plan && c.plan.headline);
});

test('다음 미국 정규장(휴장일·서머타임)', () => {
  assert.equal(seoulWhen(nextUsOpen(Date.parse('2026-12-24T22:00:00Z'))), '12/28(월) 밤 11:30'); // 성탄 휴장 + 주말
  assert.equal(new Date(nextUsOpen(Date.parse('2026-07-01T22:00:00Z'))).toISOString(), '2026-07-02T13:30:00.000Z');
  assert.equal(nextUsOpen(Date.parse('2026-12-11T15:00:00Z')), null);
  assert.equal(usMarket(Date.parse('2026-12-25T15:00:00Z')), 'closed');
});
