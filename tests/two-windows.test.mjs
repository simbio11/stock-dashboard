// 창 두 개: 설치한 앱과 크롬 탭을 같이 열어 둬도, 한쪽에서 바꾼 것이 다른 쪽 저장 때문에 사라지지 않는지
// 앱을 두 벌 통째로 띄워 확인한다. a 를 먼저 열어 두고(기록을 이미 읽음) b 에서 바꾼 뒤 a 에서 저장하는 순서가 많다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage, openApp } from './fake-app.mjs';
import { makePdf, fakeStatement } from './fake-statement.mjs';
import { createStore, KEY } from '../js/store.js';
import { createAiStore, AI_KEY } from '../js/ai/state.js';
import { UNREAD } from '../js/keep.js';

// 지어낸 기록 (실제 계좌 아님)
const RECORD = {
  version: 1,
  settings: { finnhubKey: '', relayUrl: '', usdkrw: 0, stopNearPct: 3, myStopPct: 0, atrStopMult: 0, aiProvider: 'gemini', aiKey: 'fake-ai-key', aiModel: '' },
  holdings: [
    { id: 'n1', ticker: 'NVDA', account: 'toss', qty: 3, avg: 100, stop: null },
    { id: 'm1', ticker: 'MU', account: 'toss', qty: 5, avg: 80, stop: null },
  ],
  trades: [], priorAvg: {}, isinMap: {}, cash: {},
  strategy: { plans: [{ id: 'p1', ticker: 'QLD', budget: 10000, rounds: 10, every: '매주', ref: 'QQQ', accel: [], stop: 0, tp: 0, thesis: '', done: [] }], sgovTarget: 0, extraCash: 0, conflictRule: 'show', gateTodo: { green: '', yellow: '', red: '' } },
};
const device = (extra = {}) => fakeStorage({ [KEY]: JSON.stringify(RECORD), favs: '["AAPL"]', guideSeen: '1', ...extra });
const saved = (s) => JSON.parse(s.data[KEY]);
const tickers = (s) => saved(s).holdings.map((h) => h.ticker);
const lot = (ticker, more = {}) => ({ id: '', ticker, account: 'toss', qty: '1', avg: '50', stop: '', ...more });
const two = async (hash = '#/portfolio', s = device()) => ({ s, a: await openApp({ storage: s, hash }), b: await openApp({ storage: s, hash }) });

test('다른 창에서 넣은 종목이 이 창에서 저장해도 남음 (소식을 받기 전)', async () => {
  const { s, a, b } = await two('#/portfolio/add');
  await b.submit('holding', lot('KO'));
  await a.submit('holding', lot('XOM'));
  assert.deepEqual(tickers(s), ['NVDA', 'MU', 'KO', 'XOM']);
  await b.submit('holding', lot('CAT'));
  assert.deepEqual(tickers(s), ['NVDA', 'MU', 'KO', 'XOM', 'CAT']);
});

test('다른 창에서 저장하면 이 창 화면도 바로 바뀜', async () => {
  const { s, a, b } = await two();
  await b.submit('holding', lot('KO'));
  assert.ok(!a.html().includes('#/portfolio/edit/') || !/>KO</.test(a.html()));
  await a.news(KEY);
  assert.match(a.html(), />KO</);
  await b.click({ 'data-fav': 'JPM' });
  await a.go('#/stocks?f=fav');
  await b.click({ 'data-fav': 'CAT' });
  await a.news('favs');
  assert.deepEqual(JSON.parse(s.data.favs), ['AAPL', 'JPM', 'CAT']);
  assert.match(a.html(), /data-t="CAT"/);
});

test('소식을 놓쳤어도(잠든 창) 화면이 다시 보일 때 따라잡음', async () => {
  const { a, b } = await two();
  await b.submit('holding', lot('KO'));
  await a.fire('visibilitychange');
  assert.match(a.html(), />KO</);
});

test('다른 창에서 지우거나 고친 것이 되살아나거나 되돌아가지 않음', async () => {
  const { s, a, b } = await two();
  await b.click({ 'data-del-holding': 'n1' });
  await b.submit('round', { plan: 'p1', date: '2026-12-22', amount: '1000', price: '70' });
  await a.submit('holding', lot('XOM'));
  assert.deepEqual(tickers(s), ['MU', 'XOM']);
  assert.equal(saved(s).strategy.plans[0].done.length, 1);
  await a.submit('round', { plan: 'p1', date: '2026-12-23', amount: '1000', price: '71' });
  assert.deepEqual(saved(s).strategy.plans[0].done.map((x) => x.date), ['2026-12-22', '2026-12-23']);
});

