// 12/14부터 브리핑에 들어온 새 필드를 앱이 쓰는지 (가짜 숫자로 본다)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf } from './helpers.mjs';
import { stopOf, stopIsVal, prevCloseOf, valLine, stockCard, priceDateText } from '../js/render/stocks.js';
import { computePortfolio, briefingLevels, atrStop } from '../js/portfolio.js';
import { marketBetas, riskSummary, groupOf } from '../js/risk.js';
import { priceDateLate, briefingChecks } from '../js/checks.js';
import { actionCode } from '../js/codes.js';
import { vixOf, morningSummary } from '../js/morning.js';
import { scoreSignals } from '../js/signals.js';
import { briefCaution, todayPlan } from '../js/today.js';
import { seedFromBriefing, createHub, changeOf } from '../js/live/hub.js';
import { normalize } from '../js/store.js';
import { renderDaily } from '../js/render/briefing.js';
import { renderStockDetail } from '../js/render/stock-detail.js';

const row = (over = {}) => ({ ticker: 'AAA', sector: '가짜 섹터', price: 103, change_pct: 3, val: 100, val_gap_pct: 3, atr14: 2, flow: null, support: [], resistance: [], action: '✅ VAL 지지 — 분할 매수 가능', action_type: 'buy', stop: null, ...over });
const brief = (rows, over = {}) => ({ date: '2026-01-05', weekday: '월', master_table: { price_date: '2026-01-02', rows }, regime: { items: [], gate: { signal: 'yellow', label: '매수기회' }, action: '게이트 매수기회 — 분할 매수 허용(추격 금지)', action_code: 'SPLIT_BUY' }, thermometer: { signal: 'yellow', label: '중립' }, ...over });

test('손절: 브리핑에 손절가가 없으면 VAL −3%, 단기채는 빼고, 옛 손절가는 그대로', () => {
  assert.equal(stopOf(row()), 97);
  assert.ok(stopIsVal(row()));
  assert.equal(stopOf(row({ ticker: 'SGOV', val: 100 })), null);
  assert.equal(stopOf({ ticker: 'X', stop: 50, action: '' }), 50);
  assert.equal(stopOf({ ticker: 'X', action: 'VAL 68.23 하회 — 66.18 손절', support: [], resistance: [] }), 66.18);
  assert.equal(stopOf({ ticker: 'X', action: '보유', support: [1], resistance: [2] }), null);
});

test('전일 종가: prev_close가 먼저, 없으면 전일비로 되짚기', () => {
  assert.equal(prevCloseOf(row({ prev_close: 99 })), 99);
  assert.equal(prevCloseOf(row({ price: 110, change_pct: 10 })), 100);
  assert.equal(prevCloseOf({ price: 10 }), null);
  const hub = createHub();
  seedFromBriefing(hub, brief([row({ price: 110, change_pct: 10 })]));
  const ch = changeOf(hub.get('AAA'));
  assert.equal(Math.round(ch.pct * 100) / 100, 10);
});

test('종목 카드: 새 모양은 VAL 한 줄·섹터·매수 배지, 가격 기준일 표시', () => {
  const html = stockCard(row());
  const t = textOf(html);
  assert.ok(t.includes('VAL 100'));
  assert.ok(t.includes('(+3.0%)'));
  assert.ok(t.includes('ATR14 2'));
  assert.ok(t.includes('전일비 +3.00%'));
  assert.ok(t.includes('가짜 섹터'));
  assert.ok(t.includes('분할 매수'));
  assert.ok(!html.includes('<span class="down">지지'));
  assert.ok(valLine(row({ val_gap_pct: -2 })).includes('class="down"'));
  assert.equal(priceDateText(brief([row()])), ' · 가격 1/2(금) 종가');
});

