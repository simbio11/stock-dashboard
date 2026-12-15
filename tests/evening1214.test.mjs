// 12/14 저녁 판 브리핑: 밸류 열·밸류에이션·고점/바닥 레이더·VAH 익절 신호를 앱이 쓰는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf, assertBalanced } from './helpers.mjs';
const flat = (h) => textOf(h).replace(/\s+/g, ' ');
import { renderDaily } from '../js/render/briefing.js';
import { renderStockDetail } from '../js/render/stock-detail.js';
import { stockCard } from '../js/render/stocks.js';
import { computePortfolio, briefingLevels } from '../js/portfolio.js';
import { todayTodos } from '../js/strategy.js';
import { morningSummary } from '../js/morning.js';
import { renderMorning } from '../js/render/morning.js';
import { normalize } from '../js/store.js';
import { briefingDigest } from '../js/ai/tools.js';

// 22:54 판(12/14 저녁)을 고정해 둔 것. 23:21 판은 tests/app-data1215.test.mjs
const d = readJson('tests/fixtures/briefing/2026-12-14-셋째판.json');
const idx = readJson('data/index.json');

test('브리핑 탭: 밸류에이션 표와 고점·바닥 레이더', () => {
  const html = renderDaily(d, idx);
  assertBalanced(html);
  const t = flat(html);
  assert.match(html, /id="valuation"/);
  assert.match(html, /id="radar"/);
  assert.match(t, /밸류에이션/);
  assert.match(t, /MU.*5\.8.*0\.01.*\+88%.*32%.*저평가/);
  assert.match(t, /점수 순위/);
  assert.match(t, /종합 중립\(경계 1\) · 고점 경계 1개 — 추격매수 자제/);
  assert.match(html, /radar-row radar-top/);
  assert.match(t, /VIX 23\.68/);
  assert.match(t, /익절 검토.*PG.*VAH 157\.25/);
  const vr = html.slice(html.indexOf('id="valuation"'), html.indexOf('id="radar"'));
  assert.ok(vr.length > 100 && !/🟢|🔴|▫️/.test(vr), '밸류 판정 이모지는 글자 배지로');
});

test('종목 카드·상세: 밸류 배지, 브리핑 밸류에이션 카드, 오늘 신호', () => {
  const pg = d.master_table.rows.find((r) => r.ticker === 'PG');
  const c = stockCard(pg, {});
  assert.match(c, /val-chip val-over">밸류 고평가/);
  assert.ok(!/val-chip/.test(stockCard(d.master_table.rows.find((r) => r.ticker === 'QLD'), {})), '지수·ETF는 밸류 없음');
  const h = renderStockDetail(d, 'NVDA', { fund: { status: 'nokey' } });
  assertBalanced(h);
  const t = flat(h);
  assert.match(t, /브리핑 밸류에이션/);
  assert.match(t, /PER\s*11\.8/);
  assert.match(t, /목표가 여력\s*\+83%/);
  assert.match(t, /애널리스트 buy \(65명\)/);
  assert.match(t, /오늘 신호.*이탈 경보/);
  const p = flat(renderStockDetail(d, 'PG', { fund: { status: 'nokey' } }));
  assert.match(p, /익절 검토 코스트 상단\(VAH 157\.25\) 도달/);
});

test('오늘 할 일: 내가 가진 종목에 VAH 익절 신호가 나면 익절 검토, 안 가진 종목은 없음', () => {
  const st = normalize({});
  const h = [{ id: 'a', ticker: 'PG', account: 'toss', qty: 10, avg: 150 }, { id: 'b', ticker: 'JPM', account: 'toss', qty: 1, avg: 300 }];
  const q = { PG: { price: 173.06 }, JPM: { price: 302.9 } };
  const pf = computePortfolio(h, q, { levels: briefingLevels(d) });
  const todos = todayTodos({ d, state: st, pf });
  const tp = todos.filter((x) => x.key.startsWith('tps-'));
  assert.deepEqual(tp.map((x) => x.ticker), ['PG']);
  assert.match(tp[0].text, /VAH \$157\.25/);
  assert.match(tp[0].text, /내 평단\(\+15\.4%\)/);
});

test('아침 요약: 고점·바닥 레이더 한 줄', () => {
  const m = morningSummary({ d, now: Date.parse('2026-12-14T23:00:00+09:00'), today: '2026-12-14' });
  assert.deepEqual(m.radar, { label: '중립(경계 1)', type: 'neutral', note: '고점 경계 1개 — 추격매수 자제' });
  assert.match(textOf(renderMorning(m)), /고점·바닥 레이더 중립\(경계 1\)/);
});

test('AI 비서 도구: 브리핑 밸류에이션·레이더·익절 기준가를 넘긴다', () => {
  const b = briefingDigest(d, ['NVDA', 'PG']);
  assert.deepEqual(b.valuation.map((x) => x.ticker).sort(), ['NVDA', 'PG']);
  assert.equal(b.valuation.find((x) => x.ticker === 'NVDA').target_upside_pct, 83);
  assert.equal(b.rows.find((x) => x.ticker === 'PG').valuation, '고평가');
  assert.equal(b.signals.find((x) => x.ticker === 'PG').level, 157.25);
  assert.equal(b.radar.overall, '중립(경계 1)');
  assert.ok(JSON.stringify(b).length < 12000);
});