test('적던 글은 다른 창에서 저장해도 사라지지 않고, 이어서 저장하면 둘 다 남음', async () => {
  const { s, a, b } = await two('#/portfolio/add');
  a.type('holding', { ticker: 'XOM', qty: '7' });
  await b.submit('holding', lot('KO'));
  await a.news(KEY);
  assert.deepEqual([a.form('holding').fields.ticker, a.form('holding').fields.qty], ['XOM', '7']);
  assert.match(a.toast(), /다른 창/);
  a.type('holding', { avg: '110' });
  assert.equal(await a.send('holding'), '');
  assert.deepEqual(tickers(s), ['NVDA', 'MU', 'KO', 'XOM']);
  assert.match(a.html(), />KO</);
  // 아무것도 적지 않은 폼은 새로 그린다
  await a.go('#/portfolio/edit/n1');
  await b.submit('holding', lot('NVDA', { id: 'n1', qty: '9', avg: '100' }));
  await a.news(KEY);
  assert.equal(a.form('holding').fields.qty, '9');
});

test('비서에게 적던 질문도 다른 창의 대화 때문에 사라지지 않음', async () => {
  const { a, s } = await two('#/assistant');
  a.type('ai-chat', { q: '엔비디아 지금' });
  createAiStore(s).add({ role: 'user', text: '다른 창 질문' });
  await a.news(AI_KEY);
  assert.equal(a.form('ai-chat').fields.q, '엔비디아 지금');
  a.type('ai-chat', { q: '' });
  await a.fire('visibilitychange');
  assert.match(a.html(), /다른 창 질문/);
});

test('같은 종목·설정·계획을 두 창에서 고치면, 이 창에서 고친 칸만 바뀜', async () => {
  const { s, a, b } = await two('#/portfolio/edit/n1');
  a.type('holding', { stop: '90' });
  b.type('holding', { qty: '8', avg: '120' });
  await b.send('holding');
  await a.news(KEY);
  await a.send('holding');
  const n = saved(s).holdings.find((h) => h.id === 'n1');
  assert.deepEqual([n.qty, n.avg, n.stop], [8, 120, 90]);

  await a.go('#/settings');
  await b.go('#/settings');
  a.type('settings', { stopNearPct: '5', gate_red: '멈춤' });
  b.type('settings', { finnhubKey: 'fake-key', sgovTarget: '20', gate_green: '진행' });
  await b.send('settings');
  await a.news(KEY);
  await a.send('settings');
  const r = saved(s);
  assert.deepEqual([r.settings.finnhubKey, r.settings.stopNearPct, r.settings.aiKey], ['fake-key', 5, 'fake-ai-key']);
  assert.equal(r.strategy.sgovTarget, 20);
  assert.deepEqual(r.strategy.gateTodo, { green: '진행', yellow: '', red: '멈춤' });

  await a.go('#/plan/p1');
  await b.go('#/plan/p1');
  a.type('plan', { thesis: '3년 둘 생각' });
  b.type('plan', { budget: '20000', dd0: '20', extra0: '1' });
  await b.send('plan');
  await a.news(KEY);
  await a.send('plan');
  const p = saved(s).strategy.plans[0];
  assert.deepEqual([p.budget, p.thesis, p.accel], [20000, '3년 둘 생각', [{ dd: 20, extra: 1 }]]);
  // 지우는 것도 고친 칸으로 본다
  await a.go('#/plan/p1');
  a.type('plan', { thesis: '' });
  await a.send('plan');
  assert.equal(saved(s).strategy.plans[0].thesis, '');
});

test('AI 회사와 키는 한 벌로 저장됨', async () => {
  const { s, a, b } = await two('#/settings');
  a.type('settings', { aiKey: 'new-gemini-key' });
  b.type('settings', { aiProvider: 'claude', aiKey: 'claude-key', aiModel: 'm' });
  await b.send('settings');
  await a.news(KEY);
  await a.send('settings');
  const { aiProvider, aiKey, aiModel } = saved(s).settings;
  assert.deepEqual([aiProvider, aiKey, aiModel], ['gemini', 'new-gemini-key', '']);
});

test('다른 창에서 지운 계획의 회차는 엉뚱한 계획에 들어가지 않음', async () => {
  const { s, a, b } = await two();
  await b.submit('plan', { id: '', ticker: 'VOO', budget: '5000', rounds: '5' });
  a.type('round', { amount: '1000', date: '2026-12-23' });
  await b.click({ 'data-del-plan': 'p1' });
  await a.news(KEY);
  assert.match(await a.send('round'), /계획을 찾지 못했어요/);
  assert.deepEqual(saved(s).strategy.plans.map((p) => [p.ticker, p.done.length]), [['VOO', 0]]);
});

test('비서 대화·브리핑도 두 창 것이 다 남고, 지운 대화는 되살아나지 않음', () => {
  const s = device();
  const a = createAiStore(s);
  const b = createAiStore(s);
  b.add({ role: 'user', text: '가' });
  a.add({ role: 'user', text: '나' });
  b.setBrief('2026-12-22', { ok: true });
  a.setBrief('2026-12-23', { ok: true });
  const got = () => JSON.parse(s.data[AI_KEY]);
  assert.deepEqual(got().history.map((m) => m.text), ['가', '나']);
  assert.deepEqual(Object.keys(got().briefs), ['2026-12-22', '2026-12-23']);
  b.clear();
  a.add({ role: 'user', text: '다' });
  assert.deepEqual(got().history.map((m) => m.text), ['다']);
});

