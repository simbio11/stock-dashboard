// 앱 검수(12/12)에서 고친 것들: 지난 브리핑 표시, 손절 칩 문구, QLD 손절 경고, 판정 엇갈림, 가격 없는 종목
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf } from './helpers.mjs';
import { renderHome } from '../js/render/home.js';
import { stopChip } from '../js/render/stocks.js';
import { renderStockDetail } from '../js/render/stock-detail.js';
import { createApp } from '../js/app.js';
import { createStore } from '../js/store.js';
import { demoState } from '../js/demo.js';

const d = readJson('data/briefing/2026-12-11.json');

test('지난 브리핑이면 "오늘 밤" 대신 날짜, 지난 일정은 흐리게, 주간 마감 안내', () => {
  const fresh = renderHome(d, { today: '2026-12-11', now: Date.parse('2026-12-11T10:00:00+09:00') });
  assert.ok(textOf(fresh).includes('오늘 밤 일정'));
  assert.ok(!fresh.includes('stale-note'));
  const old = renderHome(d, { today: '2026-12-12', now: Date.parse('2026-12-12T10:30:00+09:00'), weekly: '2026-12-12' });
  const t = textOf(old);
  assert.ok(!t.includes('오늘 밤 일정'));
  assert.ok(t.includes('12/11(금) 밤 일정'));
  assert.ok(t.includes('12/11(금) 밤 시나리오'));
  assert.ok(t.includes('12/12 주간 마감 보기'));
  assert.ok(old.includes('href="#/weekly/2026-12-12"'));
  assert.ok(!old.includes('<span>오늘</span><small>12/11</small>'), '지난 날짜를 "오늘"이라 부르지 않음');
  assert.ok(old.includes('<span>오늘</span><small>12/12</small>'), '12/12 일정은 오늘');
  assert.ok(old.includes('ev imp-') && old.includes(' past"'), '지난 일정 흐리게');
});

test('손절 칩: 이미 아래면 "이미 n% 아래", 위면 "n% 남음"', () => {
  const below = stopChip({ price: 125.57, stop: 147.67, action: '' });
  assert.ok(below.includes('이미 15.0% 아래'));
  assert.ok(below.includes('stop-chip below'));
  const above = stopChip({ price: 66.55, stop: 66.18, action: '' });
  assert.ok(above.includes('0.6% 남음'));
});

test('종목표는 보류인데 눌림 표는 매수 가능이면 상세에 엇갈림 경고', () => {
  const html = renderStockDetail(d, 'NVDA');
  const t = textOf(html);
  assert.ok(t.includes('눌림 표는 매수 가능'));
  assert.ok(t.includes('종목표 152.24'));
});

test('예시 계좌: QLD 회차 카드에 QLD 손절선 경고, 현금·단기채 비중 소수 한 자리, 가격 없는 종목은 손익 대신 "산 값으로 셈"', async () => {
  const view = { innerHTML: '' };
  const root = { view, querySelector: () => view, querySelectorAll: () => [] };
  // 12/12 아침 기준으로 본다: 그 뒤에 올라온 브리핑은 목록에서 뺀다
  const upTo = (p) => {
    const j = readJson(p);
    if (p !== 'data/index.json') return j;
    const daily = j.daily.filter((x) => x.date <= '2026-12-11');
    return { ...j, daily, latest_daily: daily[0].date };
  };
  const app = createApp({ root, fetchJson: async (p) => upTo(p), store: createStore(null, demoState()), demo: true, now: () => Date.parse('2026-12-12T10:30:00+09:00') });
  await app.render('#/home');
  let t = textOf(view.innerHTML);
  assert.ok(t.includes('QLD가 브리핑 손절가 $66.18 근처(0.6%)예요'));
  assert.ok(t.includes('VAL 이탈·신규 보류'));
  assert.ok(/단기채\s*18\.9%/.test(t), t.slice(0, 600));
  await app.render('#/portfolio');
  t = textOf(view.innerHTML);
  assert.ok(t.includes('산 값으로 셈'));
  assert.ok(!t.includes('$0.00 (0.00%)'));
});
