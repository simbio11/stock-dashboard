// 종목 탭: 마스터 테이블 → 종목 카드, 테마 덱
import { esc, inline, fmtNum, fmtDate, icon, stripEmoji, hue } from '../format.js';
import { card, para } from './parts.js';
import { ACTION_META } from './home.js';
import { nameOf, namesFrom } from '../names.js';

export const FILTERS = [
  ['all', '전체'],
  ['take_profit', '익절'],
  ['alert', '이탈'],
  ['wait', '대기'],
  ['hold', '보유'],
];

// 지지·저항 사이에서 현재가가 어디쯤인지 막대로 보여준다
function levelBar(r) {
  const s = r.support.length ? Math.min(...r.support) : null;
  const t = r.resistance.length ? Math.max(...r.resistance) : null;
  if (s === null || t === null || r.price === null || t <= s) return '';
  const pct = Math.max(0, Math.min(100, ((r.price - s) / (t - s)) * 100));
  return `<div class="lvl" aria-hidden="true" style="--p:${pct.toFixed(0)}%"><span class="lvl-fill"></span><span class="lvl-dot"></span></div>`;
}

function avatar(ticker) {
  return `<span class="avatar" style="--h:${hue(ticker)}" aria-hidden="true">${esc(String(ticker).slice(0, 2))}</span>`;
}

export function stockCard(r, extra = {}) {
  const name = nameOf(r.ticker, extra);
  const meta = ACTION_META[r.action_type] || { label: '기타', icon: 'info' };
  return `<article class="stock at-${r.action_type}" data-type="${r.action_type}">
    <header>${avatar(r.ticker)}<span class="nm-wrap"><b class="nm">${esc(name)}</b>${name === r.ticker ? '' : `<small class="tk">${esc(r.ticker)}</small>`}</span>
      <span class="badge at-${r.action_type}">${icon(meta.icon)}${esc(meta.label)}</span>
      <span class="px"${r.price === null ? '' : ` data-count="${r.price}"`}>${fmtNum(r.price)}</span></header>
    ${levelBar(r)}
    <div class="lv-row"><span class="down">지지 ${r.support.map(fmtNum).join(' · ') || '—'}</span><span class="up">저항 ${r.resistance.map(fmtNum).join(' · ') || '—'}</span></div>
    <p class="act">${inline(stripEmoji(r.action))}</p>
    ${r.flow ? `<p class="flow">${icon('waves')}<span>${inline(r.flow)}</span></p>` : ''}
  </article>`;
}

function themeStock(s) {
  const field = (label, v) => (v ? `<div class="kv"><span>${label}</span><div>${inline(v)}</div></div>` : '');
  return `<details class="tstock">
    <summary><span class="rank rank-${s.rank}">${s.rank}</span><b>${esc(nameOf(s.ticker, { [s.ticker]: s.name }))}</b><span class="tname">${esc(s.ticker)}</span>${icon('chev-d', 'tchev')}</summary>
    <div class="tstock-body">
    ${field('왜', s.why)}${field('수치', s.stats)}${field('수급', s.flow)}${field('애널', s.analyst)}
    ${field('실적', s.earnings)}${field('코스트', s.cost)}${field('판정', s.verdict)}
    ${field('자료', s.materials)}${field('뉴스', s.news)}
    </div>
  </details>`;
}

export function themeCard(t) {
  const score = typeof t.score === 'number' ? Math.max(0, Math.min(100, t.score)) : null;
  return `<section class="card theme theme-${t.kind}">
    <div class="theme-head">
      <span class="theme-kind">${icon(t.kind === 'lead' ? 'target' : 'bolt')}${t.kind === 'lead' ? '주도' : '변동'} ${t.rank}</span>
      <h2 class="theme-name">${esc(t.name)}</h2>
      <small class="muted">점수 ${t.score ?? '—'} · ${t.size ?? '—'}종목</small>
    </div>
    ${score === null ? '' : `<div class="score-bar" aria-hidden="true"><span style="width:${score}%"></span></div>`}
    ${para(t.summary, 'small')}
    ${t.stocks.map(themeStock).join('')}
  </section>`;
}

export function renderStocks(d, filter = 'all') {
  if (!d) return card('종목', '<div class="empty">아직 브리핑이 없어요.</div>', { icon: 'star' });
  const extra = namesFrom(d);
  const rows = filter === 'all' ? d.master_table.rows : d.master_table.rows.filter((r) => r.action_type === filter);
  const counts = { all: d.master_table.rows.length };
  for (const r of d.master_table.rows) counts[r.action_type] = (counts[r.action_type] || 0) + 1;
  const chips = FILTERS.filter(([k]) => counts[k]).map(([k, label]) =>
    `<a class="fchip${k === filter ? ' on' : ''}" href="#/stocks?f=${k}">${label}<b>${counts[k]}</b></a>`).join('');
  return `<div class="date-line">${icon('clock')}${esc(fmtDate(d.date, d.weekday))} 브리핑 기준</div>
    <div class="fchips">${chips}</div>
    <div class="stock-grid">${rows.map((r) => stockCard(r, extra)).join('') || '<div class="empty">해당 종목이 없어요.</div>'}</div>
    ${para(d.master_table.legend, 'small muted legend')}
    ${para(d.master_table.extra, 'small muted legend')}
    <h2 class="sec-title">${icon('layers')}테마 덱</h2>
    ${(d.themes || []).map(themeCard).join('')}`;
}
