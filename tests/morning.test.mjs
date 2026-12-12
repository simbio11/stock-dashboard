// 개선 6: 아침 한 화면 요약
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf, assertBalanced } from './helpers.mjs';
import { morningSummary, upcomingEvents, cleanTitle } from '../js/morning.js';
import { renderMorning } from '../js/render/morning.js';
import { createApp, parseRoute, liveContext } from '../js/app.js';
import { createStore } from '../js/store.js';
import { createHub, seedFromBriefing } from '../js/live/hub.js';
import { demoState } from '../js/demo.js';
import { briefingChecks } from '../js/checks.js';

const d = readJson('data/briefing/2026-12-11.json');
const prev = readJson('data/briefing/2026-12-10.json');
const morningKst = Date.parse('2026-12-11T09:30:00+09:00');

test('일정 제목 다듬기와 다가오는 일정 고르기', () => {
  assert.equal(cleanTitle('🇬🇧 **영국 10월 월간 GDP** (`econ_calendar.json`)'), '영국 10월 월간 GDP');
  const ev = upcomingEvents(d.schedule, morningKst, 3);
  assert.ok(ev.length > 0 && ev.length <= 3);
  for (const e of ev) {
    assert.doesNotMatch(e.title, /\.json|\*\*/);
    assert.ok(!e.at || e.at >= morningKst);
  }
  for (let i = 1; i < ev.length; i++) assert.ok((ev[i - 1].at || 0) <= (ev[i].at || 0));
  // 다 지났으면 빈 목록
  assert.equal(upcomingEvents(d.schedule, Date.parse('2027-01-01T00:00:00+09:00')).filter((e) => e.at).length, 0);
});

test('요약 내용: 신호·행동·지수·조심·일정', () => {
  const st = demoState();
  const hub = createHub();
  seedFromBriefing(hub, d, prev);
  const c = liveContext({ d, state: st, quotes: hub.snapshot(), now: morningKst });
  const m = morningSummary({ d, pf: c.pf, plan: c.plan, risk: c.risk, checks: briefingChecks(d, prev), now: morningKst, today: '2026-12-11' });
  assert.equal(m.stale, false);
  assert.deepEqual(m.signals.map((s) => s.kind), ['체온계', '위험 게이트']);
  assert.match(m.action, /^정상 집행하되/);
  assert.ok(!m.action.includes('⚠️VIX'), '첫 문장만');
  assert.deepEqual(m.indicators.map((x) => x.name).slice(0, 2), ['S&P 500', '나스닥']);
  assert.ok(m.cautions.length >= 1 && m.cautions.length <= 3);
  assert.ok(m.cautions.some((x) => x.key === 'checks'));
  assert.ok(m.plan && m.plan.headline);
  const html = renderMorning(m, { pf: c.pf, fx: c.fx });
  assertBalanced(html);
  const t = textOf(html);
  for (const w of ['시장', '지수', '내 계좌', '할 일', '조심', '다음 일정', '장']) assert.ok(t.includes(w), w);
  assert.match(html, /data-pf="total.day"/);
  assert.doesNotMatch(t, /NaN|undefined|econ_calendar/);
});

test('보유 종목·브리핑이 없을 때', () => {
  const st = createStore().get();
  const c = liveContext({ d, state: st, quotes: {}, now: morningKst });
  const m = morningSummary({ d, pf: c.pf, plan: null, risk: c.risk, now: morningKst, today: '2026-12-12' });
  assert.equal(m.stale, true);
  const t = textOf(renderMorning(m, { pf: c.pf }));
  assert.match(t, /보유 종목을 넣으면/);
  assert.match(t, /12\/11 이후 일정|12\/11 브리핑이 가장 최근/);
  const e = morningSummary({ d: null, now: morningKst });
  assert.match(textOf(renderMorning(e)), /아직 브리핑이 없어요/);
});

test('앱: #/morning 경로와 홈의 아침 요약 줄', async () => {
  assert.deepEqual(parseRoute('#/morning'), { tab: 'home', kind: 'morning', date: null, params: {} });
  const view = { innerHTML: '' };
  const root = { view, querySelector: () => view, querySelectorAll: () => [] };
  const app = createApp({ root, fetchJson: async (p) => readJson(p), store: createStore(null, demoState()), now: () => morningKst });
  await app.render('#/home');
  assert.match(view.innerHTML, /href="#\/morning"/);
  await app.render('#/morning');
  assert.match(textOf(view.innerHTML), /아침 요약/);
  assert.match(textOf(view.innerHTML), /내 계좌/);
});
