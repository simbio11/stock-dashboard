// 개선 3: 신호 기록과 채점
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, listJson, readLiveJson, textOf, assertBalanced } from './helpers.mjs';
import { scoreSignals, tickerSignals, archiveDays, relStats, summarize, filterSignals } from '../js/signals.js';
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
  assert.ok(t.includes('매수 가능'));
  assert.ok(t.includes('표본이 적어'));
  assert.ok(!/NaN|undefined/.test(t));
  const mini = tickerScoreLines(tickerSignals(s, 'NVDA'));
  assert.ok(textOf(mini).includes('이 종목 판정 채점'));
  assert.equal(tickerScoreLines([]), '');
});

test('#/signals 주소와 브리핑 탭 네 칸', async () => {
  assert.deepEqual(parseRoute('#/signals').kind, 'signals');
  const view = { innerHTML: '' };
  const root = { view, querySelector: () => view, querySelectorAll: () => [] };
  const app = createApp({ root, fetchJson: async (p) => readJson(p) });
  await app.render('#/signals');
  assert.ok(view.innerHTML.includes('data-active="3"'));
  assert.ok(textOf(view.innerHTML).includes('신호 채점'));
  await app.render('#/briefing');
  assert.ok(view.innerHTML.includes('href="#/signals"'));
});

test('QQQ와의 차이: 같은 기간 QQQ 등락을 빼고, QQQ 값이 없으면 비교하지 않는다', () => {
  const s = scoreSignals([
    mk('2026-01-05', [['A', 100, 'alert'], ['QQQ', 500, 'take_profit']]),
    mk('2026-01-06', [['A', 104, 'alert'], ['QQQ', 510]]),
    mk('2026-01-07', [['A', 110], ['B', 5]]),
  ]);
  const [a1, q, a2] = ['2026-01-05|A', '2026-01-05|QQQ', '2026-01-06|A'].map((k) => s.signals.find((x) => `${x.date}|${x.ticker}` === k && !x.kind.startsWith('gate')));
  assert.ok(Math.abs(a1.fwd[1].rel - 2) < 1e-9, '+4% − QQQ +2%');
  assert.equal(q.fwd[1].rel, null, 'QQQ 자신은 비교하지 않음');
  assert.equal(a2.fwd[1].rel, null, 'QQQ 가격이 없는 날');
  assert.deepEqual([a1.first, a2.first], [true, false], '이어진 신호는 처음 것만');
  assert.equal(filterSignals(s.signals, { first: true }).filter((x) => x.ticker === 'A').length, 1);
});

test('또렷한 차이는 날짜 수가 충분하고 흔들림보다 클 때만', () => {
  const list = (days, per, f) => Array.from({ length: days * per }, (_, i) => ({ date: `d${Math.floor(i / per)}`, fwd: { 1: { rel: f(i) }, 3: { rel: f(i) } } }));
  assert.equal(relStats(list(12, 1, (i) => 2 + (i % 2) * 0.5), 1).clear, true);
  assert.equal(relStats(list(2, 60, () => 2), 1).clear, false, '하루에 60개여도 이틀이면 이르다');
  assert.equal(relStats(list(12, 1, (i) => 2 + (i % 2) * 0.5), 3).clear, false, '3번 뒤는 기간이 겹쳐 표본을 1/3로 본다');
  assert.equal(relStats(list(20, 1, (i) => (i % 2 ? 5 : -4)), 1).clear, false);
  assert.equal(relStats([], 1).avg, null);
});

test('브리핑이 길게 빠진 구간은 이어 붙이지 않는다', () => {
  const s = scoreSignals([mk('2026-01-05', [['A', 100, 'alert'], ['Z', 1]]), mk('2026-02-05', [['A', 90], ['Z', 2]])]);
  assert.equal(s.signals.find((x) => x.ticker === 'A').fwd[1], null);
});

test('9~11월 보관본: 가격과 판정만 있고, 12월 브리핑과 이어서 센다', () => {
  const a = readLiveJson('data/signal-archive.json');
  const dates = a.days.map((x) => x.date);
  assert.deepEqual(dates, [...new Set(dates)].sort());
  assert.ok(dates.at(-1) < '2026-12-01', '12월부터는 브리핑 파일을 쓴다');
  // 문장이 하나도 없어야 한다 (공개 리포라 행동 계획·비중 글은 넣지 않음)
  for (const d of a.days) {
    assert.deepEqual(Object.keys(d).filter((k) => !['date', 'master', 'pullback', 'gate'].includes(k)), []);
    for (const r of d.master) { assert.deepEqual(Object.keys(r), ['ticker', 'price', 'action_type']); assert.match(r.ticker, /^[A-Z][A-Z0-9.\-]{0,9}$/); assert.match(r.action_type, /^[a-z_]+$/); assert.ok(r.price > 0); }
    for (const r of d.pullback) assert.deepEqual(Object.keys(r), ['ticker', 'price', 'buy']);
  }
  const s = scoreSignals([...archiveDays(a), ...all]);
  assert.equal(s.from, dates[0]);
  assert.ok(s.signals.some((x) => x.archive && x.kind === 'buy') && s.signals.some((x) => !x.archive));
  assert.ok(s.signals.filter((x) => x.archive && x.date === dates.at(-1)).some((x) => x.fwd[1] && x.fwd[1].date >= '2026-12-01'), '11/30 신호는 12/1 가격으로');
  for (const opt of [{}, { period: 'old' }, { period: 'new', first: true }, { period: '이상한값' }]) {
    const h = renderSignals(s, opt);
    assertBalanced(h);
    assert.ok(!/NaN|undefined|Infinity/.test(textOf(h)));
    assert.ok(textOf(h).includes('QQQ보다'));
  }
  const old = renderSignals(s, { period: 'old' });
  assert.ok(old.includes('href="#/signals?p=old&first=1"') || old.includes('href="#/signals?p=old&amp;first=1"'));
  assert.ok(!old.includes('#/briefing/2026-1'), '보관본 날짜는 전체 브리핑이 없으니 잇지 않는다');
  assert.ok(summarize(filterSignals(s.signals, { period: 'old' })).find((x) => x.kind === 'buy').count >= 90);
});
