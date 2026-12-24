// 계좌 추이: 끝난 정규장마다 하루치를 남기고, 그 기록으로 QQQ와 견주는 것 (js/trend.js). 값은 모두 지어낸 것
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closedSession, closeOn, recordDay, trendView, mergeHistory, cleanHistory, trendTickers } from '../js/trend.js';
import { trendCard, scale, pointAt, pointOff } from '../js/render/trend.js';
import { createStore, defaults, normalize, readBackup, recordSummary, KEY } from '../js/store.js';
import { demoState } from '../js/demo.js';
import { wantedStocks } from '../js/app.js';
import { fakeStorage, openApp, tick } from './fake-app.mjs';
import { assertBalanced, textOf, readJson } from './helpers.mjs';

const at = (kst) => Date.parse(`${kst}+09:00`);
// 12/21(월) 정규장이 끝난 한국 12/22(화) 아침, 그날 밤 장중, 다음 날 아침
const TUE = at('2026-12-22T09:30');
const TUE_NIGHT = at('2026-12-22T23:45');
const WED = at('2026-12-23T09:30');
const reg = (date, price, prev = null, done = true) => ({ price, source: 'finnhub', reg: { date, price, prev, done } });
const hold = (ticker, qty, id = ticker) => ({ id, ticker, account: 'toss', qty, avg: 10, stop: null });
const state = (holdings, history = {}) => ({ ...defaults(), holdings, history });
const near = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) < d, `${a} ≠ ${b}`);

test('끝난 정규장만 센다: 장중이면 그 전 거래일, 휴장 뒤엔 마지막 거래일', () => {
  assert.equal(closedSession(TUE), '2026-12-21');
  assert.equal(closedSession(TUE_NIGHT), '2026-12-21'); // 12/22 장이 열려 있음
  assert.equal(closedSession(WED), '2026-12-22');
  assert.equal(closedSession(at('2026-12-25T03:30')), '2026-12-24'); // 일찍 끝난 날
  assert.equal(closedSession(at('2026-12-27T12:00')), '2026-12-24');
});

test('종가만 쓴다: 장중 체결은 안 쓰고, 다음 거래일 시세의 전일 종가는 쓴다', () => {
  assert.equal(closeOn(reg('2026-12-21', 100), '2026-12-21'), 100);
  assert.equal(closeOn(reg('2026-12-21', 100, null, false), '2026-12-21'), null);
  assert.equal(closeOn(reg('2026-12-22', 105, 100, false), '2026-12-21'), 100);
  assert.equal(closeOn(reg('2026-12-23', 105, 100), '2026-12-21'), null);
  assert.equal(closeOn({ price: 100, source: 'relay', reg: null }, '2026-12-21'), null);
  assert.equal(closeOn(null, '2026-12-21'), null);
});

test('하루치 남기기: 계좌가 달라도 같은 종목은 합치고, 빠진 종가는 나중에 채운다', () => {
  const s0 = state([hold('NVDA', 3), hold('NVDA', 2, 'n2'), hold('MU', 1)]);
  assert.equal(recordDay(s0, {}, TUE), s0, '가격을 하나도 모르면 남기지 않는다');
  const s1 = recordDay(s0, { NVDA: reg('2026-12-21', 140) }, TUE);
  assert.deepEqual(s1.history, { '2026-12-21': { qqq: null, rows: { MU: [1, null], NVDA: [5, 140] } } });
  assert.equal(recordDay(s1, { NVDA: reg('2026-12-21', 140) }, TUE), s1, '그대로면 바꾸지 않는다');
  const s2 = recordDay(s1, { NVDA: { ...reg('2026-12-21', 139), source: 'briefing' }, MU: reg('2026-12-21', 80), QQQ: reg('2026-12-21', 600) }, TUE);
  assert.deepEqual(s2.history['2026-12-21'], { qqq: 600, rows: { MU: [1, 80], NVDA: [5, 140] } }, '브리핑 값이 실시간 종가를 덮지 않는다');
  assert.deepEqual(s0.history, {});
  // 잠깐만 열어서 못 받은 종가는 다음 거래일 시세의 전일 종가로 채운다. 그날 수량은 그대로
  const s3 = recordDay({ ...s1, holdings: [hold('NVDA', 5), hold('MU', 7)] }, { NVDA: reg('2026-12-22', 141, 140), MU: reg('2026-12-22', 82, 80), QQQ: reg('2026-12-22', 606, 600) }, WED);
  assert.deepEqual(s3.history, {
    '2026-12-21': { qqq: 600, rows: { MU: [1, 80], NVDA: [5, 140] } },
    '2026-12-22': { qqq: 606, rows: { MU: [7, 82], NVDA: [5, 141] } },
  });
});

