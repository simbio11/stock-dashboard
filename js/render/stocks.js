// 종목 탭: 마스터 테이블 → 종목 카드(관심 고정·정렬·검색), 테마 덱
import { valuationChip } from './briefing.js';
import { esc, inline, fmtNum, fmtDate, icon, stripEmoji, hue } from '../format.js';
import { card, para } from './parts.js';
import { ACTION_META } from './home.js';
import { nameOf, namesFrom } from '../names.js';
import { fmtQuote, chgText } from './live-parts.js';
import { earnChip } from './earnings.js';
import { CASH_LIKE } from '../etf.js';

export const FILTERS = [
  ['all', '전체'],
  ['fav', '관심'],
  ['buy', '매수'],
  ['take_profit', '익절'],
  ['alert', '이탈'],
  ['wait', '대기'],
  ['hold', '보유'],
];

export const SORTS = [
  ['brief', '브리핑 순'],
  ['support', '지지·VAL 가까운 순'],
  ['resist', '저항선 가까운 순'],
  ['name', '이름 순'],
];

// 손절가: 데이터의 stop, 없으면 행동 문장 속 "○○ 손절"
// 브리핑에 손절가가 따로 없고 VAL만 있으면 VAL −3%를 브리핑 손절선으로 본다(브리핑 전략의 VAL −3% 손절)
export const VAL_STOP_PCT = 3;
const r2 = (n) => Math.round(n * 100) / 100;
export function stopOf(r) {
  if (typeof r.stop === 'number') return r.stop;
  const m = String(r.action || '').match(/([\d,]+\.\d+)\s*손절/);
  if (m) return Number(m[1].replace(/,/g, ''));
  return stopIsVal(r) ? r2(r.val * (1 - VAL_STOP_PCT / 100)) : null;
}
export { CASH_LIKE };
// 손절가가 VAL에서 계산한 값인지
export function stopIsVal(r) {
  // 12/14 밤부터 브리핑이 '손절선' 열(VAL −3%)을 직접 준다: 그 값이 VAL −3%와 같으면 같은 기준으로 본다
  if (typeof r.stop === 'number') return typeof r.val === 'number' && r.val > 0 && !CASH_LIKE.has(r.ticker) && Math.abs(r.stop - r.val * (1 - VAL_STOP_PCT / 100)) <= 0.02;
  return !/[\d,]+\.\d+\s*손절/.test(String(r.action || '')) && typeof r.val === 'number' && r.val > 0 && !CASH_LIKE.has(r.ticker);
}

// 그 전 거래일 종가: 브리핑에 있으면 그 값, 없으면 전일비(%)로 되짚는다
export function prevCloseOf(r) {
  if (typeof r.prev_close === 'number' && r.prev_close > 0) return r.prev_close;
  if (typeof r.price === 'number' && typeof r.change_pct === 'number' && r.change_pct > -100) return r2(r.price / (1 + r.change_pct / 100));
  return null;
}

