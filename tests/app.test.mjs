// 주소(#/…)에 따라 맞는 화면이 그려지는지 검사 (브라우저 없이 가짜 문서로)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf } from './helpers.mjs';
import { createApp, parseRoute } from '../js/app.js';

function fakeRoot() {
  const view = { innerHTML: '' };
  const tabs = ['home', 'briefing', 'stocks', 'chart', 'portfolio'].map((tab) => {
    const cls = new Set();
    const attrs = {};
    return {
      dataset: { tab }, cls, attrs,
      classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) },
      setAttribute: (k, v) => { attrs[k] = v; },
      removeAttribute: (k) => { delete attrs[k]; },
    };
  });
  return { view, tabs, querySelector: () => view, querySelectorAll: () => tabs };
}

function setup() {
  const root = fakeRoot();
  const fetched = [];
  const app = createApp({ root, fetchJson: async (p) => { fetched.push(p); return readJson(p); } });
  return { root, app, fetched };
}

test('주소 해석', () => {
  assert.deepEqual(parseRoute(''), { tab: 'home', date: null, params: {} });
  assert.deepEqual(parseRoute('#/briefing/2026-12-09'), { tab: 'briefing', kind: 'daily', date: '2026-12-09', params: {} });
  assert.deepEqual(parseRoute('#/weekly'), { tab: 'briefing', kind: 'weekly', date: null, params: {} });
  assert.deepEqual(parseRoute('#/stocks?f=wait'), { tab: 'stocks', date: null, params: { f: 'wait' } });
  assert.equal(parseRoute('#/없는탭').tab, 'home');
});

test('홈은 최신 일간 브리핑을 그리고 탭 표시', async () => {
  const { root, app, fetched } = setup();
  await app.render('#/home');
  // 직전 브리핑은 가격이 갱신됐는지 점검하려고 같이 읽는다
  assert.deepEqual(fetched, ['data/index.json', 'data/briefing/2026-12-11.json', 'data/briefing/2026-12-10.json']);
  assert.match(textOf(root.view.innerHTML), /12월 11일 \(금\) 브리핑/);
  assert.ok(root.tabs[0].cls.has('on'));
  assert.equal(root.tabs[0].attrs['aria-current'], 'page');
});

test('브리핑 날짜 이동·주간 탭·종목·차트·포트폴리오 탭', async () => {
  const { root, app } = setup();
  await app.render('#/briefing/2026-12-09');
  assert.match(textOf(root.view.innerHTML), /12월 9일 \(수\)/);
  assert.ok(root.tabs[1].cls.has('on'));
  await app.render('#/weekly');
  assert.match(textOf(root.view.innerHTML), /이번 주 미장 한 줄/);
  await app.render('#/stocks?f=take_profit');
  assert.match(root.view.innerHTML, /class="fchip on" href="#\/stocks\?f=take_profit"/);
  await app.render('#/chart');
  assert.match(textOf(root.view.innerHTML), /실시간 시세/);
  await app.render('#/portfolio');
  assert.ok(root.tabs[4].cls.has('on'));
});

test('없는 날짜는 오류 안내', async () => {
  const { root, app } = setup();
  await app.render('#/briefing/2020-01-01');
  assert.match(textOf(root.view.innerHTML), /불러오지 못했어요/);
});
