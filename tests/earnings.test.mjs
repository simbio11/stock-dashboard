// 실적 발표일: 브리핑 예상 기간 + Finnhub(기기) 날짜, 보유·관심 종목 전체
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, readLiveJson, textOf, assertBalanced } from './helpers.mjs';
import { nextEarnings, earningsList, earnTickers, pickNext, loadEarnings, deviceEarnings, isFund, EARN_CACHE_KEY } from '../js/earnings.js';
import { earnChip, earnDetail, earnCard, earnSoon } from '../js/render/earnings.js';
import { renderStockDetail } from '../js/render/stock-detail.js';
import { renderStocks } from '../js/render/stocks.js';
import { createApp, memoryPrefs } from '../js/app.js';
import { createStore } from '../js/store.js';

const book = (device = {}, today = '2026-12-22') => ({ today, device, brief: { NVDA: { from: '2027-02-23', to: '2027-03-01', seen: '2026-12-22' }, MSFT: { from: '2027-01-26', to: '2027-02-01', seen: '2026-12-22' } } });
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const bad = /\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b/;

test('브리핑 기간은 D-n과 "쯤", Finnhub 날짜가 있으면 그 날짜를 먼저', () => {
  assert.deepEqual([nextEarnings('NVDA', book()).kind, nextEarnings('NVDA', book()).days], ['window', 63]);
  assert.equal(textOf(earnChip('NVDA', book())).replace(/\s+/g, ' ').trim(), '실적 2/23~3/1쯤 D-63');
  const b = book({ NVDA: { date: '2027-02-24', hour: 'amc', eps: 1.5 } });
  assert.equal(textOf(earnChip('NVDA', b)).replace(/\s+/g, ' ').trim(), '실적 2/24(수) D-64');
  const t = textOf(earnDetail('NVDA', b));
  assert.ok(t.includes('장 마감 뒤 · 한국 시각으로 다음 날 새벽') && t.includes('예상 EPS $1.50') && t.includes('브리핑은 2/23~3/1쯤'));
});

test('지난 날짜는 버리고, 기간 안이면 그렇게 말한다', () => {
  assert.equal(nextEarnings('NVDA', book({}, '2027-03-02')), null);
  assert.ok(textOf(earnChip('NVDA', book({}, '2027-02-25'))).includes('이 기간 중'));
  assert.equal(nextEarnings('NVDA', book({ NVDA: { date: '2026-12-01', hour: '' } })).kind, 'window', '지난 기기 값 대신 브리핑 값');
  assert.ok(textOf(earnChip('X', book({ X: { date: '2026-12-22', hour: 'bmo' } }))).includes('오늘'));
});

test('ETF·단기채는 실적이 없다', () => {
  for (const t of ['QQQ', 'QLD', 'SGOV', 'SPY', 'SCHD', 'SOXL', 'IBIT']) assert.ok(isFund(t), t);
  for (const t of ['NVDA', 'MSTR', 'JPM']) assert.ok(!isFund(t), t);
  assert.equal(earnChip('QQQ', book()), '');
  assert.equal(earnDetail('SGOV', book()), '');
});

test('보유·관심·계획 종목을 모두 모으고, 모르는 종목도 이름을 보여 준다', () => {
  const store = createStore();
  store.upsertHolding({ ticker: 'NVDA', account: 'toss', qty: 1, avg: 100 });
  store.upsertHolding({ ticker: 'QLD', account: 'toss', qty: 1, avg: 100 });
  const list = earnTickers(store.get(), ['MSFT', 'NVDA', 'JPM']);
  assert.deepEqual(list, ['NVDA', 'MSFT', 'JPM']);
  const r = earningsList(list, book());
  assert.deepEqual([r.known.map((x) => x.ticker), r.unknown], [['MSFT', 'NVDA'], ['JPM']]);
  const h = earnCard(list, book(), { hasKey: false });
  assertBalanced(h);
  const t = textOf(h);
  assert.ok(t.includes('D-35') && t.includes('모르는 종목: JPM') && t.includes('Finnhub 키를 넣으면'));
  assert.equal(earnCard([], book()), '');
});

test('홈 줄은 7일 안에 있을 때만', () => {
  assert.ok(!textOf(earnSoon(['NVDA', 'MSFT'], book())).includes('곧 실적'));
  assert.ok(textOf(earnSoon(['NVDA', 'MSFT'], book({ MSFT: { date: '2026-12-28', hour: 'amc', eps: null } }))).includes('MSFT D-6'));
});

test('Finnhub 응답: 이미 발표한 것·지난 것·다른 종목은 빼고 가장 가까운 것', () => {
  const body = { earningsCalendar: [
    { date: '2027-05-26', symbol: 'NVDA', epsActual: null, epsEstimate: 2, hour: 'amc' },
    { date: '2027-02-24', symbol: 'NVDA', epsActual: null, epsEstimate: 1.5, hour: 'amc' },
    { date: '2026-12-22', symbol: 'NVDA', epsActual: 1.1, epsEstimate: 1, hour: 'bmo' },
    { date: '2027-01-05', symbol: 'NVDX', epsActual: null },
  ] };
  assert.deepEqual(pickNext(body, 'NVDA', '2026-12-22'), { date: '2027-02-24', hour: 'amc', eps: 1.5 });
  assert.equal(pickNext({}, 'NVDA', '2026-12-22'), null);
  assert.equal(pickNext(null, 'NVDA', '2026-12-22'), null);
});