const signedPct = (v, digits = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}%`;
// 새 모양 종목표(지지·저항 대신 VAL·ATR14)의 한 줄
export function valLine(r) {
  if (typeof r.val !== 'number') return '';
  const gapPct = typeof r.val_gap_pct === 'number' ? r.val_gap_pct : (typeof r.price === 'number' ? ((r.price - r.val) / r.val) * 100 : null);
  return `<div class="lv-row val-row"><span class="${gapPct !== null && gapPct < 0 ? 'down' : ''}">VAL ${fmtNum(r.val)}${gapPct === null ? '' : ` <small>(${signedPct(gapPct)})</small>`}</span>${typeof r.atr14 === 'number' ? `<span class="muted">ATR14 ${fmtNum(r.atr14)}</span>` : ''}${typeof r.change_pct === 'number' ? `<span class="${r.change_pct >= 0 ? 'up' : 'down'}">전일비 ${signedPct(r.change_pct, 2)}</span>` : ''}</div>`;
}

// 현재가에서 가장 가까운 지지·저항까지 거리(%). 지지는 아래로, 저항은 위로 잰다.
export function distances(r) {
  const p = r.price;
  if (typeof p !== 'number' || !p) return { support: null, resist: null };
  const near = (arr) => (arr.length ? Math.min(...arr.map((v) => Math.abs(v - p) / p * 100)) : null);
  const sup = (r.support || []).length ? r.support : typeof r.val === 'number' ? [r.val] : [];
  return { support: near(sup), resist: near(r.resistance || []) };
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
// 지지·저항 칸이 있는 옛 모양인지 (새 모양은 VAL만 있다)
export const hasLevels = (r) => (r.support || []).length > 0 || (r.resistance || []).length > 0 || typeof r.val !== 'number';

export function levelBar(r) {
  const s = (r.support || []).length ? Math.min(...r.support) : null;
  const t = (r.resistance || []).length ? Math.max(...r.resistance) : null;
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

export function stockCard(r, extra = {}, { fav = false, sort = 'brief', date = '', earn = null } = {}) {
  const name = nameOf(r.ticker, extra);
  const meta = ACTION_META[r.action_type] || { label: '기타', icon: 'info' };
  const dist = distances(r);
  const distLabel = sort === 'support' && dist.support !== null ? `${hasLevels(r) ? '지지선' : 'VAL'}까지 ${dist.support.toFixed(1)}%`
    : sort === 'resist' && dist.resist !== null ? `저항선까지 ${dist.resist.toFixed(1)}%` : '';
  const search = `${name} ${r.ticker}`.toLowerCase();
  return `<article class="stock at-${r.action_type}${fav ? ' is-fav' : ''}" data-t="${esc(r.ticker)}" data-type="${r.action_type}" data-search="${esc(search)}">
    <a class="stretch" href="${stockLink(r.ticker, date)}" aria-label="${esc(name)} 자세히 보기"></a>
    <header>${avatar(r.ticker)}<span class="nm-wrap"><b class="nm">${esc(name)}</b>${name === r.ticker ? '' : `<small class="tk">${esc(r.ticker)}</small>`}</span>
      <span class="badge at-${r.action_type}">${icon(meta.icon)}${esc(meta.label)}</span>
      <span class="px"${r.price === null ? '' : ` data-count="${r.price}"`}>${fmtNum(r.price)}</span>
      ${favButton(r.ticker, fav)}</header>
    ${levelBar(r)}
    ${hasLevels(r) ? `<div class="lv-row"><span class="down">지지 ${r.support.map(fmtNum).join(' · ') || '—'}</span><span class="up">저항 ${r.resistance.map(fmtNum).join(' · ') || '—'}</span></div>` : valLine(r)}
    ${r.sector || r.valuation ? `<p class="sector small muted">${esc(r.sector || '')}${r.valuation ? ` ${valuationChip(`밸류 ${r.valuation}`, r.valuation_type)}` : ''}</p>` : ''}
    ${stopChip(r) || distLabel || earn ? `<div class="chip-row">${stopChip(r)}${distLabel ? `<span class="dist-chip">${esc(distLabel)}</span>` : ''}${earnChip(r.ticker, earn)}</div>` : ''}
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

export function renderStocks(d, filter = 'all', { sort = 'brief', favs = [], date = '', quotes = {}, earn = null } = {}) {
  if (!d) return card('종목', '<div class="empty">아직 브리핑이 없어요.</div>', { icon: 'star' });
  const favSet = new Set(favs);
  const extra = namesFrom(d);
  const all = d.master_table.rows;
  const tableSet = new Set(all.map((r) => r.ticker));
  // 검색으로 넣은, 이 날 종목표에 없는 관심 종목
  const outside = favs.filter((t) => !tableSet.has(t));
  const counts = { all: all.length, fav: all.filter((r) => favSet.has(r.ticker)).length + outside.length };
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
  const one = (r) => stockCard(r, extra, { fav: favSet.has(r.ticker), sort, date, earn });
  const showOutside = (filter === 'all' || filter === 'fav') && outside.length > 0;
  const empty = filter === 'fav' && !showOutside
    ? `<div class="empty">${icon('star')}<p>카드 오른쪽 위 별을 누르면 관심 종목으로 고정돼요. 위 검색창에서 브리핑 밖 종목도 찾아 넣을 수 있어요.</p></div>`
    : '<div class="empty">해당 종목이 없어요.</div>';
  const inTable = new Set(all.map((r) => r.ticker));
  return `<div class="date-line">${icon('clock')}${esc(fmtDate(d.date, d.weekday))} 브리핑 기준${priceDateText(d)}</div>
    <div class="stock-tools">
      <label class="search-box">${icon('search')}<input type="search" class="stock-search" placeholder="이름·티커로 찾기, 다른 종목도 추가" aria-label="종목 찾기" autocomplete="off" enterkeyhint="search"></label>
      <label class="sort-box">${icon('sort')}<select class="stock-sort" aria-label="정렬">${sortOpts}</select></label>
    </div>
    <section class="sym-results" data-sym-results aria-live="polite" hidden></section>
    <div class="fchips">${chips}</div>
    ${showOutside ? `<div class="stock-grid outside-grid"><h3 class="grid-label">${icon('star')}브리핑 밖 관심 종목</h3>${outside.map((t) => outsideCard(t, quotes[t], extra, earn)).join('')}</div>` : ''}
    <div class="stock-grid">
      ${pinned.length ? `<h3 class="grid-label">${icon('star')}관심 종목</h3>${pinned.map(one).join('')}${rest.length ? '<h3 class="grid-label">나머지 종목</h3>' : ''}` : ''}
      ${rest.map(one).join('')}
      ${rows.length || showOutside ? '' : empty}
      <div class="empty search-empty" hidden>브리핑 종목 중에는 찾는 종목이 없어요.</div>
    </div>
    ${d.master_table.footnote ? para(d.master_table.footnote.replace(/^\(|\)$/g, ''), 'small muted legend') : ''}
    ${para(d.master_table.legend, 'small muted legend')}
    ${para(d.master_table.extra, 'small muted legend')}
    <h2 class="sec-title">${icon('layers')}테마 덱</h2>
    ${(d.themes || []).map((t) => themeCard(t, inTable, date)).join('')}`;
}

