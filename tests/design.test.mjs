// 디자인 개편: 아이콘·숫자 효과·테마·움직임 끄기 설정이 제대로 들어가 있는지 검사
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, readJson, textOf } from './helpers.mjs';
import { icon, stripEmoji, countAttr, hue } from '../js/format.js';
import { renderHome } from '../js/render/home.js';
import { renderDaily } from '../js/render/briefing.js';
import { renderStocks } from '../js/render/stocks.js';

const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const idx = readJson('data/index.json');
const d = readJson('data/briefing/2026-12-11.json');

test('도우미: 이모지 걷기·숫자 속성·아이콘', () => {
  assert.equal(stripEmoji('🌊 시장 수급'), '시장 수급');
  assert.equal(stripEmoji('🇺🇸 미장 리뷰'), '미장 리뷰');
  assert.equal(stripEmoji('☀️ 오늘의 한 줄'), '오늘의 한 줄');
  assert.equal(stripEmoji('VIX 26 🔥'), 'VIX 26 🔥', '뒤쪽 이모지는 그대로');
  assert.equal(countAttr('5,133.45'), ' data-count="5133.45"');
  assert.equal(countAttr('$3,820.10'), ' data-count="3820.10"');
  assert.equal(countAttr('4.929%'), ' data-count="4.929"');
  assert.equal(countAttr('확인불가'), '');
  assert.equal(icon('home'), '<svg class="ic" aria-hidden="true"><use href="#i-home"/></svg>');
  assert.equal(hue('NVDA'), hue('NVDA'));
});

test('화면이 쓰는 아이콘이 모두 index.html 아이콘 묶음에 있음', () => {
  const html = read('index.html');
  const defined = new Set([...html.matchAll(/<symbol id="i-([a-z-]+)"/g)].map((m) => m[1]));
  const used = new Set();
  for (const f of ['js/render/home.js', 'js/render/briefing.js', 'js/render/stocks.js', 'js/render/parts.js', 'js/render/chart.js', 'js/render/portfolio.js', 'js/render/live-parts.js', 'js/app.js', 'index.html']) {
    const src = read(f);
    for (const m of src.matchAll(/icon\('([a-z-]+)'/g)) used.add(m[1]);
    for (const m of src.matchAll(/icon: '([a-z-]+)'/g)) used.add(m[1]);
    for (const m of src.matchAll(/icon\([^()]*\? '([a-z-]+)' : '([a-z-]+)'\)/g)) { used.add(m[1]); used.add(m[2]); }
    for (const m of src.matchAll(/#i-([a-z-]+)/g)) used.add(m[1]);
  }
  const rendered = renderHome(d) + renderDaily(d, idx) + renderStocks(d);
  for (const m of rendered.matchAll(/#i-([a-z-]+)/g)) used.add(m[1]);
  for (const name of used) assert.ok(defined.has(name), `아이콘 i-${name} 없음`);
});

test('홈: 15초 요약·판정 수 타일·숫자 효과', () => {
  const html = renderHome(d);
  assert.match(html, /class="card hero sig-red"/);
  assert.match(html, /class="gauge sig-red"/);
  assert.match(html, /class="gauge sig-yellow"/);
  const n = d.master_table.rows.filter((r) => r.action_type === 'take_profit').length;
  assert.match(html, new RegExp(`class="stat at-take_profit" href="#/stocks\\?f=take_profit">[\\s\\S]*?data-count="${n}">${n}<`));
  assert.match(html, /data-count="5133.45">5,133.45</);
  assert.match(textOf(html), /상승비율/);
});

test('브리핑: 제목 이모지 대신 아이콘, 섹션 바로가기', () => {
  const html = renderDaily(d, idx);
  assert.doesNotMatch(textOf(html.match(/<summary>[\s\S]*?<\/summary>/g).join('')), /[📊🌡🇺📅🔫⭐🌊🔥📰🎯🇰💡]/u);
  for (const id of ['indicators', 'regime', 'schedule', 'points']) {
    assert.match(html, new RegExp(`data-jump="${id}"`));
    assert.match(html, new RegExp(`id="${id}"`));
  }
});

test('스타일: 밝게/어둡게 두 벌, 한국식 색, 동작 줄이기', () => {
  const css = read('css/app.css');
  assert.match(css, /:root\[data-theme="dark"\]/);
  assert.match(css, /prefers-color-scheme: dark/);
  assert.match(css, /--up:/);
  assert.match(css, /--down:/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  const js = read('js/motion.js');
  assert.match(js, /prefers-reduced-motion/);
});

test('서비스 워커 캐시 버전이 v1이 아님 (새 디자인이 반영되도록)', () => {
  assert.doesNotMatch(read('sw.js'), /const VERSION = 'v1'/);
});

test('종목 이름: 티커 대신 한글 이름, 티커는 작게 함께', async () => {
  const { nameOf, namesFrom } = await import('../js/names.js');
  const { stockCard, renderStocks } = await import('../js/render/stocks.js');
  assert.equal(nameOf('NVDA'), '엔비디아');
  assert.equal(nameOf('ZZZZ'), 'ZZZZ');
  assert.equal(nameOf('ZZZZ', { ZZZZ: '가상 종목' }), '가상 종목');
  assert.deepEqual(namesFrom({ themes: [{ stocks: [{ ticker: 'AA', name: 'English Co' }, { ticker: 'BB', name: '비비' }] }] }), { BB: '비비' });
  const html = stockCard({ ticker: 'NVDA', price: 1, support: [], resistance: [], action: 'x', action_type: 'hold', flow: '' });
  assert.match(html, /class="nm">엔비디아</);
  assert.match(html, /class="tk">NVDA</);
  // 실제 브리핑의 고정 관심 종목은 모두 이름으로 보인다
  const fs = await import('node:fs');
  const d = JSON.parse(fs.readFileSync(new URL('./fixtures/data/briefing/2026-12-11.json', import.meta.url)));
  const out = renderStocks(d);
  for (const r of d.master_table.rows) {
    if (['NVDA', 'MSFT', 'AAPL', 'JPM', 'KO', 'MSTR', 'QLD'].includes(r.ticker)) assert.ok(out.includes(`class="nm">${nameOf(r.ticker)}<`), r.ticker);
  }
});

test('애니메이션 이름이 겹치지 않음 (나중 것이 앞 것을 덮어 화면이 밀리지 않게)', () => {
  const css = readFileSync(join(ROOT, 'css/app.css'), 'utf8');
  const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(dup, []);
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important/, 'hidden 속성이 display 규칙보다 이김');
});