test('다음 장이 열리기 전에는 수량을 고쳐 적고, 열린 뒤에는 그날 수량을 그대로 둔다', () => {
  const q = { NVDA: reg('2026-12-21', 140), KO: reg('2026-12-21', 90) };
  const s1 = recordDay(state([hold('NVDA', 5)]), q, TUE);
  const s2 = recordDay({ ...s1, holdings: [hold('NVDA', 8), hold('KO', 1)] }, q, TUE + 3600e3);
  assert.deepEqual(s2.history['2026-12-21'].rows, { KO: [1, 90], NVDA: [8, 140] });
  const live = { NVDA: reg('2026-12-22', 150, 140, false), KO: reg('2026-12-22', 91, 90, false) };
  const s3 = { ...s2, holdings: [hold('NVDA', 99)] };
  assert.equal(recordDay(s3, live, TUE_NIGHT), s3);
  // 장중에 처음 열었으면 어제 종가로 남긴다
  assert.deepEqual(recordDay(state([hold('NVDA', 5)]), live, TUE_NIGHT).history, { '2026-12-21': { qqq: null, rows: { NVDA: [5, 140] } } });
});

test('판 종목은 0주로 종가만 남기고, 넣었다가 바로 지운 것은 남기지 않는다', () => {
  const s1 = recordDay(state([hold('NVDA', 5), hold('MU', 2)]), { NVDA: reg('2026-12-21', 140), MU: reg('2026-12-21', 80) }, TUE);
  assert.deepEqual(trendTickers(s1.history), ['MU', 'NVDA']);
  assert.ok(wantedStocks({ ...s1, holdings: [hold('NVDA', 5)] }, []).includes('MU'), '판 종목도 종가를 한 번 더 받는다');
  const s2 = recordDay({ ...s1, holdings: [hold('NVDA', 5)] }, { NVDA: reg('2026-12-22', 141), MU: reg('2026-12-22', 88) }, WED);
  assert.deepEqual(s2.history['2026-12-22'].rows, { MU: [0, 88], NVDA: [5, 141] });
  assert.deepEqual(trendTickers(s2.history), ['NVDA']);
  const oops = recordDay(state([hold('NVDA', 5)]), { NVDA: reg('2026-12-21', 140) }, TUE);
  assert.deepEqual(recordDay({ ...oops, holdings: [] }, {}, TUE).history, {});
  const none = state([]);
  assert.equal(recordDay(none, { NVDA: reg('2026-12-21', 140) }, TUE), none);
  // 기기 시계가 과거로 가 있으면 지난 기록을 건드리지 않는다
  assert.equal(recordDay(s2, { NVDA: reg('2026-12-21', 1) }, TUE), s2);
});

const day = (qqq, rows) => ({ qqq, rows });

test('돈을 넣고 빼거나 종목을 고친 날은 수익으로 보이지 않는다', () => {
  const v = trendView({
    '2026-12-14': day(100, { NVDA: [10, 100] }),
    '2026-12-15': day(100, { NVDA: [100, 100], KO: [50, 60] }), // 많이 삼, 값은 그대로
    '2026-12-16': day(101, { NVDA: [100, 110], KO: [50, 60] }), // NVDA +10%
    '2026-12-17': day(101, { NVDA: [1, 110], KO: [0, 60] }), // 거의 다 팖
    '2026-12-18': day(101, { NVDA: [1, 99] }), // NVDA −10%
  });
  assert.deepEqual(v.days.map((d) => Math.round(d.value)), [1000, 13000, 14000, 110, 99]);
  near(v.days[1].mine, 0);
  near(v.days[2].mine, (14000 / 13000 - 1) * 100);
  near(v.days[3].mine, v.days[2].mine);
  near(v.days[4].mine, ((14000 / 13000) * 0.9 - 1) * 100);
  near(v.days[4].qqq, 1);
  assert.deepEqual(v.days.map((d) => d.changed), [false, true, false, true, false]);
});

