// 여러 화면이 함께 쓰는 조각들
import { esc, inline, cell, signalChip, IMPORTANCE, dirClass, icon, stripEmoji, countAttr, SIGNAL_LABEL } from '../format.js';
import { nameTag } from '../names.js';

function titleRow(title, { icon: ic = '', sub = '', tag = 'h2' } = {}) {
  return `<${tag} class="card-title">${ic ? `<span class="title-ic">${icon(ic)}</span>` : ''}<span class="title-text">${esc(stripEmoji(title))}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</${tag}>`;
}

export function card(title, body, { id = '', cls = '', sub = '', icon: ic = '' } = {}) {
  return `<section class="card ${cls}"${id ? ` id="${esc(id)}"` : ''}>
    ${title ? titleRow(title, { icon: ic, sub }) : ''}
    ${body}
  </section>`;
}

// 접었다 펼 수 있는 섹션 (브리핑 탭용)
export function fold(title, body, { open = false, id = '', icon: ic = '', sub = '' } = {}) {
  return `<details class="card fold"${open ? ' open' : ''}${id ? ` id="${esc(id)}"` : ''}>
    <summary>${titleRow(title, { icon: ic, sub, tag: 'span' })}<span class="fold-chev">${icon('chev-d')}</span></summary>
    <div class="fold-body">${body}</div>
  </details>`;
}

export function list(items, ordered = false) {
  if (!items || !items.length) return '';
  const tag = ordered ? 'ol' : 'ul';
  return `<${tag} class="lines${ordered ? ' num' : ''}">${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`;
}

export function para(text, cls = '') {
  return text ? `<p class="${cls}">${inline(text)}</p>` : '';
}

