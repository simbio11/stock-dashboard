// 3단계: 실시간 시세·포트폴리오·전략 추적·저장소 검사 (네트워크 없이 가짜 웹소켓·fetch로)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf, assertBalanced } from './helpers.mjs';
import { createStore, normalize, KEY } from '../js/store.js';
import { createHub, changeOf, seedFromBriefing } from '../js/live/hub.js';
import { connectCoinbase, connectFinnhub, pollRelay, toYahoo, fromYahoo } from '../js/live/sources.js';
import { tvSymbol, tvEmbedUrl, briefIndicator, marketOf } from '../js/live/markets.js';
import { computePortfolio, stopState, usdKrw, krw, pfFields, briefingLevels } from '../js/portfolio.js';
import { glideStatus, qqqDrawdown, accelHit, todayTodos, sgovWeight } from '../js/strategy.js';
import { parseCsv, parseGenericCsv, importFile } from '../js/importers.js';
import { renderChartList, renderChartDetail } from '../js/render/chart.js';
import { renderPortfolio, renderHoldingForm, renderSettings, accountLine, readSettingsForm, renderPlanForm, readPlanForm } from '../js/render/portfolio.js';
import { demoState } from '../js/demo.js';
import { createApp, parseRoute, saveSettings, liveContext, wantedStocks } from '../js/app.js';

const d = readJson('data/briefing/2026-12-11.json');