test('판 날까지의 등락은 들어간다', () => {
  const v = trendView({ '2026-12-14': day(100, { MU: [10, 50], KO: [1, 500] }), '2026-12-15': day(100, { MU: [0, 60], KO: [1, 500] }) });
  near(v.days[1].mine, 10); // 1000 → 1100
});

test('종가를 못 받은 날은 마지막 종가로 두고, 받은 날 한꺼번에 센다. 한 번도 모르면 빼고 알린다', () => {
  const v = trendView({
    '2026-12-14': day(100, { NVDA: [1, 100], MU: [1, 100], ZZZ: [1, null] }),
    '2026-12-15': day(null, { NVDA: [1, 100], MU: [1, null], ZZZ: [1, null] }),
    '2026-12-16': day(110, { NVDA: [1, 100], MU: [1, 120], ZZZ: [1, null] }),
  });
  assert.deepEqual(v.days.map((d) => d.value), [200, 200, 220]);
  assert.deepEqual(v.days.map((d) => d.rough), [false, true, false]);
  assert.deepEqual(v.days.map((d) => d.mine && Math.round(d.mine)), [0, 0, 10]);
  assert.deepEqual(v.days.map((d) => d.qqq && Math.round(d.qqq)), [0, null, 10]);
  assert.deepEqual(v.unknown, ['ZZZ']);
  assert.match(textOf(trendCard(v)), /ZZZ은\(는\) 종가를 아직/);
});

test('QQQ 종가를 처음 받은 날부터 견준다', () => {
  const v = trendView({ '2026-12-14': day(null, { NVDA: [1, 100] }), '2026-12-15': day(200, { NVDA: [1, 150] }), '2026-12-16': day(210, { NVDA: [1, 153] }) });
  assert.equal(v.from, '2026-12-15');
  assert.deepEqual(v.days.map((d) => d.mine && Number(d.mine.toFixed(6))), [null, 0, 2]);
  near(v.days[2].qqq, 5);
  const none = trendView({ '2026-12-14': day(null, { NVDA: [1, 100] }), '2026-12-15': day(null, { NVDA: [1, 110] }) });
  assert.equal(none.hasQqq, false);
  near(none.days[1].mine, 10);
  assert.match(textOf(trendCard(none)), /QQQ 종가는 아직 못 받았어요/);
});

test('주식 분할·병합은 손실이나 이익으로 보이지 않는다', () => {
  // 10대 1 분할, 수량도 맞게 바뀜: 실제 등락 +2%만
  const a = trendView({ '2026-12-14': day(100, { NVDA: [1, 1000] }), '2026-12-15': day(100, { NVDA: [10, 102] }) });
  near(a.days[1].mine, 2);
  assert.deepEqual(a.split, ['NVDA']);
  // 수량을 아직 안 고쳤으면 그 구간은 뺀다
  const b = trendView({ '2026-12-14': day(100, { NVDA: [1, 1000] }), '2026-12-15': day(100, { NVDA: [1, 102] }), '2026-12-16': day(100, { NVDA: [10, 102] }) });
  assert.deepEqual(b.days.map((d) => Math.round(d.mine)), [0, 0, 0]);
  assert.match(textOf(trendCard(b)), /NVDA은\(는\) 값이 갑자기 크게 바뀌어/);
  // 오래 안 열었으면 두 배가 정말 오른 것일 수 있다. 반을 팔았어도 분할로 보지 않는다
  const c = trendView({ '2026-03-02': day(100, { MU: [2, 100] }), '2026-12-15': day(100, { MU: [1, 200] }) });
  near(c.days[1].mine, 100);
  assert.deepEqual(c.split, []);
});

