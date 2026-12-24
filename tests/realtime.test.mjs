// 실제 시세 표시: 장 상태, 값의 출처·시각 표시, 중계 서버 없이 TradingView 위젯
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf } from './helpers.mjs';
import { usMarket, tvOverviewUrl, tvQuoteUrl, TV_OVERVIEW_TABS } from '../js/live/markets.js';
import { freshness, srcBadge, quoteTile } from '../js/render/live-parts.js';
import { renderChartList, renderChartDetail } from '../js/render/chart.js';
import { createHub, seedFromBriefing } from '../js/live/hub.js';

const d = readJson('data/briefing/2026-12-11.json');
const T = (s) => Date.parse(s);

test('미국 장 상태 (뉴욕 시각)', () => {
  assert.equal(usMarket(T('2026-12-11T15:00:00Z')), 'open'); // 금 10:00 ET
  assert.equal(usMarket(T('2026-12-11T12:00:00Z')), 'pre');
  assert.equal(usMarket(T('2026-12-11T22:00:00Z')), 'post');
  assert.equal(usMarket(T('2026-12-12T01:05:00Z')), 'closed'); // 금 20:05 ET
  assert.equal(usMarket(T('2026-12-12T16:00:00Z')), 'closed'); // 토요일
});

test('값의 출처·시각: 실시간 / 종가 날짜 / 브리핑 날짜 / 지연', () => {
  const open = T('2026-12-11T15:05:00Z');
  assert.equal(freshness({ source: 'finnhub', price: 1, ts: T('2026-12-11T15:04:00Z') }, null, open).kind, 'live');
  assert.deepEqual(freshness({ source: 'finnhub', price: 1, ts: T('2026-12-11T14:35:00Z') }, null, open), { kind: 'late', text: '23:35 체결' });
  assert.deepEqual(freshness({ source: 'finnhub', price: 1, ts: T('2026-12-11T14:00:00Z') }, null, open), { kind: 'off', text: '프리마켓 23:00' });
  const sat = T('2026-12-12T01:05:00Z');
  const close = freshness({ source: 'finnhub', price: 1, ts: T('2026-12-11T21:00:00Z') }, null, sat);
  assert.deepEqual(close, { kind: 'close', text: '종가 12/11' });
  assert.equal(freshness({ source: 'coinbase', price: 1 }, null, sat).kind, 'live');
  assert.equal(freshness({ source: 'briefing', price: 1, ts: T('2026-12-11T00:00:00+09:00') }, null, sat).text, '브리핑 12/11');
  assert.equal(freshness({ source: 'relay', price: 1, delay: 20 }).text, '20분 지연');
  assert.match(srcBadge({ source: 'finnhub', price: 1, ts: T('2026-12-11T21:00:00Z') }, null, sat), /src-close">종가 12\/11/);
  // 브리핑 값으로 채운 칸에는 브리핑 날짜를 붙인다
  assert.match(quoteTile('^KS11', '코스피', null, { fallback: { price: '5,133.45', change: '-4.07%', dir: 'down', date: '2026-12-11' } }), /브리핑 12\/11/);
});

test('TradingView 위젯 주소: 키·서버 없이 지수·환율', () => {
  const u = tvOverviewUrl({ theme: 'dark' });
  assert.match(u, /^https:\/\/www\.tradingview-widget\.com\/embed-widget\/market-overview\/\?locale=kr#/);
  const cfg = JSON.parse(decodeURIComponent(u.split('#')[1]));
  assert.equal(cfg.colorTheme, 'dark');
  assert.deepEqual(cfg.tabs, TV_OVERVIEW_TABS);
  assert.ok(cfg.tabs.flatMap((t) => t.symbols).some((x) => x.s === 'FX_IDC:USDKRW'));
  assert.equal(JSON.parse(decodeURIComponent(tvQuoteUrl('^GSPC').split('#')[1])).symbol, 'FOREXCOM:SPXUSD');
});

test('차트 탭: 중계 서버 없으면 위젯 + 위젯에 없는 지표만 브리핑 값', () => {
  const hub = createHub();
  seedFromBriefing(hub, d);
  const now = T('2026-12-12T01:05:00Z');
  const html = renderChartList(d, { quotes: hub.snapshot(), status: {}, settings: { finnhubKey: 'k' }, holdings: [{ ticker: 'QLD' }], now });
  assert.match(html, /market-overview/);
  assert.match(textOf(html), /미국 장 마감/);
  assert.match(html, /data-q="\^KS11"/);
  assert.doesNotMatch(html, /data-q="\^GSPC"/); // S&P는 위젯이 보여 줌
  assert.match(textOf(html), /브리핑 12\/11/);
  const withRelay = renderChartList(d, { quotes: hub.snapshot(), status: {}, settings: { relayUrl: 'https://x.example' }, now });
  assert.doesNotMatch(withRelay, /market-overview/);
  assert.match(withRelay, /data-q="\^GSPC"/);
  // 상세: 시장 지표는 브리핑 숫자 대신 TradingView 현재가, 차트는 5분봉
  const det = renderChartDetail(d, '^GSPC', { quotes: hub.snapshot() });
  assert.match(det, /single-quote/);
  assert.doesNotMatch(det, /q-price/);
  assert.match(renderChartDetail(d, 'NVDA', { quotes: hub.snapshot() }), /interval=5/);
});
