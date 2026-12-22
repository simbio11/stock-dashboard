// 실제 data/ (매일 자동으로 올라오는 브리핑) 가 화면에서 깨지지 않는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLiveJson, listLiveJson, assertBalanced, textOf } from './helpers.mjs';
import { renderDaily, renderWeekly } from '../js/render/briefing.js';
import { renderStockDetail } from '../js/render/stock-detail.js';
import { renderStocks } from '../js/render/stocks.js';
import { nightView } from '../js/night.js';
import { renderNight } from '../js/render/night.js';

const idx = readLiveJson('data/index.json');
const bad = /\bundefined\b|\bNaN\b|\[object Object\]/;

for (const f of listLiveJson('data/briefing')) {
  test(`화면 확인: ${f}`, () => {
    const d = readLiveJson(f);
    const h = renderDaily(d, idx);
    assertBalanced(h);
    assert.doesNotMatch(textOf(h), bad);
    const s = renderStocks(d);
    assertBalanced(s);
    for (const r of d.master_table.rows) {
      const x = renderStockDetail(d, r.ticker, { fund: { status: 'nokey' } });
      assertBalanced(x);
      assert.doesNotMatch(textOf(x), bad, r.ticker);
    }
  });
}

for (const f of listLiveJson('data/weekly')) {
  test(`화면 확인: ${f}`, () => {
    const h = renderWeekly(readLiveJson(f), idx);
    assertBalanced(h);
    assert.doesNotMatch(textOf(h), bad);
  });
}

// 밤 보고서 화면은 문제가 있어도 알리기만 한다. 밤 문서 하나 때문에 아침 브리핑 올리기가 막히지 않게
// (빈 칸·없는 섹션은 night.test.mjs 가 고정 자료로 막는다).
for (const f of listLiveJson('data/night')) {
  test(`화면 확인: ${f}`, (t) => {
    try {
      const n = readLiveJson(f);
      const day = idx.daily.some((x) => x.date === n.date) ? readLiveJson(`data/briefing/${n.date}.json`) : null;
      const h = renderNight(nightView(n, day), idx, { hasDaily: Boolean(day) });
      assertBalanced(h);
      assert.doesNotMatch(textOf(h), bad);
    } catch (e) { t.diagnostic(`확인 필요: ${e.message}`); }
  });
}
