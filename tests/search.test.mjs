// 브리핑 밖 종목 찾기·넣기 (가짜 응답으로만 시험)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, assertBalanced, textOf } from './helpers.mjs';
import { normSymbol, localSearch, searchSymbols, readNames, saveName, tidyName, NAMES_KEY } from '../js/symbols.js';
import { useSavedNames, nameOf } from '../js/names.js';
import { renderStocks, symResults } from '../js/render/stocks.js';
import { renderStockDetail } from '../js/render/stock-detail.js';
import { createApp, memoryPrefs, wantedStocks } from '../js/app.js';
import { createHub } from '../js/live/hub.js';

const d = readJson('data/briefing/2026-12-11.json');
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const reply = (status, body) => async () => ({ status, ok: status >= 200 && status < 300, json: async () => body });

test('티커 모양 다듬기', () => {
  assert.equal(normSymbol(' pltr '), 'PLTR');
  assert.equal(normSymbol('brk.b'), 'BRK.B');
  assert.equal(normSymbol('삼성'), '');
  assert.equal(normSymbol('1ABC'), '');
  assert.equal(tidyName('PALANTIR TECHNOLOGIES INC-A'), 'Palantir Technologies Inc-A');
  assert.equal(tidyName('Already Mixed'), 'Already Mixed');
});

test('키 없이: 한글 이름으로 찾고, 친 티커는 그대로 넣을 수 있다', async () => {
  const ko = localSearch('팔란');
  assert.equal(ko[0].symbol, 'PLTR');
  const r = await searchSymbols('zzzq', { key: '' });
  assert.equal(r.status, 'nokey');
  assert.deepEqual(r.items.map((x) => x.symbol), ['ZZZQ']);
  assert.ok(r.items[0].typed);
});

test('Finnhub 검색: 미국 종목만, 이름 다듬기, 같은 말은 다시 묻지 않음', async () => {
  let calls = 0;
  let url = '';
  const body = { count: 3, result: [
    { description: 'PALANTIR TECHNOLOGIES INC-A', displaySymbol: 'PLTR', symbol: 'PLTR', type: 'Common Stock' },
    { description: 'PALANTIR TECH', displaySymbol: '0QZI.IL', symbol: '0QZI.IL', type: 'Common Stock' },
    { description: 'FAKE LEVERAGED ETF', displaySymbol: 'FAKX', symbol: 'FAKX', type: 'ETP' },
  ] };
  const fetchFn = async (u) => { calls += 1; url = u; return reply(200, body)(); };
  const cache = new Map();
  const r = await searchSymbols('fakx', { key: 'k', fetchFn, cache });
  assert.equal(r.status, 'ok');
  assert.match(url, /\/search\?q=fakx&exchange=US&token=k/);
  const syms = r.items.map((x) => x.symbol);
  assert.ok(syms.includes('FAKX'));
  assert.ok(!syms.includes('0QZI.IL'));
  assert.equal(r.items.find((x) => x.symbol === 'FAKX').type, 'ETF');
  assert.equal(r.items.find((x) => x.symbol === 'PLTR').name, '팔란티어', '한글 이름이 있으면 그걸로');
  await searchSymbols('FAKX', { key: 'k', fetchFn, cache });
  assert.equal(calls, 1);
});

test('Finnhub 오류: 키 틀림·한도·연결 실패에도 입력 티커는 남는다', async () => {
  assert.equal((await searchSymbols('abc', { key: 'k', fetchFn: reply(401, {}) })).status, 'badkey');
  assert.equal((await searchSymbols('abc', { key: 'k', fetchFn: reply(429, {}) })).status, 'limit');
  const r = await searchSymbols('abc', { key: 'k', fetchFn: async () => { throw new Error('off'); } });
  assert.equal(r.status, 'error');
  assert.equal(r.items[0].symbol, 'ABC');
});

