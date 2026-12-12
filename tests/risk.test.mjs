// 개선 2: 위험 쏠림 요약
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf, assertBalanced } from './helpers.mjs';
import { computePortfolio, briefingLevels } from '../js/portfolio.js';
import { riskSummary, spxBetas, groupOf } from '../js/risk.js';
import { riskCard } from '../js/render/portfolio.js';
import { createApp } from '../js/app.js';
import { createStore } from '../js/store.js';
import { demoState } from '../js/demo.js';

const d = readJson('data/briefing/2026-12-11.json');
const q = (price) => ({ price, prev: price, source: 'briefing', delay: 0 });

test('브리핑 베타 매트릭스에서 S&P 베타를 읽는다', () => {
  const b = spxBetas(d);
  assert.equal(b.QLD, 3.02);
  assert.equal(b.QQQ, 1.53);
  assert.equal(groupOf('QLD'), '나스닥100');
  assert.equal(groupOf('PG', d), '필수소비재·방어');
  assert.equal(groupOf('ZZZZ', d), '기타');
});

test('레버리지 노출·쏠림·시나리오·손절 손실', () => {
  const H = [
    { id: 'a', ticker: 'QLD', account: 'toss', qty: 100, avg: 70, stop: 60 },
    { id: 'b', ticker: 'SGOV', account: 'toss', qty: 30, avg: 100, stop: null },
    { id: 'c', ticker: 'PG', account: 'toss', qty: 10, avg: 150, stop: null },
  ];
  const pf = computePortfolio(H, { QLD: q(70), SGOV: q(100), PG: q(150) }, { levels: briefingLevels(d) });
  const rk = riskSummary(pf, d);
  // 7000(QLD) + 3000(SGOV) + 1500(PG) = 11500
  assert.equal(rk.total, 11500);
  assert.equal(rk.cash, 3000);
  assert.equal(rk.exposure, 7000 * 2 + 1500);
  // S&P −10%: QLD 7000×3.02×−0.1 + PG 1500×1×−0.1 (PG 베타 없음 → 1), SGOV 0
  assert.ok(Math.abs(rk.scenarios[0].amount - (-2114 - 150)) < 1e-6);
  assert.deepEqual(rk.estimated, ['PG']);
  // 손절가까지: QLD 100×(70−60)=1000. PG는 손절가 없음(브리핑 값도 없음)
  assert.equal(rk.toStop, 1000);
  assert.deepEqual(rk.noStop, ['PG']);
  const keys = rk.warnings.map((w) => w.key);
  assert.ok(keys.includes('single'));
  assert.ok(keys.includes('lev'));
  const html = riskCard(rk);
  assertBalanced(html);
  const t = textOf(html);
  assert.ok(t.includes('실제 주식 노출'));
  assert.ok(t.includes('S&P −10%면'));
  assert.ok(t.includes('QLD 2배'));
});

test('보유 종목이 없으면 위험 요약 없음, 예시 계좌 포트폴리오에는 나옴', async () => {
  assert.equal(riskSummary(computePortfolio([], {}), d), null);
  const view = { innerHTML: '' };
  const root = { view, querySelector: () => view, querySelectorAll: () => [] };
  const app = createApp({ root, fetchJson: async (p) => readJson(p), store: createStore(null, demoState()), demo: true });
  await app.render('#/portfolio');
  const t = textOf(view.innerHTML);
  assert.ok(t.includes('위험 요약'));
  assert.ok(t.includes('나스닥·반도체·빅테크가 계좌의'));
});