// 종목표 가격이 어느 날 종가인지 (브리핑에 적혀 있을 때만)
export function priceDateText(d) {
  const pd = d && d.master_table && d.master_table.price_date;
  if (!pd) return '';
  const [y, m, dd] = pd.split('-').map(Number);
  const wd = '일월화수목금토'[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
  return ` · 가격 ${m}/${dd}(${wd}) 종가`;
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

// 브리핑 종목표에 없는 관심 종목 카드 (실시간 시세만, 판정 없음)
export function outsideCard(t, q, extra = {}, earn = null) {
  const name = nameOf(t, extra);
  const live = q && q.source !== 'briefing' && q.source !== 'demo' && typeof q.price === 'number';
  const ch = live ? chgText(q) : { text: '시세 기다리는 중', dir: 'flat' };
  return `<article class="stock xfav ${ch.dir}" data-q="${esc(t)}" data-search="${esc(`${name} ${t}`.toLowerCase())}">
    <a class="stretch" href="${stockLink(t)}" aria-label="${esc(name)} 자세히 보기"></a>
    <header>${avatar(t)}<span class="nm-wrap"><b class="nm">${esc(name)}</b>${name === t ? '' : `<small class="tk">${esc(t)}</small>`}</span>
      <span class="px q-price">${live ? fmtQuote(t, q.price) : '—'}</span>
      ${favButton(t, true)}</header>
    <p class="small muted xfav-line"><span class="q-chg"><span>${esc(ch.text)}</span></span> · 브리핑 판정 없음</p>
    ${earnChip(t, earn) ? `<div class="chip-row">${earnChip(t, earn)}</div>` : ''}
  </article>`;
}

const SEARCH_NOTE = {
  nokey: '설정 &gt; 실시간 시세에 Finnhub 키를 넣으면 미국 상장 종목 전체에서 찾아요. 지금은 아는 이름이나 티커를 그대로 넣을 수 있어요.',
  badkey: 'Finnhub 키가 맞지 않아 전체 검색을 못 했어요. 아는 이름이나 티커는 그대로 넣을 수 있어요.',
  limit: 'Finnhub 무료 한도(분당 약 60회)에 걸렸어요. 잠시 뒤 다시 쳐 보세요.',
  error: '검색을 못 했어요. 인터넷 연결을 확인해 주세요. 티커는 그대로 넣을 수 있어요.',
};

// 검색창 아래 "다른 종목" 결과. 종목표에 있는 건 목록에서 이미 걸러지므로 바로가기만
export function symResults(res, { favs = [], inTable = new Set(), query = '' } = {}) {
  if (!res || !query) return '';
  const favSet = new Set(favs);
  const items = (res.items || []).filter((x) => !inTable.has(x.symbol));
  const row = (x) => {
    const on = favSet.has(x.symbol);
    const name = x.name || nameOf(x.symbol);
    const sub = [x.symbol !== name ? x.symbol : '', x.type, x.typed ? '입력한 티커' : ''].filter(Boolean).join(' · ');
    return `<li class="sym-item">${avatar(x.symbol)}<span class="nm-wrap"><b class="nm">${esc(name)}</b>${sub ? `<small class="tk">${esc(sub)}</small>` : ''}</span>
      ${on ? `<a class="btn small" href="${stockLink(x.symbol)}">넣음 · 보기</a>`
        : `<button class="btn small" type="button" data-add-sym="${esc(x.symbol)}" data-name="${esc(x.name || '')}">${icon('plus')}추가</button>`}</li>`;
  };
  const note = SEARCH_NOTE[res.status];
  const link = res.status === 'nokey' || res.status === 'badkey' ? ` <a href="#/settings">설정 열기</a>` : '';
  return `<h3 class="grid-label">${icon('search')}브리핑 밖에서 찾기</h3>
    ${items.length ? `<ul class="sym-list">${items.map(row).join('')}</ul>` : `<p class="small muted">${res.status === 'loading' ? '찾는 중이에요…' : '브리핑 밖에서는 찾은 종목이 없어요.'}</p>`}
    ${note ? `<p class="small muted">${note}${link}</p>` : ''}
    <p class="small muted">추가한 종목은 관심 종목에 들어가 실시간 시세·기업 지표·차트를 볼 수 있어요. 브리핑 판정과 신호는 브리핑 종목에만 있어요.</p>`;
}
