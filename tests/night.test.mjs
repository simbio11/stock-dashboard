// 미장 전 보고서(밤): 등락률 다시 계산, 직전 종가 표시, 화면
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf, assertBalanced } from './helpers.mjs';
import { nightView, nightPhase, annotate, signed } from '../js/night.js';
import { renderNight, nightCard } from '../js/render/night.js';
import { createApp, parseRoute } from '../js/app.js';

const N = readJson('data/night/2026-12-15.json');
const D = readJson('data/briefing/2026-12-15.json');
const IDX = readJson('data/index.json');
const bad = /\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b/;

// 12/21 보고서와 같은 모양: 등락률이 하루 더 전 종가 기준, 1순위 종목은 프리마켓 시세가 없음
const mini = () => ({
  ...structuredClone(N), date: '2026-12-21', weekday: '월', top: 'JPM 1차 1/3 분할 — 개장 후 확인',
  premarket: { rows: [{ ticker: 'MU', price: 804.44, change_pct: -6.44, time: null }, { ticker: 'TSM', price: 350, change_pct: 1.2, time: null }], notes: ['MU만 -6.44%로 처짐'] },
  levels: { rows: [{ ticker: 'JPM', price: 304.23, val: 304.59, gap_pct: -0.1, vah: 359.22, atr: 7.1, stop: 295.45, verdict: '✅ VAL 지지', valuation: '▫️ 적정' }, { ticker: 'MU', price: 804.44, val: 661.41, gap_pct: 21.6, vah: 928.94, atr: 61.3, stop: 641.57, verdict: '⚠️ VAL +21.9%', valuation: '⚠️ 보류(EPS 왜곡)' }], notes: [] },
  risks: ['MU 급락이 반도체 전반으로 확산', 'VIX 25 상회'], closing: '**MU가 프리마켓 -6.44%로 홀로 무너진 온도차**가 변수예요.',
});
const day = (extra = {}) => ({ date: '2026-12-21', master_table: { price_date: '2026-12-18', rows: [{ ticker: 'MU', price: 806.37, prev_close: 859.83 }, { ticker: 'JPM', price: 304.23, prev_close: 300.9 }], ...extra } });

test('등락률을 직전 거래일 종가로 다시 계산하고, 하루 더 전 기준인 걸 알아낸다', () => {
  const v = nightView(mini(), day());
  const mu = v.premarket.rows[0];
  assert.equal(signed(mu.calc), '−0.24%');
  assert.ok(mu.off && mu.oldBase && v.oldBase);
  assert.equal(v.session, '2026-12-18');
  const tsm = v.premarket.rows[1];
  assert.equal(tsm.calc, null, '종목표에 없으면 계산하지 않음');
  assert.equal(tsm.off, false);
});

test('틀린 등락률을 쓴 문장에는 앱이 계산한 값을 붙인다', () => {
  const v = nightView(mini(), day());
  assert.equal(v.closing, '**MU가 프리마켓 -6.44% (앱 계산 −0.24%)로 홀로 무너진 온도차**가 변수예요.');
  assert.equal(v.risks[0], 'MU 급락이 반도체 전반으로 확산 (앱 계산 MU −0.24%)');
  assert.equal(v.risks[1], 'VIX 25 상회');
  assert.equal(annotate('MUX 급락', v.off), 'MUX 급락', '다른 티커는 건드리지 않음');
  assert.equal(annotate('**강세**: 선물 유지 → MU 1차 검토', v.off), '**강세**: 선물 유지 → MU 1차 검토', '시나리오 이름의 강세는 종목 이야기가 아님');
  assert.equal(annotate('MU 116.44% 상승', v.off), 'MU 116.44% 상승', '숫자 일부만 같은 건 건드리지 않음');
});

test('문서가 맞게 고쳐지면 표시가 사라진다', () => {
  const n = mini();
  n.premarket.rows[0].change_pct = -0.24;
  const v = nightView(n, day());
  assert.equal(v.off.length, 0);
  assert.equal(v.risks[0], n.risks[0]);
  assert.ok(!textOf(renderNight(v, IDX)).includes('다시 계산했어요'));
});

