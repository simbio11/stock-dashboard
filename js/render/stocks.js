// 종목 탭: 마스터 테이블 → 종목 카드(관심 고정·정렬·검색), 테마 덱
import { esc, inline, fmtNum, fmtDate, icon, stripEmoji, hue } from '../format.js';
import { card, para } from './parts.js';
import { ACTION_META } from './home.js';
import { nameOf, namesFrom } from '../names.js';

export const FILTERS = [
  ['all', '전체'],
  ['fav', '관심'],
  ['take_profit', '익절'],
  ['alert', '이탈'],
  ['wait', '대기'],
  ['hold', '보유'],
];

export const SORTS = [
  ['brief', '브리핑 순'],
  ['support', '지지선 가까운 순'],
  ['resist', '저항선 가까운 순'],
  ['name', '이름 순'],
];

// 손절가: 데이터의 stop, 없으면 행동 문장 속 "○○ 손절"
export function stopOf(r) {
  if (typeof r.stop === 'number') return r.stop;
  const m = String(r.action || '').match(/([\d,]+\.\d+)\s*손절/);
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

// 현재가에서 가장 가까운 지지·저항까지 거리(%). 지지는 아래로, 저항은 위로 잰다.
export function distances(r) {
  const p = r.price;
  if (typeof p !== 'number' || !p) return { support: null, resist: null };
  const near = (arr) => (arr.length ? Math.min(...arr.map((v) => Math.abs(v - p) / p * 100)) : null);
  return { support: near(r.support || []), resist: near(r.resistance || []) };
}

export function sortRows(rows, sort, names = {}) {
  const out = rows.slice();
  if (sort === 'name') out.sort((a, b) => nameOf(a.ticker, names).localeCompare(nameOf(b.ticker, names), 'ko'));
  if (sort === 'support' || sort === 'resist') {
    const key = sort === 'support' ? 'support' : 'resist';
    const v = (r) => { const d = distances(r)[key]; return d === null ? Infinity : d; };
    out.sort((a, b) => v(a) - v(b));
  }
  return out;
}

// 지지·저항 사이에서 현재가가 어디쯤인지 막대로 보여준다
export function levelBar(r) {
  const s = r.support.length ? Math.min(...r.support) : null;
  const t = r.resistance.length ? Math.max(...r.resistance) : null;
  if (s === null || t === null || r.price === null || t <= s) return '';
  const pct = Math.max(0, Math.min(100, ((r.price - s) / (t - s)) * 100));
  return `<div class="lvl" aria-hidden="true" style="--p:${pct.toFixed(0)}%"><span class="lvl-fill"></span><span class="lvl-dot"></span></div>`;
}

export function avatar(ticker) {
  return `<span class="avatar" style="--h:${hue(ticker)}" aria-hidden="true">${esc(String(ticker).slice(0, 2))}</span>`;
}

export function favButton(ticker, on) {
  return `<button class="fav-btn${on ? ' on' : ''}" type="button" data-fav="${esc(ticker)}" aria-pressed="${on}" aria-label="${on ? '관심 종목에서 빼기' : '관심 종목으로 고정'}">${icon('star')}</button>`;
}

export function stopChip(r) {
  const s = stopOf(r);
  if (s === null) return '';
  // 현재가가 손절가 아래면 "이미 n% 아래", 위면 "n% 남음" (손절가까지 떨어질 여유)
  const has = typeof r.price === 'number' && r.price > 0;
  const below = has && r.price < s;
  const gap = has ? (below ? ((s - r.price) / s) * 100 : ((r.price - s) / r.price) * 100) : null;
  return `<span class="stop-chip${below ? ' below' : ''}">${icon('flag')}손절 <b>${fmtNum(s)}</b>${gap === null ? '' : `<small>${below ? `이미 ${gap.toFixed(1)}% 아래` : `${gap.toFixed(1)}% 남음`}</small>`}</span>`;
}

export function stockLink(ticker, date = '') {
  return `#/stock/${encodeURIComponent(ticker)}${date ? `?d=${date}` : ''}`;
}

export function stockCard(r, extra = {}, { fav = false, sort = 'brief', date = '' } = {}) {
  const name = nameOf(r.ticker, extra);
  const meta = ACTION_META[r.action_type] || { label: '기타', icon: 'info' };
  const dist = distances(r);
  const distLabel = sort === 'support' && dist.support !== null ? `지지선까지 ${dist.support.toFixed(1)}%`
    : sort === 'resist' && dist.resist !== null ? `저항선까지 ${dist.resist.toFixed(1)}%` : '';
  const search = `${name} ${r.ticker}`.toLowerCase();
  return `<article class="stock at-${r.action_type}${fav ? ' is-fav' : ''}" data-type="${r.action_type}" data-search="${esc(search)}">
    <a class="stretch" href="${stockLink(r.ticker, date)}" aria-label="${esc(name)} 자세히 보기"></a>
    <header>${avatar(r.ticker)}<span class="nm-wrap"><b class="nm">${esc(name)}</b>${name === r.ticker ? '' : `<small class="tk">${esc(r.ticker)}</small>`}</span>
      <span class="badge at-${r.action_type}">${icon(meta.icon)}${esc(meta.label)}</span>
      <span class="px"${r.price === null ? '' : ` data-count="${r.price}"`}>${fmtNum(r.price)}</span>
      ${favButton(r.ticker, fav)}</header>
    ${levelBar(r)}
    <div class="lv-row"><span class="down">지지 ${r.support.map(fmtNum).join(' · ') || '—'}</span><span class="up">저항 ${r.resistance.map(fmtNum).join(' · ') || '—'}</span></div>
    ${stopChip(r) || distLabel ? `<div class="chip-row">${stopChip(r)}${distLabel ? `<span class="dist-chip">${esc(distLabel)}</span>` : ''}</div>` : ''}
    <p class="act">${inline(stripEmoji(r.action))}</p>
    ${r.flow ? `<p class="flow">${icon('waves')}<span>${inline(r.flow)}</span></p>` : ''}
  </article>`;
}

function themeStock(s, inTable, date) {
  const field = (label, v) => (v ? `<div class="kv"><span>${label}</span><div>${inline(v)}</div></div>` : '');
  return `<details class="tstock">
    <summary><span class="rank rank-${s.rank}">${s.rank}</span><b>${esc(nameOf(s.ticker, { [s.ticker]: s.name }))}</b><span class="tname">${esc(s.ticker)}</span>${icon('chev-d', 'tchev')}</summary>
    <div class="tstock-body">
    ${field('왜', s.why)}${field('수치', s.stats)}${field('수급', s.flow)}${field('애널', s.analyst)}
    ${field('실적', s.earnings)}${field('코스트', s.cost)}${field('판정', s.verdict)}
    ${field('자료', s.materials)}${field('뉴스', s.news)}
    ${inTable ? `<a class="more-link small-link" href="${stockLink(s.ticker, date)}">종목 화면 열기${icon('chev-r')}</a>` : ''}
    </div>
  </details>`;
}

export function themeCard(t, inTable = new Set(), date = '') {
  const score = typeof t.score === 'number' ? Math.max(0, Math.min(100, t.score)) : null;
  return `<section class="card theme theme-${t.kind}">
    <div class="theme-head">
      <span class="theme-kind">${icon(t.kind === 'lead' ? 'target' : 'bolt')}${t.kind === 'lead' ? '주도' : '변동'} ${t.rank}</span>
      <h2 class="theme-name">${esc(t.name)}</h2>
      <small class="muted">점수 ${t.score ?? '—'} · ${t.size ?? '—'}종목</small>
    </div>
    ${score === null ? '' : `<div class="score-bar" aria-hidden="true"><span style="width:${score}%"></span></div>`}
    ${para(t.summary, 'small')}
    ${t.stocks.map((s) => themeStock(s, inTable.has(s.ticker), date)).join('')}
  </section>`;
}

function query(filter, sort) {
  const q = new URLSearchParams();
  if (filter !== 'all') q.set('f', filter);
  if (sort !== 'brief') q.set('s', sort);
  const s = q.toString();
  return s ? `?${s}` : '';
}

export function renderStocks(d, filter = 'all', { sort = 'brief', favs = [], date = '' } = {}) {
  if (!d) return card('종목', '<div class="empty">아직 브리핑이 없어요.</div>', { icon: 'star' });
  const favSet = new Set(favs);
  const extra = namesFrom(d);
  const all = d.master_table.rows;
  const counts = { all: all.length, fav: all.filter((r) => favSet.has(r.ticker)).length };
  for (const r of all) counts[r.action_type] = (counts[r.action_type] || 0) + 1;
  let rows = filter === 'all' ? all : filter === 'fav' ? all.filter((r) => favSet.has(r.ticker)) : all.filter((r) => r.action_type === filter);
  rows = sortRows(rows, sort, extra);
  // 관심 종목은 늘 맨 위
  const pinned = rows.filter((r) => favSet.has(r.ticker));
  const rest = rows.filter((r) => !favSet.has(r.ticker));
  const base = date ? `#/stocks/${date}` : '#/stocks';
  const chips = FILTERS.filter(([k]) => counts[k] || k === 'fav').map(([k, label]) =>
    `<a class="fchip${k === filter ? ' on' : ''}" href="${base}${query(k, sort)}">${k === 'fav' ? icon('star', 'fchip-ic') : ''}${label}<b>${counts[k] || 0}</b></a>`).join('');
  const sortOpts = SORTS.map(([k, label]) => `<option value="${base}${query(filter, k)}"${k === sort ? ' selected' : ''}>${label}</option>`).join('');
  const one = (r) => stockCard(r, extra, { fav: favSet.has(r.ticker), sort, date });
  const empty = filter === 'fav'
    ? `<div class="empty">${icon('star')}<p>카드 오른쪽 위 별을 누르면 관심 종목으로 고정돼요.</p></div>`
    : '<div class="empty">해당 종목이 없어요.</div>';
  const inTable = new Set(all.map((r) => r.ticker));
  return `<div class="date-line">${icon('clock')}${esc(fmtDate(d.date, d.weekday))} 브리핑 기준</div>
    <div class="stock-tools">
      <label class="search-box">${icon('search')}<input type="search" class="stock-search" placeholder="종목 이름이나 티커로 찾기" aria-label="종목 찾기" autocomplete="off"></label>
      <label class="sort-box">${icon('sort')}<select class="stock-sort" aria-label="정렬">${sortOpts}</select></label>
    </div>
    <div class="fchips">${chips}</div>
    <div class="stock-grid">
      ${pinned.length ? `<h3 class="grid-label">${icon('star')}관심 종목</h3>${pinned.map(one).join('')}${rest.length ? '<h3 class="grid-label">나머지 종목</h3>' : ''}` : ''}
      ${rest.map(one).join('')}
      ${rows.length ? '' : empty}
      <div class="empty search-empty" hidden>찾는 종목이 없어요.</div>
    </div>
    ${para(d.master_table.legend, 'small muted legend')}
    ${para(d.master_table.extra, 'small muted legend')}
    <h2 class="sec-title">${icon('layers')}테마 덱</h2>
    ${(d.themes || []).map((t) => themeCard(t, inTable, date)).join('')}`;
}

// 검색어로 카드 거르기 (브라우저 화면에서 바로)
export function applySearch(root, q) {
  const words = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  root.querySelectorAll('.stock[data-search]').forEach((el) => {
    const ok = words.every((w) => el.dataset.search.includes(w));
    el.hidden = !ok;
    if (ok) shown += 1;
  });
  root.querySelectorAll('.grid-label').forEach((el) => { el.hidden = words.length > 0; });
  const none = root.querySelector('.search-empty');
  if (none) none.hidden = shown > 0 || !words.length;
  return shown;
}
