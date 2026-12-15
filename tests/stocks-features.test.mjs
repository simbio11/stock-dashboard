// 종목 탭 기능: 상세 화면, 손절가, 검색·정렬, 관심 종목 고정, 날짜별 판정 흐름
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, listJson, assertBalanced, textOf } from './helpers.mjs';
import { renderStocks, stopOf, distances, sortRows, applySearch } from '../js/render/stocks.js';
import { renderStockDetail, historyOf, analystFor, sparkline } from '../js/render/stock-detail.js';
import { createApp, parseRoute, memoryPrefs } from '../js/app.js';

const d = readJson('data/briefing/2026-12-11.json');
const all = listJson('data/briefing').map(readJson);

test('손절가: stop 값, 없으면 문장 속 숫자', () => {
  assert.equal(stopOf({ stop: 147.67, action: '' }), 147.67);
  assert.equal(stopOf({ stop: null, action: 'VAL 25.30 하회 — 신규 보류, 1,024.54 손절' }), 1024.54);
  assert.equal(stopOf({ stop: null, action: '보유 — 지지 확인' }), null);
  const html = renderStocks(d);
  assert.match(html, /stop-chip[^]*손절 <b>147\.67<\/b>/);
});

test('정렬: 지지선 가까운 순·저항선 가까운 순·이름 순', () => {
  const rows = d.master_table.rows;
  const bySup = sortRows(rows, 'support');
  const ds = bySup.map((r) => distances(r).support).filter((x) => x !== null);
  for (let i = 1; i < ds.length; i++) assert.ok(ds[i - 1] <= ds[i]);
  const byName = sortRows(rows, 'name');
  assert.equal(byName.length, rows.length);
  assert.deepEqual(sortRows(rows, 'brief').map((r) => r.ticker), rows.map((r) => r.ticker));
  const html = renderStocks(d, 'all', { sort: 'support' });
  assert.match(html, /지지선까지 \d/);
  assert.match(html, /<option value="#\/stocks\?s=support" selected>/);
});

test('관심 종목: 맨 위 고정, 관심 필터, 별 단추', () => {
  const html = renderStocks(d, 'all', { favs: ['KO', 'NVDA'] });
  assertBalanced(html);
  const firstCard = html.indexOf('<article');
  const koAt = html.indexOf('data-search="코카콜라 ko"');
  const pgAt = html.indexOf('data-search="p&amp;g pg"');
  assert.ok(koAt > firstCard && koAt < pgAt, '관심 종목이 먼저');
  assert.match(html, /data-fav="NVDA" aria-pressed="true"/);
  assert.match(html, /data-fav="PG" aria-pressed="false"/);
  const favOnly = renderStocks(d, 'fav', { favs: ['KO'] });
  assert.equal((favOnly.match(/<article/g) || []).length, 1);
  assert.match(renderStocks(d, 'fav', { favs: [] }), /별을 누르면/);
  const p = memoryPrefs();
  assert.equal(p.toggleFav('MU'), true);
  assert.deepEqual(p.favs(), ['MU']);
  assert.equal(p.toggleFav('MU'), false);
});

test('검색: 이름·티커로 카드 거르기', () => {
  const cards = [{ dataset: { search: '엔비디아 nvda' }, hidden: false }, { dataset: { search: '코카콜라 ko' }, hidden: false }];
  const empty = { hidden: true };
  const root = { querySelectorAll: (s) => (s.startsWith('.stock') ? cards : []), querySelector: () => empty };
  assert.equal(applySearch(root, '엔비'), 1);
  assert.equal(cards[1].hidden, true);
  assert.equal(applySearch(root, 'KO'), 1);
  assert.equal(applySearch(root, '없는종목'), 0);
  assert.equal(empty.hidden, false);
  assert.equal(applySearch(root, ''), 2);
  assert.match(renderStocks(d), /class="stock-search"/);
});

test('상세 화면: 주소, 애널·테마·눌림·베타, 날짜별 흐름', async () => {
  assert.deepEqual(parseRoute('#/stock/nvda'), { tab: 'stocks', kind: 'detail', ticker: 'NVDA', date: null, params: {} });
  assert.equal(parseRoute('#/stock/NVDA?d=2026-12-10').date, '2026-12-10');
  assert.match(analystFor(d.master_table.extra, 'MSFT'), /^목표 636\.55/);
  assert.equal(analystFor(d.master_table.extra, 'ZZZ'), '');
  const hist = historyOf(all, 'NVDA');
  assert.equal(hist.length, all.length);
  assert.ok(hist[0].date > hist[1].date, '최신 먼저');
  assert.match(sparkline(hist), /<polyline class="spark-line"/);
  const html = renderStockDetail(d, 'NVDA', { history: hist });
  assertBalanced(html);
  const t = textOf(html);
  for (const w of ['엔비디아', '손절가', '147.67', '반도체·AI', '눌림 매수 판정', '시장 민감도', '날짜별 판정 흐름']) assert.ok(t.includes(w), w);
  assert.match(renderStockDetail(d, 'ZZZ'), /종목표에는 없어서 판정·VAL·손절선·신호는 없어요/);
  // 카드에서 상세로 가는 링크
  assert.match(renderStocks(d), /href="#\/stock\/NVDA"/);
});

test('앱: 상세 화면은 지난 브리핑을 읽어 흐름을 그리고, 별은 목록에 반영', async () => {
  const view = { innerHTML: '' };
  const root = { querySelector: () => view, querySelectorAll: () => [] };
  const fetched = [];
  const prefs = memoryPrefs(['MSFT']);
  const app = createApp({ root, prefs, fetchJson: async (p) => { fetched.push(p); return readJson(p); } });
  await app.render('#/stock/NVDA');
  assert.ok(fetched.filter((p) => p.startsWith('data/briefing/')).length >= all.length);
  assert.match(view.innerHTML, /브리핑 \d+회/);
  await app.render('#/stocks');
  assert.match(view.innerHTML, /관심 종목<\/h3>/);
  // 별 표시한 MSFT가 목록 맨 앞 (가장 최근 브리핑 기준)
  assert.equal(view.innerHTML.match(/data-search="([^"]*)"/)[1], '마이크로소프트 msft');
});