test('프리마켓 시세가 없어 직전 종가가 들어간 줄, 1순위 종목이면 알린다', () => {
  const v = nightView(mini(), day());
  assert.deepEqual(v.levels.rows.map((r) => r.carried), [true, false]);
  assert.deepEqual(v.topCarried, ['JPM']);
  const t = textOf(nightCard(v, 'tonight'));
  assert.ok(t.includes('JPM 값은 프리마켓 시세가 없어'));
  assert.ok(t.includes('오늘 밤 미장 전 보고서'));
});

test('아침 브리핑이 없거나 가격 기준일이 다르면 계산하지 않는다', () => {
  for (const d of [null, day({ price_date: '2026-12-17' }), { ...day(), date: '2026-12-18' }]) {
    const v = nightView(mini(), d);
    assert.equal(v.hasBase, false);
    assert.equal(v.off.length, 0);
    assert.ok(v.premarket.rows.every((r) => r.calc === null));
  }
});

test('실제 12/15 보고서 화면', () => {
  const v = nightView(N, D);
  assert.equal(signed(v.premarket.rows.find((r) => r.ticker === 'MSFT').calc), '+1.63%');
  const h = renderNight(v, IDX, { hasDaily: true });
  assertBalanced(h);
  const t = textOf(h);
  assert.doesNotMatch(t, bad);
  for (const w of ['1순위 행동', '레벨 표', 'If-Then', '국장 마감', '나스닥선물', '무효화 · 리스크']) assert.ok(t.includes(w), w);
  assert.ok(h.includes('data-active="1"'));
  assert.ok(h.includes('href="#/stock/NVDA"'));
});

test('섹션이나 값이 비어도 화면이 깨지지 않는다', () => {
  const empty = {
    ...structuredClone(N), top: null, futures: [], action: { code: null, text: null, notes: [] }, meta: { title: '', as_of: null },
    premarket: { rows: [{ ticker: 'A', price: null, change_pct: null, time: null }], notes: [] },
    levels: { rows: [{ ticker: 'A', price: null, val: null, gap_pct: null, vah: null, atr: null, stop: null, verdict: null, valuation: null }], notes: [] },
    strategy: { rows: [], notes: [] }, scenarios: [], risks: [], schedule: [], korea: [], report: [], pullback: [], closing: null,
  };
  const v = nightView(empty, D);
  for (const h of [renderNight(v, IDX), renderNight(v, {}), nightCard(v, 'over')]) {
    assertBalanced(h);
    assert.doesNotMatch(textOf(h), bad);
  }
});

test('홈에는 다음 아침 9시 전까지만', () => {
  const at = (s) => Date.parse(`${s}+09:00`);
  assert.equal(nightPhase('2026-12-21', '2026-12-21', at('2026-12-21T23:20:00')), 'tonight');
  assert.equal(nightPhase('2026-12-21', '2026-12-21', at('2026-12-22T07:00:00')), 'over');
  assert.equal(nightPhase('2026-12-21', '2026-12-21', at('2026-12-22T09:05:00')), '');
  assert.equal(nightPhase('2026-12-21', '2026-12-22', at('2026-12-22T08:00:00')), '', '새 브리핑이 있으면 숨김');
  assert.equal(nightPhase(null, '2026-12-22', at('2026-12-22T08:00:00')), '');
});

test('#/night 주소, 홈 카드, 아침 브리핑에서 이어지는 줄', async () => {
  assert.equal(parseRoute('#/night/2026-12-15').kind, 'night');
  const view = { innerHTML: '' };
  const root = { view, querySelector: () => view, querySelectorAll: () => [] };
  const app = createApp({ root, fetchJson: async (p) => readJson(p), now: () => Date.parse('2026-12-15T23:30:00+09:00') });
  await app.render('#/night');
  assert.ok(textOf(view.innerHTML).includes('미장 전 보고서'));
  await app.render('#/home');
  assert.ok(view.innerHTML.includes('href="#/night/2026-12-15"'));
  await app.render('#/briefing/2026-12-15');
  assert.ok(view.innerHTML.includes('href="#/night/2026-12-15"'));
  // 밤 보고서 목록이 아직 없는 옛 index.json 도 열린다
  const old = createApp({ root, fetchJson: async (p) => { const j = structuredClone(readJson(p)); if (p === 'data/index.json') { delete j.night; delete j.latest_night; } return j; } });
  await old.render('#/night');
  assertBalanced(view.innerHTML);
});
