// 미장 전 보고서(밤) 화면과 홈 카드
import { esc, inline, fmtNum, fmtDate, icon, stripEmoji } from '../format.js';
import { card, fold, list, blocks, indicators, closing } from './parts.js';
import { renderPager, jumpNav, valuationChip } from './briefing.js';
import { nameTag } from '../names.js';
import { signed } from '../night.js';
import { sessionLabel } from '../live/markets.js';

const dir = (v) => (typeof v === 'number' ? (v > 0 ? 'up' : v < 0 ? 'down' : '') : '');
const tick = (t) => `<a href="#/stock/${encodeURIComponent(t)}">${nameTag(t, {}, esc)}</a>`;
const VERDICT = [[/^✅/u, 'ok'], [/^❌/u, 'bad'], [/^⏳/u, 'wait'], [/^⚠/u, 'far']];
const verdict = (v) => (v ? `<span class="nv nv-${(VERDICT.find(([re]) => re.test(v)) || [0, 'wait'])[1]}">${inline(stripEmoji(v))}</span>` : '—');
const VALUE = [[/저평가/, 'under'], [/고평가/, 'over'], [/보류/, 'skip'], [/적정/, 'fair']];
const value = (v) => (v ? valuationChip(stripEmoji(v).replace(/^[▫️\s]+/u, '').replace(/\(.*\)$/, '').trim(), (VALUE.find(([re]) => re.test(v)) || [0, 'fair'])[1]) : '—');

function carriedNote(v) {
  return v.topCarried.length ? `<p class="small night-warn">${icon('info')}<span>${esc(v.topCarried.join(', '))} 값은 프리마켓 시세가 없어 직전 종가로 본 거예요. 개장 뒤 가격으로 다시 확인하세요.</span></p>` : '';
}

function topBox(v) {
  return `<div class="action-box">
    <span class="action-label">${icon('bolt')}1순위 행동${v.action.code ? ` <code class="action-code">${esc(v.action.code)}</code>` : ''}</span>
    <p class="action-main">${v.top ? inline(v.top) : '보고서에 1순위 행동이 없어요.'}</p>
    ${carriedNote(v)}
  </div>`;
}

function fixNote(v) {
  if (!v.off.length) return '';
  return `<div class="notice">${icon('info')}<div>보고서의 프리마켓 등락률이 ${v.oldBase ? '하루 더 전 종가와 비교돼 있어서' : '직전 종가와 맞지 않아서'} 앱이 ${esc(sessionLabel(v.session))} 종가로 다시 계산했어요. 본문의 급등·급락 같은 말도 그 값으로 쓴 글이니 조심해서 보세요.</div></div>`;
}

function premarketTable(v) {
  if (!v.premarket.rows.length) return '';
  const rows = v.premarket.rows.map((r) => `<tr><td>${tick(r.ticker)}</td><td class="r">${fmtNum(r.price)}</td>
    <td class="r ${dir(r.calc)}">${signed(r.calc)}</td><td class="r muted">${r.off ? `<s>${signed(r.change_pct)}</s>` : signed(r.change_pct)}</td></tr>`).join('');
  const unknown = v.premarket.rows.filter((r) => r.calc === null).map((r) => r.ticker);
  return `<div class="table-wrap"><table class="night-table"><thead><tr><th>종목</th><th class="r">프리마켓</th><th class="r">앱 계산</th><th class="r">보고서</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${unknown.length ? `<p class="small muted">${esc(unknown.join(', '))} 종가는 아침 브리핑 종목표에 없어서 다시 계산하지 못했어요. 보고서 값도 틀릴 수 있어요.</p>` : ''}`;
}

function levelTable(v) {
  const rows = v.levels.rows.map((r) => `<tr><td>${tick(r.ticker)}</td>
    <td class="r">${fmtNum(r.price)}${r.carried ? '<small class="carried">직전 종가</small>' : ''}</td>
    <td class="r ${dir(r.gap_pct)}">${typeof r.gap_pct === 'number' ? `${r.gap_pct > 0 ? '+' : r.gap_pct < 0 ? '−' : ''}${Math.abs(r.gap_pct).toFixed(1)}%` : '—'}</td>
    <td>${verdict(r.verdict)}</td><td class="r">${fmtNum(r.val)}</td><td class="r">${fmtNum(r.vah)}</td><td class="r">${fmtNum(r.stop)}</td><td class="r">${fmtNum(r.atr)}</td><td>${value(r.valuation)}</td></tr>`).join('');
  return `<div class="table-wrap"><table class="night-table"><thead><tr><th>종목</th><th class="r">프리마켓</th><th class="r">VAL 대비</th><th>판정</th><th class="r">VAL</th><th class="r">VAH</th><th class="r">손절선</th><th class="r">ATR14</th><th>밸류</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${v.levels.carried ? `<p class="small muted">"직전 종가"라고 적힌 ${v.levels.carried}종목은 프리마켓 시세가 없어 직전 종가가 그대로 들어간 줄이에요.</p>` : ''}
    <p class="small muted">판정은 아침 브리핑 종가 기준이라 VAL 대비와 조금 다를 수 있어요. 손절선은 VAL −3%예요.</p>`;
}

