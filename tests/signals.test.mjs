// 개선 3: 신호 기록과 채점
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, listJson, textOf, assertBalanced } from './helpers.mjs';
import { scoreSignals, tickerSignals } from '../js/signals.js';
import { renderSignals, tickerScoreLines } from '../js/render/signals.js';
import { createApp, parseRoute } from '../js/app.js';

const all = listJson('data/briefing').map(readJson);
const mk = (date, rows, gate = 'yellow', pb = []) => ({
  date, regime: { gate: { signal: gate, label: '' } },
  master_table: { rows: rows.map(([ticker, price, action_type = 'hold']) => ({ ticker, price, action_type })) },
  pullback_candidates: { rows: pb.map(([ticker, price, verdict]) => ({ ticker, price, verdict })) },
});

test('맞음 기준: 매수는 오르면, 익절·이탈은 내리면', () => {
  const s = scoreSignals([
    mk('2026-01-01', [['A', 100, 'take_profit'], ['B', 50, 'alert'], ['QQQ', 500]], 'green', [['C', 10, '✅ 지금 분할매수 가능']]),
    mk('2026-01-02', [['A', 90], ['B', 55], ['QQQ', 510]], 'yellow', [['C', 11, '']]),
  ]);
  const by = Object.fromEntries(s.summary.map((x) => [x.kind, x.by[1]]));
  assert.deepEqual([by.take_profit.hits, by.take_profit.n], [1, 1]);
  assert.deepEqual([by.alert.hits, by.alert.n], [0, 1]);
  assert.deepEqual([by.buy.hits, by.buy.n], [1, 1]);
  assert.deepEqual([by.gate_go.hits, by.gate_go.n], [1, 1]);
  assert.ok(Math.abs(by.take_profit.avg - -10) < 1e-9);
});

test('직전 브리핑과 가격이 똑같은 값은 시작·결과로 쓰지 않는다', () => {
  const s = scoreSignals([
    mk('2026-01-01', [['A', 100, 'alert'], ['Z', 1]]),
    mk('2026-01-02', [['A', 100, 'alert'], ['Z', 2]]),
    mk('2026-01-03', [['A', 95], ['Z', 3]]),
  ]);
  const a = s.signals.filter((x) => x.ticker === 'A');
  assert.equal(a.length, 1, '1/2 신호는 가격이 그대로라 빠짐');
  assert.equal(a[0].fwd[1], null, '다음 값이 그대로면 결과 없음');
  assert.equal(a[0].fwd[3], null);
  assert.equal(s.skipped, 1);
});

test('실제 브리핑으로 채점 화면, 종목 상세 한 줄', () => {
  const s = scoreSignals(all);
  assert.ok(s.summary.length >= 3);
  assert.ok(Object.keys(s.sameCount).includes('QLD'), '12/4 고정 가격을 찾음');
  const html = renderSignals(s);
  assertBalanced(html);
  const t = textOf(html);
  assert.ok(t.includes('판정별 성적'));
  assert.ok(t.includes('눌림 매수 가능'));
  assert.ok(t.includes('표본이 적어'));
  assert.ok(!/NaN|undefined/.test(t));
  const mini = tickerScoreLines(tickerSignals(s, 'NVDA'));
  assert.ok(textOf(mini).includes('이 종목 판정 채점'));
  assert.equal(tickerScoreLines([]), '');
});

test('#/signals 주소와 브리핑 탭 세 칸', async () => {
  assert.deepEqual(parseRoute('#/signals').kind, 'signals');
  const view = { innerHTML: '' };
  const root = { view, querySelector: () => view, querySelectorAll: () => [] };
  const app = createApp({ root, fetchJson: async (p) => readJson(p) });
  await app.render('#/signals');
  assert.ok(view.innerHTML.includes('data-active="2"'));
  assert.ok(textOf(view.innerHTML).includes('신호 채점'));
  await app.render('#/briefing');
  assert.ok(view.innerHTML.includes('href="#/signals"'));
});
