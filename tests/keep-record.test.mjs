// 기록 지키기: 기기 기록을 한 번 못 읽거나 저장이 안 돼도, 원래 기록이 빈 기록으로 덮어써지지 않는지 앱을 통째로 띄워 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fakeStorage, openApp } from './fake-app.mjs';
import { ROOT, readJson, textOf, assertBalanced } from './helpers.mjs';
import { createStore, normalize, KEY } from '../js/store.js';
import { createAiStore, AI_KEY } from '../js/ai/state.js';
import { saveName, NAMES_KEY } from '../js/symbols.js';
import { UNREAD } from '../js/keep.js';
import { updateAction } from '../js/update.js';

// 지어낸 기록 (실제 계좌 아님)
const RECORD = {
  version: 1,
  settings: { finnhubKey: 'fake-key', relayUrl: '', usdkrw: 0, stopNearPct: 3, myStopPct: 8, atrStopMult: 0, aiProvider: 'gemini', aiKey: '', aiModel: '' },
  holdings: [
    { id: 'a1', ticker: 'AAPL', account: 'toss', qty: 3, avg: 200, stop: null },
    { id: 'b2', ticker: 'KO', account: 'samsung', qty: 10, avg: 60.5, stop: 55 },
    { id: 'c3', ticker: 'QLD', account: 'toss', qty: 7, avg: 70, stop: null },
  ],
  trades: [], priorAvg: {}, isinMap: {}, cash: {},
  strategy: { plans: [], sgovTarget: 0, extraCash: 0, conflictRule: 'show', gateTodo: { green: '', yellow: '', red: '' } },
};
const phone = (extra = {}) => fakeStorage({ [KEY]: JSON.stringify(RECORD), favs: '["NVDA","MSFT"]', guideSeen: '1', ...extra });
const tickers = (s) => JSON.parse(s.data[KEY]).holdings.map((h) => h.ticker);
const SETTINGS = { finnhubKey: '', stopNearPct: '5', conflictRule: 'show' };

test('못 읽은 날 설정을 바꿔도 보유 종목이 그대로 남음', async () => {
  const s = phone();
  s.fail.get = true;
  const app = await openApp({ storage: s, hash: '#/settings' });
  s.fail.get = false; // 잠깐의 문제였음
  await app.submit('settings', SETTINGS);
  assert.deepEqual(tickers(s), ['AAPL', 'KO', 'QLD']);
});

test('기록 글이 망가졌어도 그 글을 덮어쓰지 않음', async () => {
  const broken = JSON.stringify(RECORD).slice(0, -40);
  const s = phone({ [KEY]: broken });
  const app = await openApp({ storage: s, hash: '#/settings' });
  await app.submit('settings', SETTINGS);
  assert.equal(s.data[KEY], broken);
});

test('관심 종목을 못 읽은 날 별을 눌러도 원래 관심 종목이 그대로 남음', async () => {
  const s = phone();
  const app = await openApp({ storage: s, hash: '#/stocks' });
  s.fail.get = true;
  await app.click({ 'data-fav': 'KO' });
  s.fail.get = false;
  assert.deepEqual(JSON.parse(s.data.favs), ['NVDA', 'MSFT']);
});

test('저장이 안 됐는데 "저장했어요"라고 하지 않음', async () => {
  const s = phone();
  const app = await openApp({ storage: s, hash: '#/portfolio/add' });
  s.fail.set = true;
  await app.submit('holding', { ticker: 'JPM', account: 'toss', qty: '2', avg: '250', stop: '' });
  assert.deepEqual(tickers(s), ['AAPL', 'KO', 'QLD']);
  assert.notEqual(app.toast(), '저장했어요');
});

test('못 읽으면 무슨 일인지와 할 일을 보여 주고, 다시 읽히면 원래 기록이 열림', async () => {
  const s = phone();
  s.fail.get = true;
  const app = await openApp({ storage: s });
  assert.equal(app.bar().hidden, false);
  assert.match(textOf(app.bar().innerHTML), /보유 종목·설정.*읽지 못했어요.*지우지 않고 그대로/s);
  assert.ok(!app.html().includes('처음이세요'), '기록이 있는 사람에게 첫 안내를 보임');
  for (const h of ['#/portfolio', '#/portfolio/add', '#/settings', '#/plan/new', '#/assistant']) {
    await app.go(h);
    assert.match(textOf(app.html()), /기기 기록을 읽지 못했어요/, h);
    assert.ok(!app.html().includes('<form'), `${h}: 빈 화면에서 새로 적을 수 있음`);
    assertBalanced(app.html());
    assert.equal(app.bar().hidden, true, `${h}: 같은 안내가 두 번 보임`);
  }
  await app.go('#/briefing');
  assert.equal(app.bar().hidden, false);
  assert.ok(!app.html().includes('읽지 못했어요') && app.html().length > 5000, '브리핑은 그대로 볼 수 있음');
  await app.click({ 'data-keep-reload': '' });
  assert.equal(app.reloads.length, 1);
  s.fail.get = false;
  const again = await openApp({ storage: s, hash: '#/portfolio' });
  assert.equal(again.bar().hidden, true);
  for (const t of ['AAPL', 'KO', 'QLD']) assert.ok(again.html().includes(t), t);
});