test('저장하지 못한 변경은 다른 창이 저장한 것 위에 얹혀서 저장됨', async () => {
  const { s, a, b } = await two('#/portfolio/add');
  s.fail.set = true;
  await a.submit('holding', lot('XOM'));
  s.fail.set = false;
  await b.submit('holding', lot('KO'));
  await a.news(KEY);
  assert.equal(a.bar().hidden, false, '아직 저장 안 된 것이 있는데 띠가 없음');
  await a.go('#/portfolio');
  assert.ok(/>KO</.test(a.html()) && />XOM</.test(a.html()));
  await a.click({ 'data-keep-retry': '' });
  assert.deepEqual(tickers(s), ['NVDA', 'MU', 'KO', 'XOM']);
  assert.equal(a.bar().hidden, true);
});

test('쓰는 중에 저장된 것을 읽지 못하면 덮어쓰지 않고 알리고, 다시 읽히면 합쳐서 저장됨', async () => {
  const { s, a, b } = await two('#/portfolio/add');
  await b.submit('holding', lot('KO'));
  const before = s.data[KEY];
  s.fail.get = true;
  await a.submit('holding', lot('XOM'));
  assert.equal(s.data[KEY], before);
  assert.match(a.toast(), /저장하지 못했어요/);
  assert.equal(a.bar().hidden, false);
  s.fail.get = false;
  await a.click({ 'data-keep-retry': '' });
  assert.deepEqual(tickers(s), ['NVDA', 'MU', 'KO', 'XOM']);
});

test('저장된 글이 쓰는 중에 망가지거나 비워져도, 들고 있던 기록을 잃지 않음', () => {
  const s = device();
  const store = createStore(s);
  s.data[KEY] = '{"망가진';
  assert.equal(store.refresh(), false);
  store.upsertHolding(lot('KO'));
  assert.deepEqual(tickers(s), ['NVDA', 'MU', 'KO']);
  assert.equal(s.data[KEY + UNREAD], '{"망가진');
  delete s.data[KEY];
  assert.equal(store.refresh(), false);
  store.upsertHolding(lot('XOM'));
  assert.deepEqual(tickers(s), ['NVDA', 'MU', 'KO', 'XOM']);
});

test('못 읽어서 멈춘 창: 다른 창이 되살리면 저절로 풀리고, 빈 기록으로 덮어쓰지 않음', async () => {
  const broken = JSON.stringify(RECORD).slice(0, -30);
  const { s, a, b } = await two('#/portfolio', device({ [KEY]: broken }));
  assert.match(a.html(), /id="load-fail"/);
  await b.pickBackup(JSON.stringify(RECORD));
  // 소식이 오기 전에 눌러도 되살린 기록은 그대로
  await a.click({ 'data-keep-blank': '' });
  assert.deepEqual(tickers(s), ['NVDA', 'MU']);
  await a.news(KEY);
  assert.ok(!a.html().includes('id="load-fail"') && />NVDA · /.test(a.html()));
  await a.submit('holding', lot('KO'));
  assert.deepEqual(tickers(s), ['NVDA', 'MU', 'KO']);
  assert.equal(s.data[KEY + UNREAD], broken);
});

test('모두 지우기·되살리기는 다른 창에도 그대로 이어짐', async () => {
  const { s, a, b } = await two();
  await b.click({ 'data-reset': '' });
  await a.submit('holding', lot('XOM'));
  assert.deepEqual(tickers(s), ['XOM']);
  assert.equal(saved(s).strategy.plans.length, 0);
});

test('거래내역 미리보기의 취소를 누르면 미리보기가 닫히고 아무것도 안 바뀜', async () => {
  const s = device();
  const app = await openApp({ storage: s, hash: '#/portfolio' });
  const before = s.data[KEY];
  await app.pickStatement(makePdf(fakeStatement()));
  assert.match(app.preview().innerHTML, /data-import-cancel/);
  await app.click({ 'data-import-cancel': '' });
  assert.equal(app.preview(), null);
  assert.equal(s.data[KEY], before);
  // 취소한 파일은 나중에라도 들어가지 않는다
  assert.match(await app.submit('import-apply', {}), /파일을 다시 골라/);
  assert.equal(s.data[KEY], before);
});

test('거래내역 미리보기를 보는 동안 다른 창이 저장해도 미리보기가 닫히지 않고, 반영하면 둘 다 남음', async () => {
  const { s, a, b } = await two();
  await a.pickStatement(makePdf(fakeStatement()));
  await b.submit('holding', lot('KO'));
  await a.news(KEY);
  assert.ok(a.preview());
  assert.equal(await a.submit('import-apply', {}), '');
  const t = tickers(s);
  for (const x of ['NVDA', 'MU', 'KO', 'QLD', 'SOXL']) assert.ok(t.includes(x), x);
});
