// 개선 5: 주말·장 마감에도 직전 거래일 등락으로 손익을 채우고, "오늘" 대신 그 날짜를 적는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from './helpers.mjs';
import { lastSessionDate, sessionLabel } from '../js/live/markets.js';
import { createHub, seedFromBriefing, changeOf } from '../js/live/hub.js';
import { computePortfolio, pfFields } from '../js/portfolio.js';
import { liveContext, dayInfo } from '../js/app.js';
import { createStore } from '../js/store.js';

const d = readJson('data/briefing/2026-12-11.json');
const prev = readJson('data/briefing/2026-12-10.json');
const at = (iso) => Date.parse(iso);

test('직전 거래일: 주말·월요일 아침·개장 전·휴장일', () => {
  assert.equal(lastSessionDate(at('2026-12-12T10:00:00+09:00')), '2026-12-11'); // 토 아침
  assert.equal(lastSessionDate(at('2026-12-14T10:00:00+09:00')), '2026-12-11'); // 월 아침(뉴욕 일요일)
  assert.equal(lastSessionDate(at('2026-12-11T11:00:00-05:00')), '2026-12-11'); // 장중
  assert.equal(lastSessionDate(at('2026-12-11T08:00:00-05:00')), '2026-12-10'); // 개장 전
  assert.equal(lastSessionDate(at('2026-12-25T12:00:00-05:00')), '2026-12-24'); // 성탄절 휴장
  assert.equal(sessionLabel('2026-12-11'), '12/11(금)');
  assert.equal(sessionLabel(null), '');
});

test('브리핑 두 개로 전일 종가를 채우고, 같은 값이면 등락을 만들지 않는다', () => {
  const hub = createHub();
  const fake = { date: '2026-12-11', master_table: { rows: [{ ticker: 'AAA', price: 110 }, { ticker: 'BBB', price: 50 }] } };
  const before = { date: '2026-12-10', master_table: { rows: [{ ticker: 'AAA', price: 100 }, { ticker: 'BBB', price: 50 }] } };
  seedFromBriefing(hub, fake, before);
  const a = changeOf(hub.get('AAA'));
  assert.equal(Math.round(a.pct), 10);
  assert.equal(changeOf(hub.get('BBB')), null);
  // 순서가 거꾸로 들어오면 쓰지 않는다
  const hub2 = createHub();
  seedFromBriefing(hub2, before, fake);
  assert.equal(changeOf(hub2.get('AAA')), null);
  // 실제 샘플 두 개로도 몇 종목은 등락이 생긴다
  const hub3 = createHub();
  seedFromBriefing(hub3, d, prev);
  const withCh = d.master_table.rows.filter((r) => changeOf(hub3.get(r.ticker)));
  assert.ok(withCh.length > 0);
});

const H = [
  { id: 'a', ticker: 'AAA', account: 'toss', qty: 10, avg: 90, stop: null },
  { id: 'b', ticker: 'BBB', account: 'toss', qty: 2, avg: 40, stop: null },
];
const brief = { open: false, live: '2026-12-11', brief: '2026-12-10' };

test('장 마감·브리핑 가격만: 브리핑 거래일 이름으로 손익을 보여 준다', () => {
  const quotes = { AAA: { price: 110, prev: 100, source: 'briefing' }, BBB: { price: 50, prev: 48, source: 'briefing' } };
  const pf = computePortfolio(H, quotes, { day: brief });
  assert.equal(pf.dayWord, '12/10(목)');
  assert.equal(pf.total.dayPl, 10 * 10 + 2 * 2);
  const f = pfFields(pf);
  assert.match(f['total.day'].text, /^12\/10\(목\) \+\$104\.00/);
  assert.match(f['total.dayShort'].text, /^12\/10 \+/);
  assert.match(f['row.a.day'].text, /^12\/10\(목\) \+10\.00%/);
});

test('실시간 시세가 있으면 그 거래일로 세고, 다른 날 브리핑 등락은 빼 둔다', () => {
  const quotes = { AAA: { price: 112, prev: 110, source: 'finnhub' }, BBB: { price: 50, prev: 48, source: 'briefing' } };
  const pf = computePortfolio(H, quotes, { day: brief });
  assert.equal(pf.dayWord, '12/11(금)');
  assert.equal(pf.total.dayPl, 20);
  assert.equal(pf.rows.find((r) => r.id === 'b').dayPl, null);
  const open = computePortfolio(H, quotes, { day: { ...brief, open: true } });
  assert.equal(open.dayWord, '오늘');
  assert.match(pfFields(open)['total.dayShort'].text, /^\+/);
});

test('정규장 중 브리핑 가격만 있으면 어제 등락을 오늘로 보이지 않는다', () => {
  const quotes = { AAA: { price: 110, prev: 100, source: 'briefing' } };
  const pf = computePortfolio(H, quotes, { day: { ...brief, open: true } });
  assert.equal(pf.total.dayPl, null);
  assert.equal(pfFields(pf)['total.day'].text, '오늘 손익 —');
});

test('앱: 주말 아침에는 브리핑 기준 거래일 이름이 붙는다', () => {
  const sat = at('2026-12-12T10:00:00+09:00');
  assert.deepEqual(dayInfo(d, sat), { open: false, live: '2026-12-11', brief: '2026-12-10' });
  const st = createStore().get();
  st.holdings = [{ id: 'x', ticker: d.master_table.rows[0].ticker, account: 'toss', qty: 1, avg: 1, stop: null }];
  const hub = createHub();
  seedFromBriefing(hub, d, prev);
  const { pf } = liveContext({ d, state: st, quotes: hub.snapshot(), now: sat });
  assert.equal(pf.dayWord, '12/10(목)');
});