function ifThen(rows) {
  return `<ol class="scen">${rows.map((s, i) => `
    <li><span class="scen-no">${i + 1}</span><div class="scen-body">
      <div class="scen-if"><span class="tag tag-if">IF</span><div>${inline(s.if)}</div></div>
      <div class="scen-then"><span class="tag tag-then">THEN</span><div>${inline(s.then)}</div></div>
      ${s.basis ? `<div class="scen-more"><b>근거</b> ${inline(s.basis)}</div>` : ''}
      ${s.invalid && s.invalid !== '—' ? `<div class="scen-more"><b>무효</b> ${inline(s.invalid)}</div>` : ''}
    </div></li>`).join('')}</ol>`;
}

export function renderNight(v, idx, { hasDaily = false } = {}) {
  const pre = v.futures.length || v.premarket.rows.length;
  const nav = jumpNav([
    pre && ['pre', '프리마켓'], v.levels.rows.length && ['levels', '레벨 표'], v.strategy.rows.length && ['plan', 'If-Then'],
    v.scenarios.length && ['scen', '시나리오'], v.risks.length && ['risk', '무효·리스크'], v.schedule.length && ['schedule', '일정'],
    v.pullback.length && ['dip', '눌림'], v.korea.length && ['korea', '국장'], v.report.length && ['report', '리포트'],
  ]);
  return `${renderPager('night', idx.night || [], v.date)}
    ${nav}
    <section class="card hero night-hero">
      <div class="hero-top"><span class="eyebrow">${icon('moon')}미장 전 보고서</span><span class="hero-date">${esc(v.asOf.split('·')[0].trim())}</span></div>
      ${topBox(v)}
      ${v.action.text ? `<p class="summary">${inline(v.action.text)}</p>` : ''}
      ${list(v.action.notes)}
    </section>
    ${fixNote(v)}
    ${pre ? card('미장 프리마켓', `${v.futures.length ? indicators(v.futures) : ''}${premarketTable(v)}${list(v.premarket.notes)}`, { id: 'pre', icon: 'pulse', sub: v.hasBase ? `${sessionLabel(v.session)} 종가 대비` : '' }) : ''}
    ${v.levels.rows.length ? card('레벨 표', levelTable(v), { id: 'levels', icon: 'layers', sub: `${v.levels.rows.length}종목` }) : ''}
    ${v.strategy.rows.length ? card('오늘 밤 전략 (If-Then)', `${ifThen(v.strategy.rows)}${list(v.strategy.notes)}`, { id: 'plan', icon: 'branch' }) : ''}
    ${v.scenarios.length ? fold('시나리오', list(v.scenarios), { open: true, id: 'scen', icon: 'target' }) : ''}
    ${v.risks.length ? fold('무효화 · 리스크', list(v.risks), { open: true, id: 'risk', icon: 'shield' }) : ''}
    ${v.schedule.length ? fold('오늘 밤 일정', blocks(v.schedule), { id: 'schedule', icon: 'calendar' }) : ''}
    ${v.pullback.length ? fold('눌림 후보', blocks(v.pullback), { id: 'dip', icon: 'dip' }) : ''}
    ${v.korea.length ? fold('국장 마감', blocks(v.korea), { id: 'korea', icon: 'flag' }) : ''}
    ${v.report.length ? fold('데일리리포트 핵심', blocks(v.report), { id: 'report', icon: 'news' }) : ''}
    ${closing(v.closing)}
    ${hasDaily ? `<a class="more-link" href="#/briefing/${esc(v.date)}">${esc(fmtDate(v.date, v.weekday))} 아침 브리핑 보기${icon('chev-r')}</a>` : ''}`;
}

export function nightEmpty(idx) {
  return `${renderPager('night', (idx && idx.night) || [], '')}<section class="card"><div class="empty">${icon('moon')}<p>아직 올라온 미장 전 보고서가 없어요. 평일 밤 11시 10분쯤 나와요.</p></div></section>`;
}

// 홈 카드: 1순위 행동과 레벨 표에서 지지·이탈인 종목 수
export function nightCard(v, phase) {
  if (!v || !phase) return '';
  const vix = v.futures.find((x) => x.name === 'VIX');
  const nq = v.futures.find((x) => /나스닥/.test(x.name));
  const chip = (x, name) => (x ? `<span><small>${name}</small> <b class="${x.dir === 'flat' ? '' : x.dir}">${esc(x.change)}</b></span>` : '');
  return card(phase === 'over' ? '지난밤 미장 전 보고서' : '오늘 밤 미장 전 보고서', `${topBox(v)}
    ${nq || vix ? `<div class="mn-ind night-ind">${chip(nq, '나스닥선물')}${chip(vix, vix ? `VIX ${esc(vix.price)}` : '')}</div>` : ''}
    <a class="more-link" href="#/night/${esc(v.date)}">레벨 표와 If-Then 보기${icon('chev-r')}</a>`, { icon: 'moon', cls: 'night-card', sub: `${Number(v.date.slice(5, 7))}/${Number(v.date.slice(8, 10))} ${v.asOf.split(' ')[0]}` });
}