test('기기에서 받기: 하루 한 번, 한도에 걸리면 멈추고, 키가 없으면 부르지 않는다', async () => {
  const storage = mem();
  let t = Date.parse('2026-12-22T03:00:00Z');
  const urls = [];
  const ok = (date) => ({ ok: true, status: 200, json: async () => ({ earningsCalendar: date ? [{ date, epsActual: null, hour: 'bmo' }] : [] }) });
  const opt = { key: 'k', storage, now: () => t, gapMs: 0, fetchFn: async (u) => { urls.push(u); return ok(u.includes('=JPM') ? '2027-01-15' : null); } };
  assert.equal(await loadEarnings(['JPM'], { ...opt, key: '' }), 'nokey');
  assert.equal(urls.length, 0);
  const seen = [];
  assert.equal(await loadEarnings(['JPM', 'XYZ'], { ...opt, onUpdate: (x) => seen.push(x) }), 'ok');
  assert.deepEqual(seen, ['JPM', 'XYZ']);
  assert.match(urls[0], /calendar\/earnings\?from=2026-12-22&to=2027-05-01&symbol=JPM&token=k$/);
  assert.deepEqual(deviceEarnings(storage), { JPM: { date: '2027-01-15', hour: 'bmo', eps: null } });
  await loadEarnings(['JPM', 'XYZ'], opt);
  assert.equal(urls.length, 2, '하루 안에는 다시 받지 않음 (날짜가 없던 종목도)');
  t += 25 * 3600e3;
  assert.equal(await loadEarnings(['JPM', 'XYZ'], { ...opt, fetchFn: async () => ({ ok: false, status: 429 }) }), 'limit');
  assert.equal(deviceEarnings(storage).JPM.date, '2027-01-15', '못 받아도 전에 받은 값은 남김');
  assert.equal(await loadEarnings(['JPM'], { ...opt, fetchFn: async () => ({ ok: false, status: 403 }) }), 'badkey');
  assert.equal(await loadEarnings(['JPM'], { ...opt, fetchFn: async () => { throw new Error('끊김'); } }), 'error');
  storage.setItem(EARN_CACHE_KEY, '{깨진');
  assert.deepEqual(deviceEarnings(storage), {});
});

test('종목 탭·종목 상세·포트폴리오에 보인다', async () => {
  const d = readJson('data/briefing/2026-12-15.json');
  const e = { ...book({}, '2026-12-15') };
  const s = renderStocks(d, 'all', { earn: e, favs: ['ZZZZ'] });
  assertBalanced(s);
  assert.ok(textOf(s).includes('2/23~3/1쯤'));
  assert.ok(s.includes('data-earn="ZZZZ"'), '브리핑 밖 관심 종목 자리');
  const h = renderStockDetail(d, 'NVDA', { earn: e, fund: { status: 'nokey' } });
  assertBalanced(h);
  assert.ok(textOf(h).includes('다음 실적'));
  assert.ok(textOf(h).includes('애널 목표 · 실적'), '12/14부터 테마 랭킹 아래로 옮겨진 줄도 읽는다');
  const view = { innerHTML: '' };
  const root = { view, querySelector: () => view, querySelectorAll: () => [] };
  const store = createStore();
  store.upsertHolding({ ticker: 'NVDA', account: 'toss', qty: 1, avg: 100 });
  const app = createApp({ root, fetchJson: async (p) => readJson(p), store, prefs: memoryPrefs(['JPM', 'AAPL']), now: () => Date.parse('2026-12-15T10:00:00+09:00') });
  for (const r of ['#/portfolio', '#/stocks', '#/stock/JPM', '#/stock/ZZZZ', '#/home']) {
    await app.render(r);
    assertBalanced(view.innerHTML);
    assert.doesNotMatch(textOf(view.innerHTML), bad, r);
  }
  await app.render('#/portfolio');
  assert.ok(textOf(view.innerHTML).includes('실적 발표 일정'));
  // 지난 날짜로 볼 때는 붙이지 않는다
  await app.render('#/stocks/2026-12-14');
  assert.ok(!view.innerHTML.includes('data-earn'));
});

test('올라간 earnings.json: 기간이 말이 되고 최근 브리핑 날짜와 같다', () => {
  const j = readLiveJson('data/earnings.json');
  assert.equal(j.as_of, readLiveJson('data/index.json').latest_daily);
  for (const [t, x] of Object.entries(j.tickers)) {
    assert.match(t, /^[A-Z][A-Z0-9.\-]{0,9}$/);
    assert.ok(x.from <= x.to && x.to >= j.as_of && x.seen <= j.as_of, t);
  }
});