// 가짜 웹소켓: 보낸 것을 모으고, 시험에서 메시지를 흘려 넣는다
function fakeWS() {
  const made = [];
  class WS {
    constructor(url) { this.url = url; this.sent = []; this.readyState = 0; made.push(this); }
    send(x) { this.sent.push(JSON.parse(x)); }
    close() { this.readyState = 3; }
    open() { this.readyState = 1; this.onopen && this.onopen(); }
    emit(obj) { this.onmessage && this.onmessage({ data: JSON.stringify(obj) }); }
  }
  return { WS, made };
}
const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const tick = () => new Promise((r) => setImmediate(r));
const memIO = () => { const m = {}; return { m, getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };

test('저장소: 정리·추가·합치기·백업에 API 키 빼기', () => {
  const io = memIO();
  const s = createStore(io);
  s.setSettings({ finnhubKey: ' abc123 ', relayUrl: 'https://x.workers.dev/' });
  assert.equal(s.get().settings.finnhubKey, 'abc123');
  assert.equal(s.get().settings.relayUrl, 'https://x.workers.dev');
  s.upsertHolding({ ticker: 'qld', qty: '10', avg: '70', account: 'toss' });
  assert.equal(s.get().holdings[0].ticker, 'QLD');
  assert.throws(() => s.upsertHolding({ ticker: '', qty: 1 }), /종목·수량/);
  s.mergeHoldings([{ ticker: 'QLD', qty: 10, avg: 80, account: 'toss' }, { ticker: 'PG', qty: 2, avg: 150, account: 'samsung' }]);
  const qld = s.get().holdings.find((h) => h.ticker === 'QLD');
  assert.equal(qld.qty, 20);
  assert.equal(qld.avg, 75);
  assert.equal(s.get().holdings.length, 2);
  // 기기에 저장되고, 다시 열면 그대로
  assert.ok(io.m[KEY].includes('QLD'));
  assert.equal(createStore(io).get().holdings.length, 2);
  // 백업 파일엔 키가 없고, 되살려도 지금 키를 유지
  const backup = s.exportJson();
  assert.ok(!backup.includes('abc123'));
  s.setSettings({ finnhubKey: 'newkey' });
  s.importJson(backup);
  assert.equal(s.get().settings.finnhubKey, 'newkey');
  assert.equal(s.get().holdings.length, 2);
  assert.throws(() => s.addRound({ date: '2026-12-01', amount: 1000, price: 70 }), /계획/);
  s.upsertPlan({ ticker: 'qld', budget: 10000, rounds: 10 });
  s.addRound({ date: '2026-12-01', amount: 1000, price: 70 });
  assert.throws(() => s.addRound({ amount: 0 }), /금액/);
  assert.equal(s.get().strategy.plans[0].done.length, 1);
  s.removeRound(s.get().strategy.plans[0].done[0].id);
  assert.equal(s.get().strategy.plans[0].done.length, 0);
  s.reset();
  assert.equal(s.get().holdings.length, 0);
  assert.deepEqual(normalize(null).holdings, []);
});

test('시세 모음: 실시간이 살아 있으면 지연 값이 못 덮고, 전일 종가는 보충', () => {
  let t = 1_000_000;
  const hub = createHub({ now: () => t });
  assert.equal(seedFromBriefing(hub, d) > 10, true);
  assert.equal(hub.get('PG').source, 'briefing');
  hub.set('PG', { price: 175, source: 'finnhub' });
  assert.equal(hub.set('PG', { price: 170, prev: 172, source: 'relay' }), false);
  assert.equal(hub.get('PG').price, 175);
  assert.equal(hub.get('PG').prev, 172);
  assert.deepEqual(changeOf(hub.get('PG')).dir, 'up');
  // 5분 넘게 실시간이 끊기면 중계 값을 받는다
  t += 6 * 60 * 1000;
  assert.equal(hub.set('PG', { price: 170, source: 'relay', ts: 1 }), true);
  assert.equal(hub.get('PG').source, 'relay');
  // 장 마감 뒤 오래된 체결 시각이어도 받은 지 얼마 안 됐으면 브리핑이 못 덮음
  assert.equal(hub.set('PG', { price: 160, source: 'briefing', ts: 0 }), false);
  assert.ok(hub.ticks('PG').length >= 1);
  assert.equal(changeOf({ price: 10 }), null);
});

test('코인베이스 비트코인 웹소켓', () => {
  const { WS, made } = fakeWS();
  const hub = createHub();
  connectCoinbase(hub, { WS, timer: () => {} });
  made[0].open();
  assert.equal(made[0].url, 'wss://ws-feed.exchange.coinbase.com');
  assert.deepEqual(made[0].sent[0].product_ids, ['BTC-USD']);
  assert.equal(hub.status.coinbase, 'live');
  made[0].emit({ type: 'ticker', product_id: 'BTC-USD', price: '47000.5', open_24h: '46000', time: '2026-12-11T01:00:00Z' });
  const q = hub.get('BTC-USD');
  assert.equal(q.price, 47000.5);
  assert.equal(changeOf(q).dir, 'up');
});

test('Finnhub: 키 없으면 안내, 체결·전일 종가·키 오류', async () => {
  const hub = createHub();
  connectFinnhub(hub, { key: '' });
  assert.equal(hub.status.finnhub, 'nokey');
  const { WS, made } = fakeWS();
  const urls = [];
  const fetchFn = async (u) => { urls.push(u); return res({ c: 126, pc: 120, t: Date.parse('2026-12-11T15:00:00Z') / 1000 }); };
  const t = Date.parse('2026-12-11T15:01:00Z'); // 금 10:01 ET
  const fh = connectFinnhub(hub, { key: 'k1', WS, fetchFn, timer: (f) => setImmediate(f), gapMs: 0, now: () => t });
  made[0].open();
  fh.subscribe(['NVDA', '^VIX', 'brk.b']);
  assert.deepEqual(made[0].sent.map((m) => m.symbol), ['NVDA', 'BRK.B']);
  await tick(); await tick(); await tick();
  assert.ok(urls[0].includes('symbol=NVDA'));
  assert.equal(hub.get('NVDA').prev, 120);
  made[0].emit({ type: 'trade', data: [{ s: 'NVDA', p: 127, t }, { s: 'NVDA', p: 128, t: t + 5 }] });
  assert.equal(hub.get('NVDA').price, 128);
  assert.equal(hub.get('NVDA').prev, 120);
  made[0].emit({ type: 'error', msg: 'Invalid API key' });
  assert.equal(hub.status.finnhub, 'badkey');
  const hub2 = createHub();
  const f2 = connectFinnhub(hub2, { key: 'bad', WS, fetchFn: async () => res({}, 401), timer: (f) => setImmediate(f), gapMs: 0 });
  f2.subscribe(['AAPL']);
  await tick(); await tick();
  assert.equal(hub2.status.finnhub, 'badkey');
});

test('중계 서버: 주소 없으면 안내, 응답을 앱 기호로', async () => {
  const hub = createHub();
  pollRelay(hub, { url: '' });
  assert.equal(hub.status.relay, 'nourl');
  const urls = [];
  const relay = pollRelay(hub, {
    url: 'https://r.example.dev', timer: () => 0,
    fetchFn: async (u) => { urls.push(u); return res({ quotes: { '^GSPC': { price: 7050, prev: 7000, time: 1765400000, delay: 0 }, 'BRK-B': { price: 500, prev: 490 } } }); },
  });
  relay.setSymbols(['^GSPC', 'BRK.B']);
  await tick(); await tick();
  assert.ok(urls[0].includes('s=%5EGSPC%2CBRK-B') || urls[0].includes('s=BRK-B%2C%5EGSPC'));
  assert.equal(hub.get('^GSPC').source, 'relay');
  assert.equal(hub.get('BRK.B').price, 500);
  assert.equal(hub.status.relay, 'live');
  assert.equal(toYahoo('BRK.B'), 'BRK-B');
  assert.equal(fromYahoo('BTC-USD'), 'BTC-USD');
  assert.equal(fromYahoo('ES=F'), 'ES=F');
});

test('지수 목록·차트 위젯 주소·브리핑 지표 대체', () => {
  assert.equal(marketOf('^GSPC').name.length > 0, true);
  assert.match(tvEmbedUrl('NVDA', { theme: 'dark' }), /^https:\/\/s\.tradingview\.com\/widgetembed\/\?.*symbol=NVDA.*theme=dark/);
  assert.equal(tvSymbol('BTC-USD'), 'COINBASE:BTCUSD');
  const sp = briefIndicator(d, marketOf('^GSPC'));
  assert.equal(sp.price, '7,046.57', '브리핑 S&P 500 값으로 대체');
});

test('포트폴리오 계산: 평가금액·오늘 손익·계좌별·손절선 근처', () => {
  const holdings = [
    { id: 'a', ticker: 'QLD', qty: 10, avg: 70, account: 'toss', stop: 66 },
    { id: 'b', ticker: 'PG', qty: 2, avg: 150, account: 'samsung', stop: null },
    { id: 'c', ticker: 'ZZZ', qty: 1, avg: 10, account: 'other', stop: null },
  ];
  const quotes = { QLD: { price: 67, prev: 70, source: 'finnhub' }, PG: { price: 173.73, prev: 170, source: 'relay' } };
  const pf = computePortfolio(holdings, quotes, { levels: briefingLevels(d), nearPct: 3 });
  const qld = pf.rows.find((r) => r.ticker === 'QLD');
  assert.equal(qld.value, 670);
  assert.equal(qld.dayPl, -30);
  assert.equal(qld.stopState, 'near');
  const zzz = pf.rows.find((r) => r.ticker === 'ZZZ');
  assert.equal(zzz.noPrice, true);
  assert.equal(pf.total.missing, 1);
  assert.equal(Math.round(pf.total.value * 100), Math.round((670 + 347.46 + 10) * 100));
  assert.ok(pf.byAccount.toss && pf.byAccount.samsung);
  assert.equal(pf.alerts.length, 1);
  assert.equal(stopState(65, 66), 'below');
  assert.equal(stopState(80, 66), null);
  assert.equal(usdKrw({}, {}, d).source, 'briefing');
  assert.equal(usdKrw({}, { usdkrw: 1400 }, d).rate, 1400);
  assert.equal(usdKrw({ 'KRW=X': { price: 1350 } }, {}, d).source, 'live');
  assert.equal(krw(123456789), '1.23억 원');
  assert.equal(krw(1234567), '123만 원');
  const f = pfFields(pf, 1350);
  assert.equal(f['row.a.day'].cls, 'down');
  assert.match(f['total.krw'].text, /원$/);
});

test('전략: 글라이드 회차·QQQ 하락률·게이트별 오늘 할 일', () => {
  const st = demoState();
  const g = glideStatus(st.strategy.plans[0]);
  assert.equal(g.perRound, 1000);
  assert.equal(g.nextNo, st.strategy.plans[0].done.length + 1);
  const dd = qqqDrawdown(d);
  assert.equal(dd.price, 632.6);
  assert.equal(dd.high, 759.66);
  assert.equal(Math.round(dd.dd * 10) / 10, 16.7);
  assert.equal(accelHit([{ dd: 20, extra: 1 }], dd), null);
  assert.deepEqual(accelHit([{ dd: 10, extra: 1 }, { dd: 15, extra: 2 }], dd), { dd: 15, extra: 2 });
  const quotes = {};
  const { pf } = liveContext({ d, state: st, quotes });
  const todos = todayTodos({ d, state: st, pf, quotes });
  const gate = todos.find((t) => t.key === 'gate');
  assert.equal(gate.level, 'hold'); // 12/11 브리핑 게이트는 매수기회(노랑)
  assert.match(gate.title, /매수기회/);
  assert.equal(gate.text, st.strategy.gateTodo.yellow);
  assert.ok(todos.some((t) => t.key === 'glide' && /회차/.test(t.title)));
  assert.ok(todos.some((t) => t.key === 'tp-PG'), 'PG는 브리핑이 익절 구간');
  assert.ok(todos.some((t) => t.key === 'al-NVDA'), 'NVDA는 브리핑 이탈 경보');
  // 빨강이면 회차 쉬기
  const red = { ...d, regime: { ...d.regime, gate: { signal: 'red', label: '위험' } } };
  const rt = todayTodos({ d: red, state: st, pf, quotes });
  assert.equal(rt.find((t) => t.key === 'glide').level, 'stop');
  assert.match(rt.find((t) => t.key === 'glide').text, /쉬어요/);
  const sg = sgovWeight(pf, 20);
  assert.ok(sg.has && sg.pct > 0);
});

test('파일 가져오기: 일반 CSV, 증권사 파일은 샘플 요청', () => {
  assert.deepEqual(parseCsv('a,"b,c"\n1,"2 ""x"""'), [['a', 'b,c'], ['1', '2 "x"']]);
  const rows = parseGenericCsv('티커,수량,평균단가\nQLD,"1,000",72.5\nPG,3,$150\n', 'toss');
  assert.deepEqual(rows[0], { ticker: 'QLD', qty: 1000, avg: 72.5, account: 'toss' });
  assert.equal(rows[1].avg, 150);
  assert.throws(() => parseGenericCsv('이름,금액\nA,1'), /열을 못 찾았어요: 티커, 수량, 평단/);
  assert.throws(() => importFile('종목명,평가금액\n애플,100', 'samsung'), /삼성증권 파일 형식은 아직.*샘플 파일/);
});

test('차트 탭: 목록·상세·키 안내', () => {
  const hub = createHub();
  seedFromBriefing(hub, d);
  hub.set('BTC-USD', { price: 47000, prev: 46000, source: 'coinbase' });
  const list = renderChartList(d, { quotes: hub.snapshot(), status: { finnhub: 'nokey', relay: 'nourl', coinbase: 'live' }, settings: {}, holdings: [{ ticker: 'QLD' }], favs: ['NVDA'] });
  assertBalanced(list);
  const t = textOf(list);
  assert.match(t, /실시간 시세/);
  assert.match(t, /비트코인/);
  assert.match(t, /Finnhub/);
  assert.match(list, /href="#\/chart\/BTC-USD"/);
  assert.match(list, /data-q="NVDA"/);
  const det = renderChartDetail(d, 'NVDA', { quotes: hub.snapshot(), holdings: [{ ticker: 'NVDA', qty: 2, avg: 100 }], theme: 'light', stop: 120 });
  assertBalanced(det);
  assert.match(det, /<iframe[^>]+tradingview/);
  assert.match(det, /class="live-spark empty"/);
  const ks = renderChartDetail(d, '^KS11', { quotes: hub.snapshot() });
  assert.doesNotMatch(ks, /<iframe/);
  assert.match(textOf(ks), /볼 수 없어요/);
  assert.match(textOf(renderChartDetail(d, '^IXIC', {})), /나스닥100으로/);
});

test('포트폴리오 화면: 빈 상태·예시·설정·종목 폼·계좌 한 줄', () => {
  const empty = createStore().get();
  const e = liveContext({ d, state: empty, quotes: {} });
  const html0 = renderPortfolio(d, { state: empty, ...e });
  assertBalanced(html0);
  assert.match(textOf(html0), /종목 넣기/);
  assert.match(html0, /\?demo=1#\/portfolio/);
  assert.match(textOf(accountLine(e.pf, e.fx)), /설정 필요/);
  const st = demoState();
  const hub = createHub();
  seedFromBriefing(hub, d);
  const c = liveContext({ d, state: st, quotes: hub.snapshot() });
  const html = renderPortfolio(d, { state: st, ...c, demo: true });
  assertBalanced(html);
  const text = textOf(html);
  for (const h of st.holdings) assert.ok(text.includes(h.ticker), h.ticker);
  assert.match(text, /예시/);
  assert.match(text, /회차/);
  assert.match(html, /data-pf="total\.usd"/);
  const line = accountLine(c.pf, c.fx);
  assertBalanced(line);
  assert.match(line, /data-pf="total\.usd"/);
  const set = renderSettings(st, { status: {} });
  assertBalanced(set);
  assert.match(set, /name="finnhubKey" type="password"/);
  assert.match(set, /id="strategy"/);
  const form = renderHoldingForm(st.holdings[0], d);
  assertBalanced(form);
  assert.match(form, /data-del-holding/);
  assertBalanced(renderHoldingForm(null, d));
});

test('설정 폼 저장', () => {
  const store = createStore();
  const vals = { finnhubKey: 'key9', relayUrl: 'https://relay.example.dev/', usdkrw: '1390', stopNearPct: '4', sgovTarget: '25', gate_green: 'g', gate_yellow: 'y', gate_red: 'r' };
  const fd = { get: (k) => vals[k] ?? null };
  assert.equal(readSettingsForm(fd).strategy.qld, undefined);
  saveSettings(store, fd);
  const s = store.get();
  assert.equal(s.settings.finnhubKey, 'key9');
  assert.equal(s.settings.relayUrl, 'https://relay.example.dev');
  assert.equal(s.settings.stopNearPct, 4);
  assert.equal(s.strategy.sgovTarget, 25);
  assert.equal(s.strategy.gateTodo.red, 'r');
});

test('분할매수 계획: 내 종목으로 만들고 고치고 지우기', () => {
  const store = createStore();
  const vals = { ticker: 'aapl', budget: '6000', rounds: '6', every: '격주', ref: 'aapl', dd0: '15', extra0: '1', dd1: '', extra1: '', stop: '12', tp: '25', thesis: '서비스 매출이 늘 거라 봄' };
  const fd = { get: (k) => vals[k] ?? null };
  const form = readPlanForm(fd);
  assert.equal(form.accel.length, 1);
  store.upsertPlan(form);
  const p = store.get().strategy.plans[0];
  assert.equal(p.ticker, 'AAPL');
  assert.equal(p.ref, 'AAPL');
  assert.equal(p.stop, 12);
  assert.equal(p.tp, 25);
  assert.throws(() => store.upsertPlan({ ticker: 'MSFT', budget: 0, rounds: 5 }), /총액|금액|회차/);
  store.upsertPlan({ ticker: 'MSFT', budget: 5000, rounds: 5 });
  store.addRound({ date: '2026-12-02', amount: 1000, price: 400 }, store.get().strategy.plans[1].id);
  assert.equal(store.get().strategy.plans[1].done.length, 1);
  store.upsertPlan({ ...store.get().strategy.plans[1], budget: 8000 });
  assert.equal(store.get().strategy.plans[1].done.length, 1, '고쳐도 기록은 그대로');
  assert.equal(store.get().strategy.plans[1].budget, 8000);
  const html = renderPlanForm(p, { tickers: ['AAPL', 'MSFT'] });
  assertBalanced(html);
  assert.match(html, /data-del-plan/);
  assertBalanced(renderPlanForm(null, {}));
  store.removePlan(p.id);
  assert.deepEqual(store.get().strategy.plans.map((x) => x.ticker), ['MSFT']);
  // 예전 버전 앱이 읽도록 QLD 계획은 strategy.qld 로도 남김
  const io = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = v; } };
  const s2 = createStore(io);
  s2.upsertPlan({ ticker: 'QLD', budget: 10000, rounds: 10 });
  assert.equal(JSON.parse(io.m[KEY]).strategy.qld.budget, 10000);
  assert.equal(createStore(io).get().strategy.plans.length, 1);
});

