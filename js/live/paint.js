// 시세가 들어오면 화면 전체를 다시 그리지 않고 숫자 칸만 고친다 (브라우저 전용).
import { fmtQuote, chgText, srcBadge, sparkPath, statusText, statusTone } from '../render/live-parts.js';
import { marketOf } from './markets.js';
import { pfFields } from '../portfolio.js';

function flash(el, dir) {
  el.classList.remove('flash-up', 'flash-down');
  void el.offsetWidth;
  el.classList.add(dir === 'down' ? 'flash-down' : 'flash-up');
}

export function paintQuotes(root, hub, changed = null) {
  root.querySelectorAll('[data-q]').forEach((el) => {
    const sym = el.dataset.q;
    if (changed && !changed.has(sym)) return;
    const q = hub.get(sym);
    if (!q || q.source === 'briefing' || q.source === 'demo') return;
    const p = el.querySelector('.q-price');
    const c = el.querySelector('.q-chg');
    if (p) {
      const text = fmtQuote(sym, q.price);
      if (p.textContent !== text) {
        const before = Number(p.dataset.v || 0);
        p.textContent = text;
        p.dataset.v = String(q.price);
        if (before) flash(p, q.price < before ? 'down' : 'up');
      }
    }
    if (c) {
      const ch = chgText(q);
      const span = c.querySelector('span') || c;
      span.textContent = ch.text;
      for (const k of ['up', 'down', 'flat']) el.classList.toggle(k, k === ch.dir);
    }
    const badge = el.querySelector('.src');
    if (badge) badge.outerHTML = srcBadge(q, marketOf(sym));
  });
  root.querySelectorAll('[data-spark]').forEach((path) => {
    const d = sparkPath(hub.ticks(path.dataset.spark));
    if (d) { path.setAttribute('d', d); const svg = path.closest && path.closest('svg'); if (svg) svg.classList.remove('empty'); }
  });
}

export function paintPortfolio(root, pf, fx) {
  if (!root.querySelector('[data-pf]')) return;
  const f = pfFields(pf, fx);
  root.querySelectorAll('[data-pf]').forEach((el) => {
    const v = f[el.dataset.pf];
    if (!v) return;
    if (el.textContent !== v.text) el.textContent = v.text;
    if (v.cls !== undefined) for (const k of ['up', 'down', 'flat']) el.classList.toggle(k, k === v.cls);
  });
}

export function paintStatus(root, status) {
  root.querySelectorAll('[data-status]').forEach((li) => {
    const k = li.dataset.status;
    li.className = `tone-${statusTone(status[k])}`;
    const b = li.querySelector('b');
    if (b) b.textContent = statusText(k, status[k]);
  });
}