test('앱을 열지 않은 거래일 수를 세고(주말·휴장 제외) 화면에 적는다', () => {
  const v = trendView({ '2026-12-23': day(100, { NVDA: [1, 100] }), '2026-12-30': day(100, { NVDA: [1, 100] }) });
  assert.equal(v.empty, 3); // 12/24·28·29 (25일 휴장, 26·27일 주말)
  assert.match(textOf(trendCard(v)), /앱을 열지 않은 거래일 3일은 점 없이 선만/);
  assert.equal(trendView({}).empty, 0);
});

test('망가진 날은 빼고 읽고, 두 기기 기록은 날짜로 합친다', () => {
  const ok = { qqq: 600, rows: { NVDA: [1, 100] } };
  assert.deepEqual(cleanHistory({ '2026-12-21': ok, '12/21': ok, '2026-12-22': null, '2026-12-23': { rows: { NVDA: [-1, 5], 'x y': [1, 1], KO: ['1', 2] } }, '2026-12-24': { qqq: 'x', rows: { KO: [2, 0] } } }),
    { '2026-12-21': ok, '2026-12-24': { qqq: null, rows: { KO: [2, null] } } });
  for (const bad of [null, [], 'x', 3]) assert.deepEqual(cleanHistory(bad), {});
  const part = { qqq: null, rows: { NVDA: [1, 100] } };
  assert.deepEqual(mergeHistory({ '2026-12-21': ok, '2026-12-22': part }, { '2026-12-21': part, '2026-12-23': ok }), { '2026-12-21': ok, '2026-12-22': part, '2026-12-23': ok });
});

test('저장: 백업에 들어가고, 되살리면 이 기기에만 있는 날도 남는다', () => {
  const io = fakeStorage();
  const s = createStore(io);
  s.upsertHolding({ ticker: 'NVDA', account: 'toss', qty: 5, avg: 100 });
  assert.equal(s.recordDay({ NVDA: reg('2026-12-21', 140), QQQ: reg('2026-12-21', 600) }, TUE), true);
  const saved = io.data[KEY];
  assert.equal(s.recordDay({ NVDA: reg('2026-12-21', 140), QQQ: reg('2026-12-21', 600) }, TUE), false);
  assert.equal(io.data[KEY], saved, '그대로면 저장하지 않는다');
  const backup = s.exportJson();
  assert.deepEqual(readBackup(backup).history, s.get().history);
  assert.match(recordSummary(s.get()), /계좌 추이 1일/);
  s.recordDay({ NVDA: reg('2026-12-22', 141) }, WED);
  s.importJson(backup);
  assert.deepEqual(Object.keys(s.get().history), ['2026-12-21', '2026-12-22']);
  assert.deepEqual(Object.keys(createStore(io).get().history), ['2026-12-21', '2026-12-22']);
  // 새 폰에서 되살리기, 추이가 없던 예전 백업
  const phone = createStore(fakeStorage());
  phone.importJson(backup);
  assert.deepEqual(Object.keys(phone.get().history), ['2026-12-21']);
  const { history, ...old } = JSON.parse(backup);
  phone.importJson(JSON.stringify(old));
  assert.deepEqual(phone.get().history, history);
  s.reset();
  assert.deepEqual(s.get().history, {});
});

