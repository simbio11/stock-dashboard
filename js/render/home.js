// 홈: 내 계좌 한 줄 + 오늘 브리핑 요약
import { esc, inline, fmtDate } from '../format.js';
import { card, indicators, thermometerAndGate, action, schedule, scenarios } from './parts.js';

const ACTION_LABEL = { take_profit: '🔥 익절 검토', alert: '🚨 VAL 이탈', wait: '⏳ 대기' };

export function renderAccountLine() {
  return `<a class="account-line" href="#/portfolio" aria-label="내 계좌 (설정 필요)">
    <span class="account-label">내 계좌</span>
    <span class="account-value muted">설정 필요</span>
    <span class="chev" aria-hidden="true">›</span>
  </a>`;
}

export function renderHome(d) {
  if (!d) {
    return `${renderAccountLine()}${card('오늘의 브리핑', '<p class="muted">아직 브리핑이 없어요.</p>')}`;
  }
  const counts = {};
  for (const r of d.master_table.rows) counts[r.action_type] = (counts[r.action_type] || 0) + 1;
  const countChips = Object.keys(ACTION_LABEL)
    .filter((k) => counts[k])
    .map((k) => `<a class="count-chip at-${k}" href="#/stocks?f=${k}">${ACTION_LABEL[k]} <b>${counts[k]}</b></a>`)
    .join('');
  const keyInd = d.indicators.slice(0, 6);
  return `
    ${renderAccountLine()}
    <div class="date-line">${esc(fmtDate(d.date, d.weekday))} 브리핑${d.regime.as_of ? ` · 장세 기준 ${esc(d.regime.as_of.slice(11))}` : ''}</div>
    ${card('☀️ 오늘의 한 줄', `<p class="summary">${inline(d.summary)}</p>`, { cls: 'hero' })}
    ${card('🧭 체온계 · 위험 게이트', `${thermometerAndGate(d)}${action(d.regime)}
      ${countChips ? `<div class="count-row">${countChips}</div>` : ''}`)}
    ${card('📊 주요 지표', indicators(keyInd, { compact: true }), { sub: '직전 마감 기준' })}
    ${card('📅 오늘 밤 일정', schedule(d.schedule, { showDate: true }), { sub: 'KST' })}
    ${card('🔫 오늘 밤 시나리오', scenarios(d.scenarios))}
    <a class="more-link" href="#/briefing/${esc(d.date)}">전체 브리핑 보기 ›</a>`;
}