test('이름 저장: 새 키(sd.names)에, 관심 종목 키(favs)는 건드리지 않음', () => {
  const s = memStore();
  s.setItem('favs', '["NVDA"]');
  saveName(s, 'fakx', 'Fake Leveraged ETF');
  saveName(s, 'ABC', 'ABC');
  assert.deepEqual(readNames(s), { FAKX: 'Fake Leveraged ETF' });
  assert.equal(s.getItem('favs'), '["NVDA"]');
  assert.ok(s.m.has(NAMES_KEY));
  useSavedNames(readNames(s));
  assert.equal(nameOf('FAKX'), 'Fake Leveraged ETF');
  useSavedNames({});
});

test('검색 결과 목록: 넣기 단추, 이미 넣은 건 보기, 종목표에 있는 건 빼기', () => {
  const res = { status: 'nokey', items: [{ symbol: 'NVDA', name: '엔비디아' }, { symbol: 'FAKX', name: 'Fake ETF', type: 'ETF' }, { symbol: 'ZZZQ', name: '', typed: true }] };
  const html = symResults(res, { favs: ['ZZZQ'], inTable: new Set(['NVDA']), query: 'z' });
  assertBalanced(html);
  assert.ok(!html.includes('data-add-sym="NVDA"'));
  assert.match(html, /data-add-sym="FAKX" data-name="Fake ETF"/);
  assert.match(html, /href="#\/stock\/ZZZQ">넣음 · 보기/);
  assert.match(textOf(html), /Finnhub 키를 넣으면 미국 상장 종목 전체에서 찾아요/);
  assert.equal(symResults(res, { query: '' }), '');
});

test('종목 탭: 브리핑 밖 관심 종목 칸, 관심 필터 수에 포함, 실시간 시세 자리', () => {
  const quotes = { FAKX: { price: 12.5, prev: 12, source: 'finnhub', at: 1 } };
  const html = renderStocks(d, 'all', { favs: ['NVDA', 'FAKX'], quotes });
  assertBalanced(html);
  assert.match(html, /브리핑 밖 관심 종목/);
  assert.match(html, /class="stock xfav up" data-q="FAKX"/);
  assert.match(html, /data-sym-results/);
  assert.match(html, /관심<b>2<\/b>/);
  const fav = renderStocks(d, 'fav', { favs: ['FAKX'] });
  assert.match(fav, /브리핑 밖 관심 종목/);
  assert.ok(!fav.includes('카드 오른쪽 위 별을 누르면'));
  const none = renderStocks(d, 'all', { favs: ['NVDA'] });
  assert.ok(!none.includes('브리핑 밖 관심 종목'));
});

test('브리핑 밖 종목 상세: 시세·기업 지표·차트 링크, 판정은 없다고 알림', () => {
  const html = renderStockDetail(d, 'FAKX', { fav: true, quote: { price: 12.5, prev: 13, source: 'finnhub', at: 1 } });
  assertBalanced(html);
  assert.match(html, /data-fund="FAKX" data-price="12.5"/);
  assert.match(html, /href="#\/chart\/FAKX"/);
  assert.match(html, /data-q="FAKX"/);
  assert.match(html, /data-fav="FAKX" aria-pressed="true"/);
  const t = textOf(html);
  assert.ok(t.includes('검색해서 넣은 관심 종목'));
  assert.ok(!/undefined|NaN/.test(t));
  const off = renderStockDetail(d, 'FAKX', {});
  assert.match(off, /data-fund="FAKX">/);
  assert.match(textOf(off), /별을 누르면 관심 종목에 넣어/);
});

test('앱: 넣은 종목은 실시간 구독 대상이고 상세 화면이 열린다', async () => {
  assert.ok(wantedStocks({ holdings: [], strategy: { plans: [] } }, ['FAKX']).includes('FAKX'));
  const view = { innerHTML: '' };
  const root = { querySelector: (s) => (s === '#view' ? view : null), querySelectorAll: () => [] };
  const hub = createHub();
  const app = createApp({ root, hub, prefs: memoryPrefs(['FAKX']), fetchJson: async (p) => readJson(p) });
  await app.render('#/stock/FAKX');
  assert.match(view.innerHTML, /종목표에는 없어서/);
  await app.render('#/stocks');
  assert.match(view.innerHTML, /브리핑 밖 관심 종목/);
});