test('저장: 창 두 개가 따로 남겨도 서로 지우지 않고, 읽지 못한 기록 위에는 쓰지 않는다', () => {
  const io = fakeStorage();
  createStore(io).upsertHolding({ ticker: 'NVDA', account: 'toss', qty: 5, avg: 100 });
  const a = createStore(io);
  const b = createStore(io);
  b.upsertHolding({ ticker: 'KO', account: 'toss', qty: 1, avg: 90 });
  b.recordDay({ NVDA: reg('2026-12-21', 140), KO: reg('2026-12-21', 93) }, TUE);
  a.recordDay({ NVDA: reg('2026-12-21', 140), QQQ: reg('2026-12-21', 600) }, TUE); // a 는 KO 를 아직 모름
  const { history, holdings } = createStore(io).get();
  assert.deepEqual(history, { '2026-12-21': { qqq: 600, rows: { KO: [1, 93], NVDA: [5, 140] } } });
  assert.equal(holdings.length, 2);

  const bad = fakeStorage({ [KEY]: '{망가짐' });
  const c = createStore(bad);
  assert.equal(c.recordDay({ NVDA: reg('2026-12-21', 140) }, TUE), false);
  assert.equal(bad.data[KEY], '{망가짐');
  // 망가진 날이 섞여 있으면 고쳐 쓰기 전에 원래 글을 따로 남긴다
  const mixed = JSON.stringify({ ...normalize(createStore(io).get()), history: { ...history, '2026-12-18': { rows: 3 } } });
  const m = fakeStorage({ [KEY]: mixed });
  createStore(m).upsertHolding({ ticker: 'MU', account: 'toss', qty: 1, avg: 1 });
  assert.equal(m.data[`${KEY}.unread`], mixed);
});

test('눈금은 보기 좋은 간격으로 3~5줄', () => {
  for (const [a, b] of [[-3.2, 9.7], [0, 0.4], [21000, 23900], [0, 0], [-48, 12], [5, 5]]) {
    const s = scale(a, b);
    assert.ok(s.lo <= a && s.hi >= b, `${a}~${b}`);
    assert.ok(s.ticks.length >= 2 && s.ticks.length <= 6, `${a}~${b}: ${s.ticks}`);
  }
});

