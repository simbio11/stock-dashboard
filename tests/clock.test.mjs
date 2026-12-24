// 미국 장 시간: 일찍 끝나는 날, 밤 세션(한국 낮 거래), 정규장 밖 체결을 어느 날 등락으로 세는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf } from './helpers.mjs';
import { NYSE_EARLY, NYSE_HOLIDAYS, tradingDay, usMarket, usSession, usClock, lastSessionDate, nextUsOpen, seoulTime, prevSession } from '../js/live/markets.js';
import { createHub, seedFromBriefing, changeOf, dayChangeOf } from '../js/live/hub.js';
import { connectFinnhub } from '../js/live/sources.js';
import { freshness } from '../js/render/live-parts.js';
import { renderChartList } from '../js/render/chart.js';
import { renderMorning } from '../js/render/morning.js';
import { morningSummary } from '../js/morning.js';
import { todayPlan } from '../js/today.js';
import { computePortfolio, pfFields } from '../js/portfolio.js';
import { dayInfo, liveContext } from '../js/app.js';
import { createStore } from '../js/store.js';

const d = readJson('data/briefing/2026-12-11.json');
const T = (s) => Date.parse(s);
const line = (now) => textOf(renderChartList(null, { now: T(now) }).match(/<p class="mkt-line[\s\S]*?<\/p>/)[0]).replace(/\s+/g, ' ').trim();

test('일찍 끝나는 날: 뉴욕 13시(한국 새벽 3시)에 정규장이, 17시에 애프터마켓이 끝난다', () => {
  assert.equal(usMarket(T('2026-12-25T02:59:00+09:00')), 'open');
  assert.equal(usMarket(T('2026-12-25T03:00:00+09:00')), 'post');
  assert.equal(usMarket(T('2026-12-24T18:30:00Z')), 'post'); // 고치기 전엔 open
  assert.equal(usMarket(T('2026-12-25T07:00:00+09:00')), 'closed');
  assert.equal(usMarket(T('2026-12-23T20:59:00Z')), 'open'); // 보통 날은 16시까지
  assert.equal(usMarket(T('2027-11-26T18:00:00Z')), 'post');
  for (const day of NYSE_EARLY) assert.ok(tradingDay(day), `${day}는 거래일이어야 한다`);
  for (const day of NYSE_HOLIDAYS) assert.ok(![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay()), `${day}는 평일이어야 한다`);
});

test('밤 세션: 한국 11시~18시, 다음 날이 거래일일 때만', () => {
  assert.equal(usMarket(T('2026-12-23T10:59:00+09:00')), 'closed'); // 20~21시(뉴욕)는 쉰다
  assert.equal(usMarket(T('2026-12-23T11:00:00+09:00')), 'night');
  assert.equal(usMarket(T('2026-12-23T17:59:00+09:00')), 'night');
  assert.equal(usMarket(T('2026-12-23T18:00:00+09:00')), 'pre');
  assert.equal(usSession(T('2026-12-23T11:00:00+09:00')).date, '2026-12-23'); // 밤 9시부터는 다음 거래일 것
  assert.equal(usMarket(T('2026-12-25T11:30:00+09:00')), 'closed'); // 성탄 전날 밤에는 없다
  assert.equal(usMarket(T('2026-12-26T11:30:00+09:00')), 'closed'); // 금요일 밤
  assert.equal(usMarket(T('2026-12-28T11:00:00+09:00')), 'night'); // 일요일 21시부터
  assert.equal(usMarket(T('2027-01-18T11:30:00+09:00')), 'closed'); // 킹 목사 날 전날 밤
  assert.equal(usMarket(T('2027-01-19T11:30:00+09:00')), 'night'); // 휴장일 밤에는 열린다
  assert.equal(usMarket(T('2027-07-01T10:30:00+09:00')), 'night'); // 서머타임에는 한 시간 이르다
  assert.equal(usMarket(T('2026-12-04T11:30:00+09:00')), 'closed'); // 23시간 거래가 시작되기 전
  assert.equal(usMarket(T('2026-12-07T11:30:00+09:00')), 'night'); // 첫 밤 세션
  assert.equal(lastSessionDate(T('2026-12-28T11:30:00+09:00')), '2026-12-24');
  assert.equal(prevSession('2026-12-28'), '2026-12-24');
  assert.equal(new Date(nextUsOpen(T('2026-12-28T11:30:00+09:00'))).toISOString(), '2026-12-28T14:30:00.000Z');
  assert.equal(seoulTime(T('2026-12-28T18:00:00+09:00')), '오후 6:00');
});

test('화면 글: 오늘 일찍 끝난다고 알리고, 낮 거래를 장 마감이라고 하지 않는다', () => {
  assert.match(line('2026-12-24T19:30:00+09:00'), /^미국 프리마켓 ?다음 정규장은 12\/24\(목\) 밤 11:30이에요\. 그날은 새벽 3:00에 일찍 끝나요\./);
  assert.match(line('2026-12-25T01:00:00+09:00'), /^미국 정규장 열림 ?오늘은 새벽 3:00에 일찍 끝나요\./);
  assert.match(line('2026-12-23T23:40:00+09:00'), /^미국 정규장 열림 ?오전 6:00까지예요\./);
  assert.match(line('2026-12-25T03:30:00+09:00'), /^미국 애프터마켓 ?다음 정규장은 12\/28\(월\) 밤 11:30이에요\. 지금 거래는 오전 7:00까지예요\./);
  const night = line('2026-12-28T13:00:00+09:00');
  assert.match(night, /^미국 낮 거래\(주간거래\)/);
  assert.match(night, /오후 6:00까지예요\. 무료 시세에는 정규장 밖 체결이 없을 수 있어요/);
  assert.doesNotMatch(night, /마감|종가예요/);
  assert.match(line('2026-12-26T13:00:00+09:00'), /^미국 장 마감 ?다음 정규장은 12\/28\(월\) 밤 11:30이에요\.$/);
  // 아침 요약과 오늘 할 일
  const m = morningSummary({ d, now: T('2026-12-24T19:30:00+09:00') });
  assert.match(textOf(renderMorning(m)), /미국 프리마켓 · 다음 개장 12\/24\(목\) 밤 11:30 · 새벽 3:00에 일찍 끝나요/);
  const st = createStore().get();
  const note = (now) => todayPlan({ d, state: st, pf: computePortfolio([], {}), now: T(now) }).marketNote;
  assert.equal(note('2026-12-24T19:30:00+09:00'), '다음 미국 정규장: 12/24(목) 밤 11:30 (새벽 3:00에 일찍 끝나요)');
  assert.equal(note('2026-12-25T01:00:00+09:00'), '미국 정규장 중이에요. 새벽 3:00에 일찍 끝나요.');
  assert.equal(note('2026-12-23T23:40:00+09:00'), '미국 정규장 중이에요. 오전 6:00에 끝나요.');
  assert.equal(usClock(T('2026-12-26T13:00:00+09:00')).early, '');
});

test('값의 이름표: 체결 시각이 말해 주는 것만 적는다', () => {
  const f = (ts, now) => freshness({ source: 'finnhub', price: 1, ts: T(ts) }, null, T(now)).text;
  assert.equal(f('2026-12-24T18:00:00Z', '2026-12-25T10:00:00+09:00'), '종가 12/24'); // 일찍 끝난 날 종가
  assert.equal(f('2026-12-24T21:00:00Z', '2026-12-25T10:00:00+09:00'), '종가 12/24'); // 16시로 찍혀 와도
  assert.equal(f('2026-12-24T17:59:00Z', '2026-12-25T10:00:00+09:00'), '종가 12/24');
  assert.equal(f('2026-12-24T16:00:00Z', '2026-12-25T10:00:00+09:00'), '12/24 01:00 체결'); // 장중에 끊긴 값은 종가가 아니다
  assert.equal(f('2026-12-28T03:00:00Z', '2026-12-28T12:05:00+09:00'), '낮 거래 12:00');
  assert.equal(f('2026-12-28T10:00:00Z', '2026-12-28T19:05:00+09:00'), '프리마켓 19:00');
  assert.equal(f('2026-12-24T19:00:00Z', '2026-12-28T12:05:00+09:00'), '애프터마켓 12/24');
  assert.equal(f('2026-12-24T18:00:00Z', '2026-12-28T12:05:00+09:00'), '종가 12/24'); // 밤 세션 체결이 안 들어오면 종가 그대로
});

const row = (hub, ticker = 'NVDA', day) => computePortfolio([{ id: 'a', ticker, account: 'toss', qty: 10, avg: 100, stop: null }], hub.snapshot(), { day });
const info = (now) => dayInfo(null, T(now));

test('정규장 밖 체결은 직전 종가와 견주고, 계좌의 하루 손익은 마지막 정규장 것으로 남는다', () => {
  let now = T('2026-12-23T12:00:00+09:00');
  const hub = createHub({ now: () => now });
  hub.set('NVDA', { price: 110, prev: 100, source: 'finnhub', ts: T('2026-12-22T21:00:00Z') }); // 12/22 종가, 전일 종가
  hub.set('NVDA', { price: 121, source: 'finnhub', ts: now }); // 밤 세션 체결
  const q = hub.get('NVDA');
  assert.equal(Math.round(changeOf(q).pct * 100) / 100, 10); // 110 → 121. 이틀 치(21%)가 아니다
  assert.equal(dayChangeOf(q).date, '2026-12-22');
  const pf = row(hub, 'NVDA', info('2026-12-23T12:00:00+09:00'));
  assert.equal(pf.dayWord, '12/22(화)');
  assert.equal(pf.total.value, 1210);
  assert.equal(pf.total.dayPl, 100);
  assert.equal(Math.round(pf.total.dayPct * 100) / 100, 10);
  // 정규장이 열리면 그날 것으로 넘어간다 (전일 종가를 다시 받기 전에도)
  now = T('2026-12-23T23:31:00+09:00');
  hub.set('NVDA', { price: 115.5, source: 'finnhub', ts: now });
  assert.equal(Math.round(changeOf(hub.get('NVDA')).pct * 100) / 100, 5);
  const open = row(hub, 'NVDA', info('2026-12-23T23:31:00+09:00'));
  assert.equal(open.dayWord, '오늘');
  assert.equal(open.total.dayPl, 55);
});

test('종가를 모르면 등락을 만들지 않고, 뒤늦게 온 종가는 견줄 값으로만 쓴다', () => {
  const now = T('2026-12-28T12:00:00+09:00');
  const hub = createHub({ now: () => now });
  hub.set('NVDA', { price: 121, source: 'finnhub', ts: now });
  assert.equal(changeOf(hub.get('NVDA')), null);
  hub.set('NVDA', { price: 110, prev: 100, source: 'finnhub', ts: T('2026-12-24T18:00:00Z') });
  assert.equal(hub.get('NVDA').price, 121); // 새 체결을 옛 종가로 덮지 않는다
  assert.equal(hub.get('NVDA').prev, 110);
  assert.equal(dayChangeOf(hub.get('NVDA')).date, '2026-12-24');
  // 개장 직후 첫 체결 뒤에 어제 종가가 와도 오늘 등락을 셀 수 있고, 늦게 온 옛 체결은 흘려보낸다
  const first = createHub({ now: () => now });
  first.set('NVDA', { price: 121, source: 'finnhub', ts: T('2026-12-28T14:30:05Z') });
  first.set('NVDA', { price: 110, prev: 100, source: 'finnhub', ts: T('2026-12-24T18:00:00Z') });
  assert.deepEqual([first.get('NVDA').price, first.get('NVDA').prev, first.get('NVDA').reg.date], [121, 110, '2026-12-28']);
  assert.equal(first.set('NVDA', { price: 119, source: 'finnhub', ts: T('2026-12-28T14:30:04Z') }), false);
  // 마감 직후 체결보다 뒤에 온 공식 종가가 이긴다
  const shut = createHub({ now: () => now });
  shut.set('NVDA', { price: 109, source: 'finnhub', ts: T('2026-12-24T18:00:20Z') });
  shut.set('NVDA', { price: 110, prev: 100, source: 'finnhub', ts: T('2026-12-24T18:00:00Z') });
  assert.equal(shut.get('NVDA').price, 110);
  // 장중에 끊긴 값은 종가가 아니다
  const cut = createHub({ now: () => now });
  cut.set('NVDA', { price: 108, prev: 100, source: 'finnhub', ts: T('2026-12-24T16:00:00Z') });
  cut.set('NVDA', { price: 121, source: 'finnhub', ts: now });
  assert.equal(changeOf(cut.get('NVDA')), null);
});

test('브리핑 종가로도 견준다. 오늘 체결이 없는 종목의 어제 등락은 오늘 것에 섞지 않는다', () => {
  const now = T('2026-12-11T12:00:00+09:00');
  const hub = createHub({ now: () => now });
  seedFromBriefing(hub, d);
  const base = hub.get('NVDA').price;
  hub.set('NVDA', { price: base * 1.02, source: 'finnhub', ts: now });
  assert.equal(Math.round(changeOf(hub.get('NVDA')).pct * 100) / 100, 2);
  const h2 = createHub({ now: () => now });
  h2.set('NVDA', { price: 110, prev: 100, source: 'finnhub', ts: T('2026-12-10T21:00:00Z') });
  const pf = row(h2, 'NVDA', info('2026-12-11T23:31:00+09:00')); // 11일 개장 직후, 10일 종가만 있음
  assert.equal(pfFields(pf)['total.day'].text, '오늘 손익 —');
  const st = createStore().get();
  st.holdings = [{ id: 'x', ticker: 'NVDA', account: 'toss', qty: 1, avg: 1, stop: null }];
  assert.equal(liveContext({ d, state: st, quotes: hub.snapshot(), now }).pf.dayWord, '12/10(목)');
});

test('Finnhub: 정규장이 열리거나 끝나면 종가를 다시 받는다', async () => {
  let now = T('2026-12-24T12:00:00+09:00');
  const urls = [];
  const made = [];
  class WS { constructor() { this.readyState = 0; made.push(this); } send() {} close() {} }
  const hub = createHub({ now: () => now });
  const fh = connectFinnhub(hub, {
    key: 'k', WS, now: () => now, gapMs: 0, timer: (f) => setImmediate(f),
    fetchFn: async (u) => { urls.push(u); return { ok: true, status: 200, json: async () => ({ c: 110, pc: 100, t: T('2026-12-23T21:00:00Z') / 1000 }) }; },
  });
  const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  const trade = (iso) => { now = T(iso); made[0].onmessage({ data: JSON.stringify({ type: 'trade', data: [{ s: 'NVDA', p: 111, t: now }] }) }); };
  fh.subscribe(['NVDA']); await settle();
  fh.subscribe(['NVDA']); await settle();
  assert.equal(urls.length, 1);
  trade('2026-12-24T23:33:00+09:00'); await settle(); // 개장
  assert.equal(urls.length, 2);
  trade('2026-12-25T01:00:00+09:00'); await settle();
  assert.equal(urls.length, 2);
  trade('2026-12-25T03:03:00+09:00'); await settle(); // 일찍 끝남
  assert.equal(urls.length, 3);
});
