// 아침 한 화면 요약: 꼭 볼 것만 줄 단위로. 줄마다 자세히 볼 곳으로 이어진다.
import { esc, icon, signalChip, fmtDate, dirClass, IMPORTANCE } from '../format.js';
import { pfFields } from '../portfolio.js';
import { pfx } from './portfolio.js';

const md = (date) => (date ? `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}` : '');

function row(ic, label, body, link = '') {
  const inner = `<span class="mn-ic">${icon(ic)}</span><span class="mn-label">${esc(label)}</span><div class="mn-body">${body}</div>${link ? `<span class="chev">${icon('chev-r')}</span>` : ''}`;
  return link ? `<a class="mn-row" href="${esc(link)}">${inner}</a>` : `<div class="mn-row">${inner}</div>`;
}

export function renderMorning(m, { pf = null, fx = 0, unread = false } = {}) {
  const market = esc([m.market.text, m.market.next && `다음 개장 ${m.market.next}`, m.market.early].filter(Boolean).join(' · '));
  if (m.empty) {
    return `<section class="card morning">${row('clock', '장', `<p>${market}</p>`)}<div class="empty">아직 브리핑이 없어요.</div></section>`;
  }
  const f = pf && pf.rows.length ? pfFields(pf, fx) : null;
  const rows = [];
  rows.push(row('shield', '시장', `<div class="chips">${m.signals.map((s) => signalChip(s.signal, s.label, s.kind)).join('')}</div>${m.code ? `<p class="mn-code"><code>${esc(m.code.code)}</code> ${esc(m.code.label)}</p>` : m.action ? `<p>${esc(m.action)}</p>` : ''}${m.radar ? `<p class="mn-sub">고점·바닥 레이더 ${esc(m.radar.label)}${m.radar.note ? ` · ${esc(m.radar.note)}` : ''}</p>` : ''}`, `#/briefing/${m.date}`));
  if (m.indicators.length) {
    rows.push(row('pulse', '지수', `<div class="mn-ind">${m.indicators.map((x) => `<span><small>${esc(x.name)}</small> ${x.name === 'VIX' && x.price ? `${esc(x.price)} ` : ''}<b class="${dirClass(x.dir)}">${esc(x.change || '')}</b></span>`).join('')}</div><p class="mn-sub">${md(m.date)} 브리핑 · 직전 마감</p>`, '#/chart'));
  }
  rows.push(row('wallet', '내 계좌', f
    ? `<p>${pfx(f, 'total.usd', 'b')} · ${pfx(f, 'total.day', 'span')}</p>`
    : `<p class="muted">${unread ? '기기 기록을 읽지 못해서 지금은 보여 줄 수 없어요.' : '보유 종목을 넣으면 평가금액과 손익이 보여요.'}</p>`, '#/portfolio'));
  if (m.plan) {
    rows.push(row('bolt', '할 일', `<p class="lv-${esc(m.plan.level)}">${esc(m.plan.headline)}</p>${m.plan.warnings ? `<p class="mn-sub">경고 ${m.plan.warnings}개 · 홈에서 확인</p>` : ''}`, '#/home'));
  }
  if (m.cautions.length) {
    rows.push(row('alert', '조심', `<ul class="mn-list">${m.cautions.map((c) => `<li><a href="${esc(c.link)}">${esc(c.text)}${c.more ? ` 외 ${c.more}개` : ''}</a></li>`).join('')}</ul>`));
  }
  rows.push(row('calendar', m.stale ? `${md(m.date)} 이후 일정` : '다음 일정', m.events.length
    ? `<ul class="mn-list">${m.events.map((e) => `<li><span class="mn-time">${esc(e.date && e.date !== m.date ? `${md(e.date)} ` : '')}${esc(e.time)}</span>${esc(e.title)}${e.importance >= 3 ? ` <span class="imp">${IMPORTANCE[3]}</span>` : ''}</li>`).join('')}</ul>`
    : '<p class="muted">남은 일정이 없어요.</p>', `#/briefing/${m.date}`));
  rows.push(row('clock', '장', `<p>${market}</p>`));
  return `
    <div class="date-line">${icon('sun')}${esc(fmtDate(m.date, m.weekday))} 브리핑 기준 · 아침 요약</div>
    ${m.stale ? `<div class="stale-note">${icon('info')}<span>${md(m.date)} 브리핑이 가장 최근이에요.</span></div>` : ''}
    <section class="card morning" aria-label="아침 요약">${rows.join('')}</section>
    <p class="small muted mn-foot">브리핑과 내가 넣은 보유 종목으로 만든 요약이에요. 투자 조언이 아니에요.</p>
    <a class="more-link" href="#/home">홈으로${icon('chev-r')}</a>`;
}

// 홈 맨 위: 아침 요약으로 가는 줄
export function morningLink() {
  return `<a class="morning-link" href="#/morning">${icon('sun')}<span><b>아침 요약</b> 꼭 볼 것만 한 화면에</span>${icon('chev-r')}</a>`;
}