test('ATR 손절: 설정 배수 × ATR14를 브리핑 종가에서 빼고, 평단 기준이 먼저', () => {
  const d = brief([row()]);
  const levels = briefingLevels(d);
  assert.equal(atrStop(levels.AAA, 2), 99);
  const h = [{ id: 'a', ticker: 'AAA', account: 'toss', qty: 10, avg: 100, stop: null }];
  const q = { AAA: { price: 103, source: 'briefing' } };
  const pf = computePortfolio(h, q, { levels, atrMult: 2 });
  assert.equal(pf.rows[0].stop, 99);
  assert.equal(pf.rows[0].stopFrom, 'atr');
  const pf2 = computePortfolio(h, q, { levels, atrMult: 2, myStopPct: 10 });
  assert.equal(pf2.rows[0].stopFrom, 'avg');
  const pf3 = computePortfolio(h, q, { levels });
  assert.equal(pf3.rows[0].stopFrom, 'briefing');
  assert.equal(pf3.rows[0].stop, 97);
  assert.equal(normalize({ settings: { atrStopMult: '2.5' } }).settings.atrStopMult, 2.5);
  assert.equal(normalize({}).settings.atrStopMult, 0);
});

test('위험 요약: QQQ 기준 베타면 "나스닥100" 시나리오, 섹터로 묶기', () => {
  const d = brief([row({ ticker: 'AAA', sector: '가짜 섹터' }), row({ ticker: 'QLD', sector: '레버리지' })], {
    beta: { basis: 'QQQ', columns: ['β', '상관', '표본'], rows: [{ ticker: 'AAA', values: ['+0.50', '+0.40', '250일'] }, { ticker: 'QLD', values: ['+2.00', '+1.00', '250일'] }, { ticker: 'QQQ', values: ['—', '—', '—'] }] },
  });
  const m = marketBetas(d);
  assert.equal(m.basis, 'QQQ');
  assert.deepEqual(m.betas, { AAA: 0.5, QLD: 2, QQQ: 1 });
  assert.equal(groupOf('AAA', d), '가짜 섹터');
  assert.equal(groupOf('QLD', d), '나스닥100');
  const pf = { rows: [{ ticker: 'AAA', value: 1000, qty: 10, price: 100, stop: null }, { ticker: 'QLD', value: 1000, qty: 10, price: 100, stop: null }], total: { value: 2000 } };
  const rk = riskSummary(pf, d);
  assert.equal(rk.basis, 'QQQ');
  assert.equal(Math.round(rk.scenarios[0].amount), -250); // 1000×0.5×−10% + 1000×2×−10%
});

test('가격 기준일이 브리핑 날짜의 마지막 거래일보다 이르면 경고', () => {
  assert.equal(priceDateLate(brief([row()])), null); // 월요일 아침 → 금요일 종가가 맞다
  const late = brief([row()], { master_table: { price_date: '2025-12-31', rows: [row()] } });
  assert.deepEqual(priceDateLate(late), { priceDate: '2025-12-31', expected: '2026-01-02' });
  assert.ok(briefingChecks(late).some((c) => c.key === 'price-date' && c.level === 'warn'));
});

test('행동 코드: 오늘 할 일과 아침 요약에, "추격 금지"는 쉬라는 뜻으로 보지 않음', () => {
  const d = brief([row()]);
  assert.deepEqual(actionCode(d), { code: 'SPLIT_BUY', label: '분할 매수 허용 · 추격 금지', text: '게이트 매수기회 — 분할 매수 허용(추격 금지)' });
  assert.equal(actionCode({ regime: { action: 'x — 새 행동', action_code: 'NEW_CODE' } }).label, '새 행동');
  assert.equal(actionCode({ regime: { action: '옛 브리핑' } }), null);
  assert.equal(briefCaution(d), null);
  const m = morningSummary({ d, now: Date.parse('2026-01-05T08:00:00+09:00') });
  assert.equal(m.code.code, 'SPLIT_BUY');
  const st = normalize({});
  const plan = todayPlan({ d, state: st, pf: computePortfolio([], {}), quotes: {}, now: Date.parse('2026-01-05T08:00:00+09:00') });
  assert.ok(plan.facts.some((f) => f.key === 'code' && f.note === 'SPLIT_BUY'));
});