test('카드: 기록이 없을 때·하나일 때·쌓였을 때, 두 가지 보기', () => {
  const empty = trendCard(trendView({}));
  assertBalanced(empty);
  assert.match(textOf(empty), /아직 남긴 기록이 없어요/);
  const one = trendCard(trendView({ '2026-12-23': day(677, { NVDA: [5, 140] }) }));
  assert.match(textOf(one), /12\/23\(수\) 종가로 첫 기록을 남겼어요\. 평가금액은 \$700예요/);
  assert.ok(!one.includes('data-trend'));

  const v = trendView(demoState().history);
  const cmp = trendCard(v);
  assertBalanced(cmp);
  const last = v.days[v.days.length - 1];
  assert.ok(textOf(cmp).includes(`+${last.mine.toFixed(1)}%`));
  assert.ok(textOf(cmp).includes(`+${last.qqq.toFixed(1)}%`));
  assert.match(textOf(cmp), /앱을 열지 않은 거래일 1일은/);
  assert.equal((cmp.match(/<path class="tr-line/g) || []).length, 2);
  assert.ok(!/NaN|undefined|Infinity/.test(cmp));
  const val = trendCard(v, { by: 'value' });
  assertBalanced(val);
  assert.equal((val.match(/<path class="tr-line/g) || []).length, 1);
  assert.equal((val.match(/tr-dot[^"]* ring/g) || []).length, 1);
  assert.match(textOf(val), /사고팔아서 바뀐 금액도 들어 있어요/);
  assert.equal((val.match(/<tr><td>/g) || []).length, v.days.length);
  // 많이 쌓이면 점은 끝에만 찍는다
  const many = {};
  for (let i = 0, t = Date.parse('2026-01-05'); i < 90; i++, t += 86400000) many[new Date(t).toISOString().slice(0, 10)] = day(100 + i, { NVDA: [1, 100 + i / 2] });
  assert.equal((trendCard(trendView(many)).match(/class="tr-dot/g) || []).length, 2);
});

test('그래프를 누르면 가까운 날, 화살표로 앞뒤 날의 숫자', () => {
  const html = trendCard(trendView(demoState().history));
  const points = html.match(/data-points="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const el = () => ({ style: {}, hidden: true, children: [], classList: { toggle() {} }, set textContent(v) { this.children = []; }, append(x) { this.children.push(x); } });
  const tip = Object.assign(el(), { ownerDocument: { createElement: () => ({}) } });
  const cross = el();
  const chart = { dataset: { points }, querySelector: (q) => (q === '.tr-tip' ? tip : cross) };
  pointAt(chart, { at: 0 });
  assert.equal(tip.children[0].textContent, '12/10(목)');
  assert.equal(tip.hidden, false);
  pointAt(chart, { step: 1 });
  assert.equal(tip.children[0].textContent, '12/11(금)');
  assert.match(tip.children[1].textContent, /^나 \+\d+\.\d%$/);
  pointAt(chart, { at: 300 });
  assert.equal(tip.children[0].textContent, '12/23(수)');
  pointOff(chart);
  assert.equal(tip.hidden, true);
  pointAt(chart, { step: -1 }); // 처음 누른 화살표는 마지막 날부터
  assert.equal(tip.children[0].textContent, '12/23(수)');
});

// ---- 앱을 통째로 ---- 한국 아침에 앱을 연 것처럼 시계를 맞춘다(고정 사본의 마지막 브리핑)
const brief = readJson('data/index.json').latest_daily;
const price = (t) => readJson(`data/briefing/${brief}.json`).master_table.rows.find((r) => r.ticker === t).price;
async function morning(run) {
  const real = Date.now;
  const shift = at(`${brief}T09:30`) - real();
  Date.now = () => real() + shift;
  try { await run(); } finally { Date.now = real; }
}
const RECORD = { ...defaults(), holdings: [hold('NVDA', 3), hold('MU', 5)] };
const device = () => fakeStorage({ [KEY]: JSON.stringify(RECORD), favs: '[]', guideSeen: '1' });
const history = (s) => JSON.parse(s.data[KEY]).history;

test('앱: 열었다가 닫으면 끝난 장의 하루치가 남고, 적던 글과 다른 창은 그대로', () => morning(async () => {
  const s = device();
  const a = await openApp({ storage: s, hash: '#/portfolio/add' });
  const b = await openApp({ storage: s, hash: '#/portfolio' });
  assert.match(textOf(b.html()), /아직 남긴 기록이 없어요/);
  a.type('holding', { ticker: 'XOM' });
  a.document.visibilityState = 'hidden';
  await a.fire('visibilitychange');
  const [[date, d]] = Object.entries(history(s));
  assert.equal(date, closedSession(Date.now()));
  assert.deepEqual(d, { qqq: price('QQQ'), rows: { MU: [5, price('MU')], NVDA: [3, price('NVDA')] } });
  a.document.visibilityState = 'visible';
  await a.fire('visibilitychange');
  assert.equal(a.toast(), '', '내가 남긴 것을 다른 창에서 바꾼 것으로 보지 않는다');
  assert.equal(a.form('holding').fields.ticker, 'XOM');
  await b.news(KEY);
  assert.match(textOf(b.html()), /종가로 첫 기록을 남겼어요/);
  const raw = s.data[KEY];
  b.document.visibilityState = 'hidden';
  await b.fire('visibilitychange');
  assert.equal(s.data[KEY], raw);
}));

test('앱: 저장할 수 없으면 알리고, 읽지 못한 기록과 예시 화면에는 남기지 않는다', () => morning(async () => {
  const s = device();
  const a = await openApp({ storage: s, hash: '#/portfolio' });
  s.fail.set = true;
  a.document.visibilityState = 'hidden';
  await a.fire('visibilitychange');
  assert.equal(a.bar().hidden, false);
  assert.deepEqual(history(s), {});

  const bad = fakeStorage({ [KEY]: '{망가짐', guideSeen: '1' });
  const c = await openApp({ storage: bad, hash: '#/portfolio' });
  c.document.visibilityState = 'hidden';
  await c.fire('visibilitychange');
  assert.equal(bad.data[KEY], '{망가짐');

  const e = device();
  const demo = await openApp({ storage: e, hash: '#/portfolio?to=trend&v=value', search: '?demo=1' });
  assert.match(textOf(demo.html()), /속이 빈 점은/);
  const raw = e.data[KEY];
  demo.document.visibilityState = 'hidden';
  await demo.fire('visibilitychange');
  await tick();
  assert.equal(e.data[KEY], raw);
}));
