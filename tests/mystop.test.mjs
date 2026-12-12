// 개선 1: 내 평단 기준 손절. 손절가 순서는 종목별 내 값 → 평단 −n% → 브리핑 손절가.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf, assertBalanced } from './helpers.mjs';
import { computePortfolio, briefingLevels, stopWhose } from '../js/portfolio.js';
import { todayTodos } from '../js/strategy.js';
import { normalize, createStore } from '../js/store.js';
import { renderHoldingForm, renderSettings, readSettingsForm } from '../js/render/portfolio.js';
import { mineCard } from '../js/render/stock-detail.js';
import { createApp } from '../js/app.js';
import { demoState } from '../js/demo.js';

const d = readJson('data/briefing/2026-12-11.json');
const levels = briefingLevels(d);
const q = (price) => ({ price, prev: price, source: 'briefing', delay: 0 });
const H = [
  { id: 'a', ticker: 'NVDA', account: 'toss', qty: 10, avg: 140, stop: null },
  { id: 'b', ticker: 'MSFT', account: 'toss', qty: 2, avg: 400, stop: 380 },
  { id: 'c', ticker: 'SGOV', account: 'toss', qty: 5, avg: 100.3, stop: null },
];
const quotes = { NVDA: q(125.57), MSFT: q(410), SGOV: q(100.5) };

test('평단 기준이 꺼져 있으면 지금처럼 브리핑 손절가, 켜면 평단 −n%', () => {
  let pf = computePortfolio(H, quotes, { levels });
  const nv = pf.rows.find((r) => r.ticker === 'NVDA');
  assert.equal(nv.stopFrom, 'briefing');
  assert.equal(nv.stop, levels.NVDA.stop);
  pf = computePortfolio(H, quotes, { levels, myStopPct: 8 });
  const nv2 = pf.rows.find((r) => r.ticker === 'NVDA');
  assert.equal(nv2.stopFrom, 'avg');
  assert.equal(nv2.stop, 128.8); // 140 × 0.92
  assert.equal(nv2.briefStop, levels.NVDA.stop);
  assert.equal(nv2.stopState, 'below');
  assert.ok(Math.abs(nv2.atStop - 10 * (128.8 - 140)) < 1e-9);
  assert.equal(stopWhose(nv2), '내 손절가(평단 −8%)');
  // 종목에 직접 적은 값이 먼저
  assert.equal(pf.rows.find((r) => r.ticker === 'MSFT').stopFrom, 'mine');
  // 단기채는 평단 기준을 걸지 않는다
  assert.notEqual(pf.rows.find((r) => r.ticker === 'SGOV').stopFrom, 'avg');
});

test('오늘 할 일: 내 기준 손절선 아래면 멈춤 수준, 그 값에 팔면 얼마인지', () => {
  const state = normalize({ settings: { myStopPct: 8 }, holdings: H });
  const pf = computePortfolio(state.holdings, quotes, { levels, myStopPct: 8 });
  const todos = todayTodos({ d, state, pf });
  const t = todos.find((x) => x.key === 'stop-a');
  assert.equal(t.level, 'stop');
  assert.ok(t.title.includes('내 손절선 아래'));
  assert.ok(t.text.includes('평단 −8%'));
  assert.ok(t.text.includes('−$112.00'));
});

test('설정: 평단 기준 손절(%) 저장·범위 제한, 손절 기준 카드', () => {
  assert.equal(normalize({ settings: { myStopPct: '8' } }).settings.myStopPct, 8);
  assert.equal(normalize({ settings: { myStopPct: 90 } }).settings.myStopPct, 50);
  assert.equal(normalize({}).settings.myStopPct, 0);
  const html = renderSettings(normalize({ settings: { myStopPct: 8 } }));
  assertBalanced(html);
  assert.ok(textOf(html).includes('손절 기준'));
  assert.ok(html.includes('name="myStopPct"') && html.includes('value="8"'));
  const fd = new Map(Object.entries({ myStopPct: '7', stopNearPct: '3' }));
  assert.equal(readSettingsForm({ get: (k) => fd.get(k) ?? null }).settings.myStopPct, '7');
});

test('종목 고치기: 평단 −n%와 브리핑 값 도움 버튼', () => {
  const html = renderHoldingForm({ id: 'a', ticker: 'NVDA', account: 'toss', qty: 10, avg: 140, stop: null }, d, { myStopPct: 8, levels });
  assertBalanced(html);
  const t = textOf(html);
  assert.ok(t.includes('비우면 평단 −8%'));
  assert.ok(html.includes('data-fill-stop-pct="8"') && t.includes('$128.80'));
  assert.ok(html.includes(`data-fill-stop="${levels.NVDA.stop}"`));
});

test('종목 상세에 내 보유 카드: 내 손절가와 브리핑 손절가를 따로', async () => {
  const pf = computePortfolio(H, quotes, { levels, myStopPct: 8 });
  const html = mineCard(pf.rows.filter((r) => r.ticker === 'NVDA'));
  assertBalanced(html);
  const t = textOf(html);
  assert.ok(t.includes('내 손절가(평단 −8%)'));
  assert.ok(t.includes('브리핑 손절가'));
  assert.ok(t.includes('이미'));
  // 앱에서 보유 종목이 있으면 상세에 나온다
  const view = { innerHTML: '' };
  const root = { view, querySelector: () => view, querySelectorAll: () => [] };
  const app = createApp({ root, fetchJson: async (p) => readJson(p), store: createStore(null, demoState()), demo: true });
  await app.render('#/stock/NVDA');
  assert.ok(textOf(view.innerHTML).includes('내 보유'));
  await app.render('#/stock/AAPL');
  assert.ok(!textOf(view.innerHTML).includes('내 보유'));
});