test('끝내 못 읽을 때: 확인을 누른 경우에만 빈 기록·백업으로 바뀌고, 읽지 못한 글은 따로 남음', async () => {
  const broken = JSON.stringify(RECORD).slice(0, -40);
  const backup = JSON.stringify({ ...RECORD, holdings: RECORD.holdings.slice(0, 2), exported_at: '2026-12-20T00:00:00.000Z' });
  let yes = false;
  const asked = [];
  const confirm = (q) => { asked.push(q); return yes; };
  const s = phone({ [KEY]: broken });
  const app = await openApp({ storage: s, hash: '#/portfolio', confirm });
  await app.click({ 'data-keep-blank': '' });
  await app.pickBackup(backup);
  assert.equal(s.data[KEY], broken, '취소했는데 바뀜');
  assert.match(asked[1], /따로 남겨 둘게요/);
  assert.match(asked[1], /보유 2종목/);
  yes = true;
  await app.pickBackup(backup);
  assert.deepEqual(tickers(s), ['AAPL', 'KO']);
  assert.equal(s.data[KEY + UNREAD], broken);
  assert.equal(app.bar().hidden, true);
  await app.go('#/settings');
  assert.match(app.html(), /data-keep-file/);

  const s2 = phone({ [KEY]: broken });
  const app2 = await openApp({ storage: s2, hash: '#/portfolio', confirm });
  await app2.click({ 'data-keep-blank': '' });
  assert.deepEqual(tickers(s2), []);
  assert.equal(s2.data[KEY + UNREAD], broken);
  await app2.submit('holding', { ticker: 'JPM', account: 'toss', qty: '2', avg: '250', stop: '' });
  assert.deepEqual(tickers(s2), ['JPM'], '새로 시작한 뒤에는 저장됨');
  // 모두 지우기는 따로 남긴 것까지 지운다
  await app2.click({ 'data-reset': '' });
  assert.deepEqual(tickers(s2), []);
  assert.ok(!(KEY + UNREAD in s2.data));
});

test('읽지 못한 글을 따로 남길 공간이 없으면 아무것도 바꾸지 않음', async () => {
  const s = phone({ [KEY]: '{"망가진' });
  const app = await openApp({ storage: s, hash: '#/portfolio' });
  s.fail.set = true;
  await app.click({ 'data-keep-blank': '' });
  assert.equal(s.data[KEY], '{"망가진');
  assert.match(app.toast(), /공간이 없어서/);
  assert.match(app.html(), /id="load-fail"/);
});

test('저장이 안 되면 띠로 알리고, 다시 저장하면 그동안 바꾼 것까지 다 들어감', async () => {
  const s = phone();
  const app = await openApp({ storage: s, hash: '#/portfolio/add' });
  assert.equal(app.bar().hidden, true);
  s.fail.set = true;
  const before = app.scrolls.length;
  await app.submit('holding', { ticker: 'JPM', account: 'toss', qty: '2', avg: '250', stop: '' });
  assert.equal(app.scrolls.length, before + 1, '안내가 있는 맨 위로 올라가지 않음');
  await app.submit('holding', { ticker: 'CAT', account: 'toss', qty: '1', avg: '300', stop: '' });
  assert.match(app.toast(), /저장하지 못했어요/);
  assert.equal(app.bar().hidden, false);
  const bar = textOf(app.bar().innerHTML);
  assert.match(bar, /저장되지 않았어요/);
  assert.match(bar, /저장 공간이 모자라/);
  assert.match(app.bar().innerHTML, /data-keep-retry/);
  assertBalanced(app.bar().innerHTML);
  await app.click({ 'data-keep-retry': '' });
  assert.match(app.toast(), /아직/);
  s.fail.set = false;
  await app.click({ 'data-keep-retry': '' });
  assert.deepEqual(tickers(s), ['AAPL', 'KO', 'QLD', 'JPM', 'CAT']);
  assert.equal(app.bar().hidden, true);
  // 저장 안 된 것이 있을 때는 새 버전이 나와도 저절로 새로고침하지 않는다
  assert.equal(updateAction({ hidden: true, dirty: true }), 'prompt');
});

test('기록을 못 읽은 동안에는 다시 저장 단추로도 덮어쓰지 않음', () => {
  const s = phone();
  s.fail.get = true;
  const store = createStore(s);
  s.fail.get = false;
  assert.equal(store.retrySave(), false);
  assert.throws(() => store.upsertHolding({ ticker: 'JPM', qty: 1, avg: 1 }), /읽지 못한 동안/);
  assert.deepEqual(tickers(s), ['AAPL', 'KO', 'QLD']);
});

