// 화면 함수가 모든 샘플로 깨짐 없이 그려지는지 검사
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, listJson, assertBalanced, textOf } from './helpers.mjs';
import { inline, plain, cell } from '../js/format.js';
import { renderHome } from '../js/render/home.js';
import { renderDaily, renderWeekly } from '../js/render/briefing.js';
import { renderStocks } from '../js/render/stocks.js';

const idx = readJson('data/index.json');
// 태그 경계의 빈칸 차이는 무시하고 글자가 들어 있는지 본다
const has = (text, part) => text.replace(/\s+/g, '').includes(String(part).replace(/\s+/g, ''));

function check(html) {
  assertBalanced(html);
  const text = textOf(html);
  assert.doesNotMatch(text, /\bundefined\b|\[object Object\]|\bNaN\b/, '빈 값이 글자로 새면 안 됨');
  return text;
}

test('인라인 마크업: 굵게·코드·https 링크만, 나머지는 글자로', () => {
  assert.equal(inline('**굵게** `ES=F`'), '<strong>굵게</strong> <code>ES=F</code>');
  assert.equal(inline('[뉴스](https://example.com/a?b=1&c=2)'), '<a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">뉴스</a>');
  assert.equal(inline('[나쁜](javascript:alert(1))'), '[나쁜](javascript:alert(1))');
  assert.equal(inline('<script>x</script>'), '&lt;script&gt;x&lt;/script&gt;');
  assert.equal(inline('HYG < IEF & VIX'), 'HYG &lt; IEF &amp; VIX');
  assert.equal(plain('**A** [b](https://x.y) `c`'), 'A b c');
  assert.deepEqual(cell('🔴 +1.2%'), { cls: 'up', html: '+1.2%' });
  assert.deepEqual(cell('🔵 −0.5%'), { cls: 'down', html: '−0.5%' });
});

for (const file of listJson('data/briefing')) {
  const d = readJson(file);
  test(`일간 화면: ${d.date}`, () => {
    const home = check(renderHome(d));
    assert.match(home, /내 계좌/);
    assert.match(home, /설정 필요/);
    assert.ok(has(home, plain(d.summary).slice(0, 40)), '오늘의 한 줄');
    assert.match(home, /체온계/);
    assert.match(home, /위험 게이트/);
    assert.ok(home.includes(d.thermometer.label));
    assert.ok(home.includes(d.regime.gate.label));
    assert.match(home, /오늘 할 행동/);
    assert.match(home, /오늘 밤 일정/);
    assert.match(home, /IF/);

    const full = check(renderDaily(d, idx));
    for (const i of d.indicators) assert.ok(full.includes(i.price), `지표 ${i.name}`);
    for (const p of d.points) assert.ok(has(full, plain(p.title)), '투자 포인트');
    for (const e of d.schedule.events) assert.ok(has(full, plain(e.title).slice(0, 15)), '일정');

    const stocks = check(renderStocks(d));
    for (const r of d.master_table.rows) assert.ok(stocks.includes(r.ticker), `종목 ${r.ticker}`);
    for (const t of d.themes) for (const s of t.stocks) assert.ok(stocks.includes(s.ticker));
  });
}

test('한국식 색: 내림은 down, 오름은 up', () => {
  const d = readJson('data/briefing/2026-12-11.json');
  const html = renderDaily(d, idx);
  assert.match(html, /<div class="ind down">\s*<span class="ind-name">코스피<\/span>/);
  assert.match(html, /<div class="ind up">\s*<span class="ind-name">달러\/원<\/span>/);
});

test('날짜 넘기기: 최신은 이전만, 12/11은 앞뒤, 12/1은 다음(12/4)만', () => {
  const [latest, before] = idx.daily;
  const htmlL = renderDaily(readJson(`data/${latest.path}`), idx);
  assert.match(htmlL, new RegExp(`href="#/briefing/${before.date}" aria-label="이전 날짜"`));
  assert.match(htmlL, /class="pg next off"/);
  const html11 = renderDaily(readJson('data/briefing/2026-12-11.json'), idx);
  assert.match(html11, /href="#\/briefing\/2026-12-10" aria-label="이전 날짜"/);
  const html01 = renderDaily(readJson('data/briefing/2026-12-01.json'), idx);
  assert.match(html01, /href="#\/briefing\/2026-12-04" aria-label="다음 날짜"/);
  assert.match(html01, /class="pg prev off"/);
});

test('종목 필터: 익절만 보기', () => {
  const d = readJson('data/briefing/2026-12-11.json');
  const html = renderStocks(d, 'take_profit');
  const n = d.master_table.rows.filter((r) => r.action_type === 'take_profit').length;
  assert.equal((html.match(/<article class="stock /g) || []).length, n);
});

for (const file of listJson('data/weekly')) {
  test(`주간 화면: ${file}`, () => {
    const w = readJson(file);
    const text = check(renderWeekly(w, idx));
    assert.ok(has(text, plain(w.summary).slice(0, 40)));
    for (const h of w.regime.history) assert.ok(text.includes(h.date.slice(5)));
    assert.match(text, /다음 주 미장 일정/);
  });
}

test('빈 상태', () => {
  check(renderHome(null));
  check(renderStocks(null));
});
