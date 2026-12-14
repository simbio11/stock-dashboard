// 배포용 다듬기: 처음 여는 사람 화면, 개인 기본값 없음, 빈 상태, 안내 화면
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { readJson, textOf } from './helpers.mjs';
import { createApp, parseRoute, liveContext } from '../js/app.js';
import { createStore, defaults, KEY } from '../js/store.js';
import { demoState } from '../js/demo.js';
import { todayTodos } from '../js/strategy.js';

const setup = (store = createStore()) => {
  const view = { innerHTML: '' };
  const root = { querySelector: () => view, querySelectorAll: () => [] };
  return { view, store, app: createApp({ root, store, fetchJson: async (p) => readJson(p) }) };
};

test('기기 저장 열쇠 이름은 그대로 (기존 사용자 데이터 유지)', () => {
  assert.equal(KEY, 'sd.v1');
});

test('새 사용자 기본값에 누군가의 개인 설정이 없음', () => {
  const s = defaults();
  assert.deepEqual(s.strategy.gateTodo, { green: '', yellow: '', red: '' });
  assert.deepEqual(s.strategy.plans, []);
  assert.equal(s.holdings.length, 0);
  // 예전에 저장된 값은 그대로 읽힘
  const old = createStore({ getItem: () => JSON.stringify({ strategy: { gateTodo: { red: '멈춤' }, qld: { accel: [{ dd: 20, extra: 1 }] } } }), setItem() {} });
  assert.equal(old.get().strategy.gateTodo.red, '멈춤');
  // 예전 QLD 설정은 적어 둔 값이 있으면 계획 하나로 옮겨짐 (회차 기록이 없으면 빈 목록)
  assert.deepEqual(old.get().strategy.plans, []);
  const old2 = createStore({ getItem: () => JSON.stringify({ strategy: { qld: { budget: 9000, rounds: 9, accel: [{ dd: 20, extra: 1 }], done: [{ date: '2026-12-01', amount: 1000, price: 70 }] } } }), setItem() {} });
  const p = old2.get().strategy.plans[0];
  assert.equal(p.ticker, 'QLD');
  assert.equal(p.ref, 'QQQ');
  assert.equal(p.budget, 9000);
  assert.deepEqual(p.accel, [{ dd: 20, extra: 1 }]);
  assert.equal(p.done.length, 1);
});

test('화면 글에 개인 호칭이 없음', () => {
  const files = ['index.html', ...readdirSync('js').filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
    ...readdirSync('js/render').map((f) => `js/render/${f}`)];
  for (const f of files) {
    const src = readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|<!--)/.test(l)).map((l) => l.replace(/\s\/\/ .*$/, '')).join('\n');
    assert.ok(!/비오/.test(src), `${f}에 개인 호칭`);
  }
});

test('안내 화면: 주소·내용·투자 조언 아님', async () => {
  assert.deepEqual(parseRoute('#/guide'), { tab: 'home', kind: 'guide', date: null, params: {} });
  const { view, app } = setup();
  await app.render('#/guide');
  const t = textOf(view.innerHTML);
  for (const s of ['이 기기에만', 'Finnhub', 'API Key', '홈 화면에 추가', '투자 조언이 아니에요']) assert.ok(t.includes(s), s);
  assert.match(view.innerHTML, /href="#\/home"/);
  await app.render('#/settings');
  assert.match(view.innerHTML, /href="#\/guide"/);
  assert.match(textOf(view.innerHTML), /투자 조언이 아니에요/);
  assert.match(view.innerHTML, /placeholder="예: /);
});

test('빈 상태: 홈은 첫 안내, 포트폴리오는 넣는 방법을 먼저', async () => {
  const { view, app } = setup();
  await app.render('#/home');
  assert.match(view.innerHTML, /class="card welcome"/);
  assert.ok(!view.innerHTML.includes('class="account-line'));
  await app.render('#/portfolio');
  const h = view.innerHTML;
  assert.ok(h.indexOf('pf-empty') < h.indexOf('data-form="import"'));
  assert.ok(h.indexOf('data-form="import"') < h.indexOf('#/plan/new'));
  assert.ok(!h.includes('QLD'), '새 사용자 화면에 특정 종목 계획이 없음');
  // 보유가 있으면 계좌 줄
  const s2 = setup(createStore(null, demoState()));
  await s2.app.render('#/home');
  assert.ok(!s2.view.innerHTML.includes('class="card welcome"'));
});

test('게이트 할 일이 비어 있으면 설정으로 안내, 적어 두면 그 글', async () => {
  const d = readJson('data/briefing/2026-12-11.json');
  const st = defaults();
  const { pf } = liveContext({ d, state: st, quotes: {} });
  const g = todayTodos({ d, state: st, pf }).find((t) => t.key === 'gate');
  assert.equal(g.link, '#/settings?to=gates');
  const st2 = demoState();
  const g2 = todayTodos({ d, state: st2, pf }).find((t) => t.key === 'gate');
  assert.equal(g2.text, st2.strategy.gateTodo.yellow);
  assert.ok(g2.text && !g2.text.startsWith('예:'));
});