test('여러 계획: 계획마다 오늘 할 일, 내 익절 기준, 계획 손절 %', () => {
  const st = normalize({
    holdings: [{ id: 'a', ticker: 'AAPL', qty: 10, avg: 100 }, { id: 'b', ticker: 'MSFT', qty: 1, avg: 400 }],
    strategy: { plans: [
      { id: 'p1', ticker: 'AAPL', budget: 5000, rounds: 5, ref: 'AAPL', tp: 20, stop: 10 },
      { id: 'p2', ticker: 'MSFT', budget: 4000, rounds: 4, ref: 'QQQ' },
    ] },
  });
  const quotes = { AAPL: { price: 125, prev: 124 }, MSFT: { price: 400, prev: 400 } };
  const pf = computePortfolio(st.holdings, quotes, { stopPctBy: { AAPL: 10 } });
  assert.equal(pf.rows.find((r) => r.ticker === 'AAPL').stop, 90, '계획 손절 −10% → 평단 100의 90');
  const todos = todayTodos({ d, state: st, pf, quotes, highs: { AAPL: 150 } });
  assert.ok(todos.some((t) => t.key === 'glide-p1'));
  assert.ok(todos.some((t) => t.key === 'glide-p2'));
  assert.ok(todos.some((t) => t.key === 'mytp-a'), 'AAPL +25%는 내 익절 기준 20% 넘음');
  const none = todayTodos({ d, state: normalize({}), pf: computePortfolio([], {}, {}), quotes: {} });
  assert.ok(none.some((t) => /plan\/new/.test(t.link || '')));
});