export function table(tbl, { cls = '' } = {}) {
  if (!tbl) return '';
  const align = tbl.align || [];
  const th = tbl.columns.map((c, i) => `<th class="${align[i] === 'right' ? 'r' : ''}">${inline(c)}</th>`).join('');
  const rows = tbl.rows.map((r) => `<tr>${r.map((v, i) => {
    const c = cell(v);
    return `<td class="${[c.cls, align[i] === 'right' ? 'r' : ''].join(' ').trim()}">${c.html}</td>`;
  }).join('')}</tr>`).join('');
  return `<div class="table-wrap ${cls}"><table><thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

export function blocks(bs) {
  return (bs || []).map((b) => {
    if (b.type === 'table') return table(b);
    if (b.type === 'bullets') return list(b.items);
    if (b.type === 'ordered') return list(b.items, true);
    return para(b.text);
  }).join('');
}

// 지표 타일. compact = 홈에서 옆으로 넘기는 띠
export function indicators(items, { compact = false } = {}) {
  return `<div class="ind-grid${compact ? ' compact' : ''}">${items.map((i) => {
    const d = dirClass(i.dir);
    return `
    <div class="ind ${d}">
      <span class="ind-name">${esc(i.name)}</span>
      <span class="ind-price"${countAttr(i.price)}>${esc(i.price)}</span>
      <span class="ind-chg">${d === 'flat' ? '' : icon(d === 'up' ? 'up' : 'down')}${esc(i.change)}</span>
    </div>`;
  }).join('')}</div>`;
}

// 신호등 막대: 초록·노랑·빨강 중 켜진 칸
function meter(signal) {
  return `<span class="meter" aria-hidden="true">${['green', 'yellow', 'red'].map((s) => `<i class="m-${s}${s === signal ? ' on' : ''}"></i>`).join('')}</span>`;
}

export function gauge(kind, sig, label, sub = '') {
  return `<div class="gauge sig-${sig || 'none'}">
    <div class="gauge-head">${icon(kind === '체온계' ? 'thermo' : 'shield')}<span>${esc(kind)}</span></div>
    <div class="gauge-label"><i class="pulse-dot" aria-hidden="true"></i>${esc(label ?? '—')}</div>
    ${meter(sig)}
    <div class="gauge-sub">${esc(sub || SIGNAL_LABEL[sig] || '')}</div>
  </div>`;
}

// 체온계·위험 게이트. big = 나란히 큰 칸으로
export function thermometerAndGate(d, { big = false } = {}) {
  const t = d.thermometer;
  const g = d.regime && d.regime.gate;
  if (big) {
    return `<div class="gauges">
      ${gauge('체온계', t.signal, t.label, t.hy_oas ? `HY OAS ${t.hy_oas}` : '')}
      ${g ? gauge('위험 게이트', g.signal, g.label, d.regime.as_of ? `${d.regime.as_of.slice(5, 10).replace('-', '/')} ${d.regime.as_of.slice(11)} 기준` : '') : ''}
    </div>`;
  }
  return `<div class="chips">
    ${signalChip(t.signal, t.label, '체온계')}
    ${g ? signalChip(g.signal, g.label, '위험 게이트') : ''}
  </div>`;
}

export function regimeItems(regime) {
  return `<ol class="regime">${regime.items.map((it) => `
    <li class="sig-${it.signal || 'none'}">
      <div class="regime-head"><span class="regime-no">${esc(it.no)}</span>
        <b>${esc(it.name)}</b>${it.signal ? signalChip(it.signal, it.label) : ''}</div>
      <div class="regime-text">${inline(it.text)}</div>
    </li>`).join('')}</ol>`;
}

export function action(regime) {
  if (!regime || !regime.action) return '';
  return `<div class="action-box">
    <span class="action-label">${icon('bolt')}오늘 할 행동${regime.action_code ? ` <code class="action-code">${esc(regime.action_code)}</code>` : ''}</span>
    <p class="action-main">${inline(regime.action)}</p>
    ${(regime.notes || []).map((n) => `<p class="muted small">${inline(n)}</p>`).join('')}
  </div>`;
}

// 일정 시각(KST) → ms. 시각을 모르면 0
const evTime = (e) => (e.date && /^\d{1,2}:\d{2}$/.test(e.time || '') ? Date.parse(`${e.date}T${e.time.padStart(5, '0')}:00+09:00`) || 0 : 0);

// 브리핑 날짜 기준 '오늘'·'내일' 이름표
export function dayLabel(date, base) {
  if (!date) return '';
  const short = date.slice(5).replace('-', '/');
  if (!base) return short;
  const diff = Math.round((Date.parse(date) - Date.parse(base)) / 86400000);
  if (diff === 0) return '오늘';
  if (diff === 1) return '내일';
  if (diff > 1) return `D-${diff}`;
  return short;
}

export function schedule(sch, { limit = 0, showDate = false, base = '', now = 0 } = {}) {
  const events = limit ? sch.events.slice(0, limit) : sch.events;
  const first = base || (events[0] && events[0].date) || '';
  let last = null;
  const rows = events.map((e) => {
    const head = showDate && e.date && e.date !== last
      ? (() => { const lab = dayLabel(e.date, first); const short = e.date.slice(5).replace('-', '/'); return `<li class="ev-day"><span>${esc(lab)}</span>${lab === short ? '' : `<small>${esc(short)}</small>`}</li>`; })() : '';
    last = e.date || last;
    return `${head}
    <li class="ev imp-${e.importance}${now && evTime(e) && evTime(e) < now ? ' past' : ''}">
      <span class="ev-time">${esc(e.time || e.when)}</span>
      <span class="ev-dot" aria-hidden="true"></span>
      <span class="ev-body">${inline(e.title)}${e.expected && e.expected !== '—' ? `<small>${inline(e.expected)}</small>` : ''}</span>
      <span class="imp" title="중요도 ${IMPORTANCE[e.importance]}">${IMPORTANCE[e.importance]}</span>
    </li>`;
  }).join('');
  return `<ul class="timeline">${rows}</ul>`;
}

export function scenarios(list) {
  return `<ol class="scen">${list.map((s, i) => `
    <li><span class="scen-no">${i + 1}</span><div class="scen-body">
      ${s.if ? `<div class="scen-if"><span class="tag tag-if">IF</span><div>${inline(s.if)}</div></div>` : ''}
      <div class="scen-then"><span class="tag tag-then">THEN</span><div>${inline(s.then)}</div></div>
    </div></li>`).join('')}</ol>`;
}

export function points(list) {
  return `<ol class="points">${list.map((p, i) => `<li><span class="pt-no">${i + 1}</span><div>${p.title ? `<b>${inline(p.title)}</b>` : ''}<p>${inline(p.text)}</p></div></li>`).join('')}</ol>`;
}

export function news(n) {
  return `${n.top.length ? `<h3 class="sub-h">핵심 ${n.top.length}건</h3>${list(n.top, true)}` : ''}
    ${n.groups.map((g) => `<h3 class="sub-h">${esc(stripEmoji(g.title))}</h3>${list(g.items)}`).join('')}`;
}

export function pullback(pb) {
  const rows = pb.rows.map((r) => `<tr><td>${nameTag(r.ticker, {}, esc)}</td><td class="r">${r.price ?? '—'}</td>
    <td class="r">${r.avg_cost ?? '—'}</td><td class="r ${String(r.gap).startsWith('−') || String(r.gap).startsWith('-') ? 'down' : 'up'}">${esc(r.gap)}</td>
    <td class="r">${r.val ?? '—'}</td><td class="r">${esc(r.profit_zone)}</td><td>${inline(r.verdict)}</td></tr>`).join('');
  return `${para(pb.note, 'muted small')}<div class="table-wrap"><table><thead><tr><th>종목</th><th class="r">현재가</th><th class="r">평균 코스트</th><th class="r">괴리</th><th class="r">VAL</th><th class="r">이익권</th><th>판정</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${list(pb.notes)}${para(pb.source, 'muted small')}`;
}

export function closing(text) {
  return text ? `<blockquote class="closing"><span class="closing-who">${icon('quote')}비비의 한 줄</span>${inline(text)}</blockquote>` : '';
}

export function sourcesBlock(meta) {
  return `${list(meta.sources)}
    ${meta.data_notes ? `<p class="small muted">${inline(meta.data_notes)}</p>` : ''}
    ${meta.collection_failures.length ? `<p class="small warn">${icon('alert')}수집 실패: ${meta.collection_failures.map(esc).join(' · ')}</p>` : ''}`;
}

// 상승·하락 종목 수 막대
export function breadth(b) {
  if (!b || !b.total) return '';
  const up = (b.up / b.total) * 100;
  const down = (b.down / b.total) * 100;
  return `<div class="breadth" aria-label="상승 ${b.up} 하락 ${b.down}">
    <div class="breadth-bar"><span class="up-bg" style="width:${up.toFixed(1)}%"></span><span class="down-bg" style="width:${down.toFixed(1)}%"></span></div>
    <div class="breadth-num"><span class="up">상승 <b data-count="${b.up}">${b.up.toLocaleString('en-US')}</b></span><span class="muted">상승비율 <b>${b.up_ratio}%</b></span><span class="down">하락 <b data-count="${b.down}">${b.down.toLocaleString('en-US')}</b></span></div>
  </div>`;
}