test('관심 종목·비서 대화·종목 이름: 망가진 글은 따로 남긴 뒤에만 새로 씀', async () => {
  const s = phone({ favs: '["NVDA","MS', [AI_KEY]: '{"history":[{"role":"us', [NAMES_KEY]: '{"ABC' });
  const app = await openApp({ storage: s, hash: '#/stocks' });
  assert.match(textOf(app.bar().innerHTML), /관심 종목, 비서 대화를 읽지 못했어요/);
  await app.click({ 'data-fav': 'KO' });
  assert.equal(s.data.favs, '["KO"]');
  assert.equal(s.data[`favs${UNREAD}`], '["NVDA","MS');
  const ai = createAiStore(s);
  ai.add({ role: 'user', text: '안녕' });
  assert.equal(JSON.parse(s.data[AI_KEY]).history.length, 1);
  assert.equal(s.data[AI_KEY + UNREAD], '{"history":[{"role":"us');
  saveName(s, 'XYZ', '가나다');
  assert.equal(s.data[NAMES_KEY + UNREAD], '{"ABC');
});

test('비서 대화를 아예 못 읽은 날에는 새 대화를 저장하지 않고 알림', () => {
  const old = '{"history":[{"role":"user","text":"지난 대화"}],"briefs":{}}';
  const s = phone({ [AI_KEY]: old });
  s.fail.get = true;
  const ai = createAiStore(s);
  s.fail.get = false;
  ai.add({ role: 'user', text: '새 대화' });
  assert.equal(s.data[AI_KEY], old);
  assert.ok(ai.saveError() && ai.loadError());
});

test('다른 앱 백업이나 엉뚱한 파일은 내 기록을 바꾸지 않음', async () => {
  const s = phone();
  const app = await openApp({ storage: s, hash: '#/portfolio' });
  for (const text of ['{}', '[]', '글', '{"app":"sikdan","state":{"settings":{}}}', '{"settings":{"theme":"dark"}}']) {
    await app.pickBackup(text);
    assert.match(app.toast(), /Pythia 백업 파일이 아니에요/, text);
    assert.deepEqual(tickers(s), ['AAPL', 'KO', 'QLD']);
  }
});

test('브라우저가 기기 저장을 막아도 앱은 열리고 이유를 보여 줌', async () => {
  const app = await openApp({ noStorage: true, hash: '#/portfolio' });
  assert.match(textOf(app.html()), /기기 저장을 막고 있어요/);
  assert.match(textOf(app.html()), /되돌릴 수 없어요/);
});

test('처음 쓰는 기기는 안내 없이 바로 열리고 저장됨', async () => {
  const s = fakeStorage();
  const app = await openApp({ storage: s });
  assert.equal(app.bar().hidden, true);
  assert.match(app.html(), /class="card guide"/);
  await app.go('#/portfolio/add');
  await app.submit('holding', { ticker: 'JPM', account: 'toss', qty: '2', avg: '250', stop: '' });
  assert.deepEqual(tickers(s), ['JPM']);
  assert.equal(app.toast(), '저장했어요');
});

// tests/fixtures/records/*.json: 예전 버전의 store.js 로 만들어 저장한 기록(값은 지어낸 것)
test('예전 버전이 폰에 저장해 둔 기록이 하나도 빠지지 않고 그대로 열림', async () => {
  const dir = 'tests/fixtures/records';
  const files = readdirSync(`${ROOT}/${dir}`).sort();
  assert.ok(files.length >= 5);
  for (const f of files) {
    const before = readJson(`${dir}/${f}`);
    const raw = JSON.stringify(before);
    const s = fakeStorage({ [KEY]: raw, favs: '["NVDA"]', guideSeen: '1' });
    const app = await openApp({ storage: s, hash: '#/portfolio' });
    assert.equal(app.bar().hidden, true, f);
    assert.equal(s.data[KEY], raw, `${f}: 열기만 했는데 기록이 바뀜`);
    for (const h of before.holdings) assert.ok(app.html().includes(h.ticker), `${f}: ${h.ticker}`);
    await app.submit('holding', { ticker: 'JPM', account: 'other', qty: '2', avg: '250', stop: '' });
    const after = JSON.parse(s.data[KEY]);
    assert.deepEqual(after.holdings.slice(0, -1), before.holdings, f);
    assert.deepEqual(after.trades, before.trades || [], f);
    assert.deepEqual(after.cash, before.cash || {}, f);
    for (const [k, v] of Object.entries(before.settings)) assert.deepEqual(after.settings[k], v, `${f}: 설정 ${k}`);
    const done = (x) => (x.strategy.plans ? x.strategy.plans.flatMap((p) => p.done) : x.strategy.qld.done);
    assert.deepEqual(done(after), done(before), f);
    assert.ok(!(KEY + UNREAD in s.data), `${f}: 멀쩡한 기록을 망가졌다고 봄`);
    assert.deepEqual(normalize(after), JSON.parse(JSON.stringify(normalize(after))), f);
  }
});
