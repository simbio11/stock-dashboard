// 여러 화면이 함께 쓰는 조각들
import { esc, inline, cell, signalChip, IMPORTANCE, dirClass } from '../format.js';

export function card(title, body, { id = '', cls = '', sub = '' } = {}) {
  return `<section class="card ${cls}"${id ? ` id="${esc(id)}"` : ''}>
    ${title ? `<h2 class="card-title">${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</h2>` : ''}
    ${body}
  </section>`;
}

// 접었다 펼 수 있는 섹션 (브리핑 탭용)
export function fold(title, body, { open = false, id = '' } = {}) {
  return `<details class="card fold"${open ? ' open' : ''}${id ? ` id="${esc(id)}"` : ''}>
    <summary class="card-title">${esc(title)}</summary>
    <div class="fold-body">${body}</div>
  </details>`;
}

export function list(items, ordered = false) {
  if (!items || !items.length) return '';
  const tag = ordered ? 'ol' : 'ul';
  return `<${tag} class="lines">${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`;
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

export function indicators(items, { compact = false } = {}) {
  return `<div class="ind-grid${compact ? ' compact' : ''}">${items.map((i) => `
    <div class="ind ${dirClass(i.dir)}">
      <span class="ind-name">${esc(i.name)}</span>
      <span class="ind-price">${esc(i.price)}</span>
      <span class="ind-chg">${esc(i.change)}</span>
    </div>`).join('')}</div>`;
}

export function thermometerAndGate(d) {
  const t = d.thermometer;
  const g = d.regime && d.regime.gate;
  return `<div class="chips">
    ${signalChip(t.signal, t.label, '체온계')}
    ${g ? signalChip(g.signal, g.label, '위험 게이트') : ''}
  </div>`;
}

export function regimeItems(regime) {
  return `<ol class="regime">${regime.items.map((it) => `
    <li>
      <div class="regime-head"><span class="regime-no">${'①②③④⑤⑥'[it.no - 1] || it.no}</span>
        <b>${esc(it.name)}</b>${it.signal ? signalChip(it.signal, it.label) : ''}</div>
      <div class="regime-text">${inline(it.text)}</div>
    </li>`).join('')}</ol>`;
}

export function action(regime) {
  if (!regime || !regime.action) return '';
  return `<div class="action-box"><span class="action-label">오늘 할 행동</span>
    <p>${inline(regime.action)}</p>
    ${(regime.notes || []).map((n) => `<p class="muted small">${inline(n)}</p>`).join('')}
  </div>`;
}

export function schedule(sch, { limit = 0, showDate = false } = {}) {
  const events = limit ? sch.events.slice(0, limit) : sch.events;
  const rows = events.map((e) => `
    <li class="ev imp-${e.importance}">
      <span class="ev-time">${showDate && e.date ? `<small>${esc(e.date.slice(5).replace('-', '/'))}</small>` : ''}${esc(e.time || e.when)}</span>
      <span class="ev-body">${inline(e.title)}${e.expected && e.expected !== '—' ? `<small>${inline(e.expected)}</small>` : ''}</span>
      <span class="imp" title="중요도 ${IMPORTANCE[e.importance]}">${IMPORTANCE[e.importance]}</span>
    </li>`).join('');
  return `<ul class="timeline">${rows}</ul>`;
}

export function scenarios(list) {
  return `<ol class="scen">${list.map((s) => `
    <li>${s.if ? `<div><span class="tag tag-if">IF</span>${inline(s.if)}</div>` : ''}
        <div><span class="tag tag-then">THEN</span>${inline(s.then)}</div></li>`).join('')}</ol>`;
}

export function points(list) {
  return `<ol class="points">${list.map((p) => `<li>${p.title ? `<b>${inline(p.title)}</b>` : ''}<p>${inline(p.text)}</p></li>`).join('')}</ol>`;
}

export function news(n) {
  return `${n.top.length ? `<h3>핵심 ${n.top.length}건</h3>${list(n.top, true)}` : ''}
    ${n.groups.map((g) => `<h3>${esc(g.title)}</h3>${list(g.items)}`).join('')}`;
}

export function pullback(pb) {
  const rows = pb.rows.map((r) => `<tr><td><b>${esc(r.ticker)}</b></td><td class="r">${r.price ?? '—'}</td>
    <td class="r">${r.avg_cost ?? '—'}</td><td class="r ${String(r.gap).startsWith('−') || String(r.gap).startsWith('-') ? 'down' : 'up'}">${esc(r.gap)}</td>
    <td class="r">${r.val ?? '—'}</td><td class="r">${esc(r.profit_zone)}</td><td>${inline(r.verdict)}</td></tr>`).join('');
  return `${para(pb.note, 'muted small')}<div class="table-wrap"><table><thead><tr><th>종목</th><th class="r">현재가</th><th class="r">평균 코스트</th><th class="r">괴리</th><th class="r">VAL</th><th class="r">이익권</th><th>판정</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${list(pb.notes)}${para(pb.source, 'muted small')}`;
}

export function closing(text) {
  return text ? `<blockquote class="closing"><span>✍️ 비비의 한 줄</span>${inline(text)}</blockquote>` : '';
}

export function sourcesBlock(meta) {
  return `${list(meta.sources)}
    ${meta.data_notes ? `<p class="small muted">${inline(meta.data_notes)}</p>` : ''}
    ${meta.collection_failures.length ? `<p class="small warn">수집 실패: ${meta.collection_failures.map(esc).join(' · ')}</p>` : ''}`;
}
