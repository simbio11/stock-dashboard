// 중계 서버(worker/) 검사: 네트워크 없이 가짜 야후 응답으로
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, parseChart, parseSymbols, allowedOrigin, DEFAULT_SYMBOLS, MAX_SYMBOLS } from '../worker/src/index.js';

const yahoo = (price, prev, delay = 0) => ({ chart: { result: [{ meta: { regularMarketPrice: price, chartPreviousClose: prev, regularMarketTime: 1765400000, exchangeDataDelayedBy: delay } }] } });
const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

test('야후 응답 해석·기호 정리·허용 출처', () => {
  assert.deepEqual(parseChart(yahoo(7050, 7000, 600)), { price: 7050, prev: 7000, time: 1765400000, delay: 10, state: '' });
  assert.equal(parseChart({ chart: { result: null } }), null);
  assert.deepEqual(parseSymbols(''), DEFAULT_SYMBOLS);
  assert.deepEqual(parseSymbols('^gspc, es=f,<script>,KRW=X,^GSPC'), ['^GSPC', 'ES=F', 'KRW=X']);
  assert.equal(parseSymbols(Array.from({ length: 60 }, (_, i) => `A${i}`).join(',')).length, MAX_SYMBOLS);
  assert.equal(allowedOrigin('https://simbio11.github.io'), 'https://simbio11.github.io');
  assert.equal(allowedOrigin('https://evil.example'), '');
});

test('/quotes: 여러 기호를 모아 돌려주고, 실패한 기호는 뺌', async () => {
  const asked = [];
  const fetchFn = async (u) => { asked.push(u); return u.includes('ES%3DF') ? res({}, 500) : res(yahoo(100, 90)); };
  const r = await handle(new Request('https://relay.dev/quotes?s=^GSPC,ES=F', { headers: { Origin: 'https://simbio11.github.io' } }), {}, fetchFn);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://simbio11.github.io');
  const j = await r.json();
  assert.deepEqual(Object.keys(j.quotes), ['^GSPC']);
  assert.equal(j.quotes['^GSPC'].prev, 90);
  assert.ok(asked[0].startsWith('https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC'));
  const other = await handle(new Request('https://relay.dev/quotes', { headers: { Origin: 'https://evil.example' } }), {}, async () => res(yahoo(1, 1)));
  assert.equal(other.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await handle(new Request('https://relay.dev/health'), {}, fetchFn)).status, 200);
  assert.equal((await handle(new Request('https://relay.dev/x'), {}, fetchFn)).status, 404);
  assert.equal((await handle(new Request('https://relay.dev/quotes', { method: 'POST' }), {}, fetchFn)).status, 405);
});
