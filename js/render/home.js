// 홈: 내 계좌 한 줄 + 오늘 브리핑 요약
import { esc, inline, fmtDate, icon } from '../format.js';
import { card, indicators, thermometerAndGate, action, schedule, scenarios, breadth } from './parts.js';

export const ACTION_META = {
  buy: { label: '분할 매수', icon: 'dip' },
  take_profit: { label: '익절 검토', icon: 'up' },
  alert: { label: 'VAL 이탈', icon: 'alert' },
  wait: { label: '대기', icon: 'clock' },
  hold: { label: '보유', icon: 'lock' },
};

export function renderAccountLine() {
  return `<a class="account-line" href="#/portfolio" aria-label="내 계좌 (설정 필요)">
    <span class="account-ic">${icon('wallet')}</span>
    <span class="account-text"><span class="account-label">내 계좌</span><span class="account-hint">매매 기록을 넣으면 수익률이 보여요</span></span>
    <span class="account-value">설정 필요</span>
    <span class="chev">${icon('chev-r')}</span>
  </a>`;
}

// 15초 요약: 체온계·게이트 + 한 줄 요약(길면 접어 둠)
function hero(d) {
  return `<section class="card hero sig-${d.thermometer.signal || 'none'}">
    <div class="hero-top">
      <span class="eyebrow">${icon('spark')}오늘의 한 줄</span>
      <span class="hero-date">${esc(fmtDate(d.date, d.weekday))}</span>
    </div>
    ${thermometerAndGate(d, { big: true })}
    <div class="clamp" data-clamp>
      <p class="summary">${inline(d.summary)}</p>
    </div>
    <button class="more-btn" type="button" data-expand aria-expanded="false"><span class="when-closed">더 보기</span><span class="when-open">접기</span>${icon('chev-d')}</button>
  </section>`;
}

function actionTiles(d) {
  const counts = {};
  for (const r of d.master_table.rows) counts[r.action_type] = (counts[r.action_type] || 0) + 1;
  const keys = ['buy', 'take_profit', 'alert', 'wait'].filter((k) => counts[k]);
  if (!keys.length) return '';
  return `<div class="stat-row">${keys.map((k) => `<a class="stat at-${k}" href="#/stocks?f=${k}">
      <span class="stat-ic">${icon(ACTION_META[k].icon)}</span>
      <b class="stat-num" data-count="${counts[k]}">${counts[k]}</b>
      <span class="stat-label">${ACTION_META[k].label}</span>
    </a>`).join('')}</div>`;
}

const md = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

// 홈: 브리핑 안에서 엇갈리는 곳이 있으면 한 줄
export function checksLine(checks, date) {
  const warn = checks.filter((c) => c.level === 'warn');
  if (!warn.length) return '';
  const tk = [...new Set(warn.map((c) => c.ticker).filter(Boolean))];
  return `<a class="checks-line" href="#/briefing/${esc(date)}?checks=1">${icon('alert')}<span>이 브리핑에 엇갈리거나 갱신 안 된 곳이 ${warn.length}개 있어요${tk.length ? ` (${esc(tk.slice(0, 4).join(', '))}${tk.length > 4 ? ' 등' : ''})` : ''}.</span>${icon('chev-r')}</a>`;
}

export function renderHome(d, { account = renderAccountLine(), extra = '', today = '', now = 0, weekly = '', checks = [], morning = '', night: nightReport = '', earnSoon = '' } = {}) {
  if (!d) {
    return `${account}${extra}${card('오늘의 브리핑', '<div class="empty">아직 브리핑이 없어요.</div>', { icon: 'briefing' })}`;
  }
  const keyInd = d.indicators.slice(0, 8);
  const b = d.flows && d.flows.breadth;
  // 오늘(한국 시각)보다 오래된 브리핑이면 '오늘 밤' 대신 그 날짜로 부르고, 지난 일정은 흐리게
  const stale = !!today && d.date < today;
  const night = stale ? `${md(d.date)}(${esc(d.weekday || '')}) 밤` : '오늘 밤';
  const staleNote = stale ? `<div class="stale-note">${icon('info')}<span>${md(d.date)} 브리핑이 가장 최근이에요.${weekly ? ` <a href="#/weekly/${esc(weekly)}">${md(weekly)} 주간 마감 보기</a>` : ''}</span></div>` : '';
  return `
    <div class="date-line">${icon('clock')}${esc(fmtDate(d.date, d.weekday))} 브리핑${d.regime.as_of ? ` · 장세 기준 ${esc(d.regime.as_of.slice(11))}` : ''}</div>
    ${staleNote}
    ${morning}
    ${account}
    ${earnSoon}
    ${nightReport}
    ${extra}
    ${hero(d)}
    ${checksLine(checks, d.date)}
    ${card('주요 지표', `${indicators(keyInd, { compact: true })}${b ? breadth(b) : ''}<a class="more-link" href="#/chart">실시간 시세는 차트 탭에서${icon('chev-r')}</a>`, { icon: 'pulse', sub: `브리핑 ${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8, 10))} · 직전 마감` })}
    ${card('체온계 · 위험 게이트', `${action(d.regime)}${actionTiles(d)}`, { icon: 'shield', sub: '오늘 할 행동' })}
    ${card(`${night} 일정`, schedule(d.schedule, { showDate: true, base: stale ? today : d.date, now }), { icon: 'calendar', sub: stale ? 'KST · 지난 일정' : 'KST' })}
    ${card(`${night} 시나리오`, scenarios(d.scenarios), { icon: 'branch' })}
    <a class="more-link" href="#/briefing/${esc(d.date)}">전체 브리핑 보기${icon('chev-r')}</a>`;
}
