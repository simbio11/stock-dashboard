// 개선 4: 브리핑 모순·오류 경고 넓히기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf, assertBalanced } from './helpers.mjs';
import { briefingChecks, checksFor } from '../js/checks.js';
import { renderDaily } from '../js/render/briefing.js';
import { renderHome } from '../js/render/home.js';
import { renderStockDetail } from '../js/render/stock-detail.js';
import { createApp } from '../js/app.js';

const d11 = readJson('data/briefing/2026-12-11.json');
const d10 = readJson('data/briefing/2026-12-10.json');
const d04 = readJson('data/briefing/2026-12-04.json');
const d01 = readJson('data/briefing/2026-12-01.json');
const idx = readJson('data/index.json');

test('12/11: 판정 엇갈림(NVDA·CAT), VAL 차이, 체온계·게이트, 내부 파일 이름', () => {
  const c = briefingChecks(d11, d10);
  const keys = c.map((x) => x.key);
  for (const k of ['buy-avoid-NVDA', 'buy-avoid-CAT', 'val-NVDA', 'thermo-gate', 'files']) assert.ok(keys.includes(k), k);
  assert.ok(c.find((x) => x.key === 'files').text.includes('econ_calendar.json'));
  assert.equal(c[0].level, 'warn', '경고가 먼저');
  assert.ok(!keys.includes('stale'));
});

test('12/4: 직전 브리핑과 가격이 똑같은 종목을 찾는다', () => {
  const c = briefingChecks(d04, d01);
  const st = c.find((x) => x.key === 'stale');
  assert.ok(st && st.tickers.includes('QLD') && st.tickers.includes('NVDA'));
  assert.ok(checksFor(c, 'QLD').some((x) => x.key === 'stale'));
});

test('브리핑 탭 점검 접이·홈 한 줄·종목 상세 카드', () => {
  const checks = briefingChecks(d11, d10);
  const daily = renderDaily(d11, idx, { checks, openChecks: true });
  assertBalanced(daily);
  assert.ok(daily.includes('id="checks"') && /<details class="card fold" open id="checks"/.test(daily));
  assert.ok(daily.includes('data-jump="checks"'));
  const home = renderHome(d11, { checks });
  assert.ok(textOf(home).includes('엇갈리거나 갱신 안 된 곳이'));
  assert.ok(home.includes('href="#/briefing/2026-12-11?checks=1"'));
  assert.ok(!renderHome(d11, { checks: [] }).includes('checks-line'));
  const st = briefingChecks(d04, d01);
  const qld = renderStockDetail(d04, 'QLD', { checks: checksFor(st, 'QLD') });
  assertBalanced(qld);
  assert.ok(textOf(qld).includes('브리핑 점검'));
  assert.ok(textOf(qld).includes('똑같아요'));
});

test('#/briefing/날짜?checks=1 이면 점검을 펼친 채로', async () => {
  const view = { innerHTML: '' };
  const root = { view, querySelector: () => view, querySelectorAll: () => [] };
  const app = createApp({ root, fetchJson: async (p) => readJson(p) });
  await app.render('#/briefing/2026-12-11?checks=1');
  assert.ok(/<details class="card fold" open id="checks"/.test(view.innerHTML));
  await app.render('#/briefing/2026-12-11');
  assert.ok(/<details class="card fold" id="checks"/.test(view.innerHTML));
});
