// 기업 지표(Finnhub Basic Financials) — 가짜 응답으로 본다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf } from './helpers.mjs';
import { pickFundamentals, fmtFund, fmtCap, rangePos, loadFundamentals, fundCard, hydrateFund, demoFundamentals, FUND_FIELDS, FUND_CACHE_KEY, FUND_TTL_MS } from '../js/fundamentals.js';
import { renderStockDetail } from '../js/render/stock-detail.js';

const F = (k) => FUND_FIELDS.find((f) => f.key === k);
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), raw: m }; };
const fakeRes = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const METRIC = { peTTM: 30.5, pbQuarterly: 8, psTTM: 7.25, epsTTM: 5.5, dividendYieldIndicatedAnnual: 0.45, marketCapitalization: 2500000, roeTTM: 40, netProfitMarginTTM: 25, revenueGrowthTTMYoy: -3.2, '52WeekHigh': 200, '52WeekLow': 100, beta: 1.1, junk: 'x' };

test('응답에서 쓸 값만 고르고 후보 키 순서를 지킨다', () => {
  const p = pickFundamentals(METRIC);
  assert.deepEqual(p, { pe: 30.5, pb: 8, ps: 7.25, eps: 5.5, div: 0.45, cap: 2500000, roe: 40, margin: 25, growth: -3.2, hi: 200, lo: 100 });
  assert.equal(pickFundamentals({ peBasicExclExtraTTM: 12, pbAnnual: 2 }).pe, 12);
  assert.deepEqual(pickFundamentals(null), {});
  assert.deepEqual(pickFundamentals({ peTTM: null, psTTM: 'x' }), {});
});

test('표시 형식: 배수·적자·%·시가총액', () => {
  assert.equal(fmtFund(F('pe'), 30.5), '30.5배');
  assert.equal(fmtFund(F('pe'), -4), '적자');
  assert.equal(fmtFund(F('pb'), 120), '120배');
  assert.equal(fmtFund(F('growth'), 11.24), '+11.2%');
  assert.equal(fmtFund(F('growth'), -3.2), '-3.2%');
  assert.equal(fmtFund(F('eps'), 5.5), '$5.5');
  assert.equal(fmtCap(3400000), '3.40조 달러');
  assert.equal(fmtCap(45000), '450억 달러');
  assert.equal(fmtCap(40), '4,000만 달러');
  assert.equal(fmtCap(0), '—');
  assert.equal(rangePos(150, 100, 200), 50);
  assert.equal(rangePos(250, 100, 200), 100);
  assert.equal(rangePos(150, 200, 100), null);
});

test('받기: 키 없음 · 키 틀림 · 한도 · 성공 후 12시간 캐시', async () => {
  const st = memStore();
  assert.equal((await loadFundamentals('AAA', { key: '', storage: st })).status, 'nokey');
  assert.equal((await loadFundamentals('AAA', { key: 'k', storage: st, fetchFn: async () => fakeRes(401, {}) })).status, 'badkey');
  assert.equal((await loadFundamentals('AAA', { key: 'k', storage: st, fetchFn: async () => fakeRes(429, {}) })).status, 'limit');
  assert.equal((await loadFundamentals('AAA', { key: 'k', storage: st, fetchFn: async () => { throw new Error('off'); } })).status, 'error');
  assert.equal((await loadFundamentals('../x', { key: 'k', storage: st })).status, 'error');
  let calls = 0; let url = '';
  const fetchFn = async (u) => { calls += 1; url = u; return fakeRes(200, { metric: METRIC }); };
  const r1 = await loadFundamentals('aaa', { key: 'k y', storage: st, fetchFn, now: 1000 });
  assert.equal(r1.status, 'ok');
  assert.match(url, /\/stock\/metric\?symbol=AAA&metric=all&token=k%20y$/);
  const r2 = await loadFundamentals('AAA', { key: 'k', storage: st, fetchFn, now: 1000 + FUND_TTL_MS - 1 });
  assert.equal(calls, 1);
  assert.ok(r2.cached);
  // 캐시에는 고른 값만 (키는 안 남김)
  assert.doesNotMatch(st.raw.get(FUND_CACHE_KEY), /token|junk|"k"/);
  // 12시간 지나면 다시 받고, 받다 실패하면 전 값을 보여 준다
  const r3 = await loadFundamentals('AAA', { key: 'k', storage: st, fetchFn: async () => fakeRes(429, {}), now: 1000 + FUND_TTL_MS + 1 });
  assert.equal(r3.status, 'ok');
  assert.ok(r3.stale);
  // ETF처럼 값이 없으면 empty
  const r4 = await loadFundamentals('QQQ', { key: 'k', storage: st, fetchFn: async () => fakeRes(200, { metric: {} }), now: 5 });
  assert.equal(r4.status, 'empty');
});

test('카드: 상태별 문구와 값', () => {
  assert.match(textOf(fundCard('AAA', null)), /불러오는 중/);
  assert.match(textOf(fundCard('AAA', { status: 'nokey' })), /Finnhub 키를 넣으면/);
  assert.match(fundCard('AAA', { status: 'nokey' }), /#\/settings/);
  assert.match(textOf(fundCard('QQQ', { status: 'empty' })), /ETF/);
  const t = textOf(fundCard('AAA', { status: 'ok', data: pickFundamentals(METRIC), at: Date.parse('2026-01-05T00:00:00Z') }, 150));
  for (const s of ['PER', '30.5배', 'PBR', '배당수익률', '0.5%', '시가총액', '2.50조 달러', '매출 성장', '-3.2%', '52주 최저 $100', '최고 $200', '50% 위치', '01/05 09:00 받음']) assert.ok(t.includes(s), s);
  assert.doesNotMatch(t, /undefined|NaN/);
  assert.match(textOf(fundCard('AAA', demoFundamentals(), 120)), /가짜 숫자/);
});

test('종목 상세에 자리 만들고, 받아서 채운다', async () => {
  const d = readJson('data/briefing/2026-12-14.json');
  const html = renderStockDetail(d, 'QLD', {});
  assert.match(html, /data-fund="QLD"/);
  assert.match(textOf(html), /기업 지표/);
  // 가짜 DOM
  const box = { dataset: { fund: 'AAA', price: '150' }, isConnected: true, outerHTML: '' };
  const el = { querySelector: () => box };
  assert.equal(await hydrateFund(el, async () => ({ status: 'ok', data: { pe: 10, hi: 200, lo: 100 } })), true);
  assert.match(box.outerHTML, /10\.0배/);
  assert.match(box.outerHTML, /50% 위치/);
  const gone = { dataset: { fund: 'AAA' }, isConnected: false, outerHTML: 'old' };
  assert.equal(await hydrateFund({ querySelector: () => gone }, async () => ({ status: 'ok', data: {} })), false);
  assert.equal(gone.outerHTML, 'old');
  assert.equal(await hydrateFund({ querySelector: () => null }, async () => ({})), false);
});