test('VIX: 지표표 → 미장 리뷰 표(두 칸씩) → 장세 ④ 글 순서로 찾기', () => {
  assert.deepEqual(vixOf({ indicators: [{ name: 'VIX', price: '20.0', change: '+1%', dir: 'up' }] }), { name: 'VIX', price: '20.0', change: '+1%', dir: 'up' });
  const fromTable = vixOf({ us_review: [{ blocks: [{ type: 'table', rows: [['다우', '1', '🔵 −1%', 'VIX', '23.25', '🔵 **−11.36%**']] }] }] });
  assert.deepEqual(fromTable, { name: 'VIX', price: '23.25', change: '−11.36%', dir: 'down' });
  const fromText = vixOf({ regime: { items: [{ text: 'VIX 18.5(01-02 · 전일 +3.1%)' }] } });
  assert.equal(fromText.price, '18.5');
  assert.equal(fromText.dir, 'up');
  assert.equal(vixOf({}), null);
});

test('신호 채점: signals[]가 있으면 그것만, 없으면 종목표 ✅도 매수 신호', () => {
  const b1 = brief([row({ ticker: 'AAA', price: 100 }), row({ ticker: 'BBB', price: 50, action_type: 'hold' })], { date: '2026-01-05' });
  const b2 = brief([row({ ticker: 'AAA', price: 110 }), row({ ticker: 'BBB', price: 40, action_type: 'hold' })], { date: '2026-01-06' });
  const auto = scoreSignals([b1, b2]).signals.filter((s) => s.kind === 'buy' && s.date === '2026-01-05');
  assert.deepEqual(auto.map((s) => [s.ticker, s.hit[1]]), [['AAA', true]]);
  const withList = { ...b1, signals: [{ ticker: 'BBB', kind: 'buy', price: 50, rule: '가짜 규칙' }] };
  const only = scoreSignals([withList, b2]).signals.filter((s) => s.date === '2026-01-05');
  assert.deepEqual(only.map((s) => [s.kind, s.ticker, s.hit[1], s.note]), [['buy', 'BBB', false, '가짜 규칙']]);
});

test('12/14 브리핑: 화면이 깨지지 않고 새 필드가 보임', () => {
  const d = readJson('data/briefing/2026-12-14.json');
  const idx = readJson('data/index.json');
  const t = textOf(renderDaily(d, idx));
  assert.ok(t.includes('SPLIT_BUY'));
  assert.ok(t.includes('어제 신호 채점'));
  assert.ok(t.includes('베타 매트릭스(QQQ 기준)'));
  const s = textOf(renderStockDetail(d, 'QLD'));
  assert.ok(s.includes('손절가(VAL−3%)'));
  assert.ok(s.includes('가격 12/11(금) 종가'));
  assert.doesNotMatch(s, /\bundefined\b|\bNaN\b/);
});

test('신호 채점: 시장 신호(MARKET)는 QQQ 가격으로 채점', () => {
  const b1 = brief([row({ ticker: 'QQQ', price: 100 })], { date: '2026-01-05', signals: [{ ticker: 'MARKET', kind: 'gate', price: null, rule: '가짜 게이트' }, { ticker: 'AAA', kind: 'buy', price: 10, rule: '가짜' }] });
  const b2 = brief([row({ ticker: 'QQQ', price: 105 }), row({ ticker: 'AAA', price: 9 })], { date: '2026-01-06' });
  const s = scoreSignals([b1, b2]).signals.filter((x) => x.date === '2026-01-05');
  assert.deepEqual(s.map((x) => [x.kind, x.ticker, x.price, x.hit[1]]), [['gate_go', 'QQQ', 100, true], ['buy', 'AAA', 10, false]]);
});

test('브리핑 화면: signals[]가 있으면 오늘 신호 목록, 없으면 안 보임', () => {
  const idx = { daily: [{ date: '2026-01-05', weekday: '월' }], weekly: [] };
  const base = readJson('data/briefing/2026-12-11.json');
  const fake = { ...base, date: '2026-01-05', signals: [{ ticker: 'MARKET', kind: 'gate', rule: '가짜 게이트 규칙' }, { ticker: 'AAA', kind: 'alert', rule: '가짜 이탈' }], signals_note: '가짜 메모' };
  const t = textOf(renderDaily(fake, idx));
  assert.ok(t.includes('오늘 신호'));
  assert.ok(t.includes('시장 전체') && t.includes('가짜 게이트 규칙') && t.includes('가짜 메모'));
  assert.ok(t.includes('VAL 이탈·신규 보류'));
  assert.ok(!textOf(renderDaily({ ...base, date: '2026-01-05' }, idx)).includes('오늘 신호'));
});
