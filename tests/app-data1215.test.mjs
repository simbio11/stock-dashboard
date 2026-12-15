// 12/14 밤(23:21)·12/15 브리핑: 전일 종가·VAH·손절선 열, 기준가 신호, 딥 밸류, 채점 표, 가격 기준일
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, textOf, assertBalanced } from './helpers.mjs';
import { renderDaily } from '../js/render/briefing.js';
import { renderStockDetail } from '../js/render/stock-detail.js';
import { stopOf, stopIsVal, prevCloseOf } from '../js/render/stocks.js';

const flat = (h) => textOf(h).replace(/\s+/g, ' ');
const d15 = readJson('data/briefing/2026-12-15.json');
const d14 = readJson('data/briefing/2026-12-14.json');
const idx = readJson('data/index.json');

test('12/15 브리핑 탭: 채점 표, 딥 밸류 배지, 깨짐 없음', () => {
  const html = renderDaily(d15, idx);
  assertBalanced(html);
  const t = flat(html);
  assert.match(html, /class="score-table"/);
  assert.match(t, /맞음 \d+ · 틀림 \d+ · 아직 \d+/);
  assert.match(t, /NBIS.*84\.29 → 84\.40.*\+0\.13%.*맞음/);
  assert.match(html, /sig-deep"><span class="sig-kind">딥 밸류 후보<\/span>/);
  assert.doesNotMatch(t, /딥 밸류 후보 딥 밸류 후보/);
  assert.doesNotMatch(t, /\bundefined\b|\bNaN\b/);
});

test('12/14 밤 판: 다시 만든 판 표시, CAT·SLB 이탈 신호', () => {
  const t = flat(renderDaily(d14, idx));
  assert.match(t, /다시 만든 판: 2026-12-14 23:25 KST/);
  const tk = d14.signals.map((s) => s.ticker);
  assert.ok(tk.includes('CAT') && tk.includes('SLB'));
});

test('손절선 열(VAL −3%)은 브리핑 값을 그대로 쓰고 같은 기준으로 표시', () => {
  const r = d15.master_table.rows.find((x) => x.ticker === 'MCD');
  assert.equal(stopOf(r), r.stop);
  assert.ok(stopIsVal(r));
  assert.equal(prevCloseOf(r), r.prev_close);
  assert.ok(!stopIsVal({ ...r, stop: r.val * 0.9 }), '다른 기준 손절가면 VAL 표시 안 함');
  const s = flat(renderStockDetail(d15, 'NVDA', { fund: { status: 'nokey' } }));
  assert.match(s, /손절가\(VAL−3%\)/);
  assert.match(s, /가격 12\/14\(월\) 종가/);
  assert.match(s, /딥 밸류 후보/);
});