test('새 주소: 차트 상세·설정·종목 추가/고치기, 홈 계좌 한 줄', async () => {
  assert.deepEqual(parseRoute('#/chart/BTC-USD'), { tab: 'chart', kind: 'detail', symbol: 'BTC-USD', date: null, params: {} });
  assert.equal(parseRoute('#/settings?to=strategy').kind, 'settings');
  assert.equal(parseRoute('#/settings?to=strategy').params.to, 'strategy');
  assert.equal(parseRoute('#/portfolio/add').kind, 'add');
  assert.equal(parseRoute('#/portfolio/edit/x1').id, 'x1');
  const view = { innerHTML: '' };
  const root = { querySelector: () => view, querySelectorAll: () => [] };
  const store = createStore(null, demoState());
  const app = createApp({ root, store, fetchJson: async (p) => readJson(p) });
  await app.render('#/home');
  assert.match(view.innerHTML, /data-pf="total\.usd"/);
  assert.match(textOf(view.innerHTML), /오늘 할 일/);
  await app.render('#/chart/NVDA');
  assert.match(view.innerHTML, /tradingview/);
  await app.render('#/settings');
  assert.match(view.innerHTML, /data-form="settings"/);
  await app.render(`#/portfolio/edit/${store.get().holdings[0].id}`);
  assert.match(view.innerHTML, /data-form="holding"/);
  await app.render('#/portfolio/edit/없음');
  assert.match(textOf(view.innerHTML), /찾지 못했어요/);
  await app.render('#/portfolio');
  assert.match(view.innerHTML, /hold-list/);
  assert.ok(wantedStocks(store.get(), ['AAPL']).includes('QQQ'));
});
