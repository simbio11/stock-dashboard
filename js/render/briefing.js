// 브리핑 탭: 일간 전체 섹션 + 주간
import { esc, inline, fmtDate, icon, stripEmoji } from '../format.js';
import { nameTag } from '../names.js';
import { checksList } from './checks.js';
import { KINDS } from '../signals.js';
import {
  card, fold, list, para, table, blocks, indicators, thermometerAndGate, regimeItems, action,
  schedule, scenarios, points, news, pullback, closing, sourcesBlock, breadth,
} from './parts.js';

export function renderPager(kind, list, current) {
  const dates = list.map((e) => e.date);
  const i = dates.indexOf(current);
  const older = i >= 0 && i < dates.length - 1 ? dates[i + 1] : null;
  const newer = i > 0 ? dates[i - 1] : null;
  const entry = list[i];
  const link = (date, label, cls) => date
    ? `<a class="pg ${cls}" href="#/${kind}/${esc(date)}" aria-label="${label}">${icon(cls === 'prev' ? 'chev-l' : 'chev-r')}</a>`
    : `<span class="pg ${cls} off" aria-hidden="true">${icon(cls === 'prev' ? 'chev-l' : 'chev-r')}</span>`;
  const pos = i >= 0 ? `<span class="pager-pos">${list.length - i} / ${list.length}</span>` : '';
  return `<div class="pager">
    ${segNav(kind)}
    <div class="pager-row">
      ${link(older, '이전 날짜', 'prev')}
      <span class="pager-date"><b>${entry ? esc(fmtDate(entry.date, entry.weekday)) : esc(current)}</b>${pos}</span>
      ${link(newer, '다음 날짜', 'next')}
    </div>
  </div>`;
}

// 브리핑 탭 위 일간·밤·주간·채점 전환
const SEGS = [['briefing', '일간'], ['night', '밤'], ['weekly', '주간'], ['signals', '채점']];
export function segNav(kind) {
  const i = Math.max(0, SEGS.findIndex(([k]) => k === kind));
  return `<div class="seg seg4" role="tablist" data-active="${i}">
      <span class="seg-thumb" aria-hidden="true"></span>
      ${SEGS.map(([k, label], j) => `<a role="tab" class="${i === j ? 'on' : ''}" href="#/${k}">${label}</a>`).join('')}
    </div>`;
}

// 섹션 바로가기 띠 (해시 주소를 건드리지 않도록 버튼으로)
export function jumpNav(items) {
  return `<nav class="jump" aria-label="섹션 바로가기">${items.filter(Boolean).map(([id, label]) =>
    `<button type="button" data-jump="${esc(id)}">${esc(label)}</button>`).join('')}</nav>`;
}

function flowsBody(f) {
  if (!f) return '';
  return `${breadth(f.breadth)}${list(f.marketmap)}${list(f.market_lines)}
    ${f.options ? `<h3 class="sub-h">${esc(stripEmoji(f.options.title))}</h3>${table(f.options.table)}${list(f.options.notes)}` : ''}`;
}

function popularTable(p) {
  return `<div class="table-wrap"><table><thead><tr><th>#</th><th>종목</th><th class="r">현재가</th><th class="r">등락률</th><th class="r">거래대금</th></tr></thead><tbody>
    ${p.rows.map((r) => `<tr><td>${r.rank}</td><td>${nameTag(r.ticker, { [r.ticker]: r.name }, esc)}</td><td class="r">${esc(r.price)}</td><td class="r ${r.dir}">${esc(r.change)}</td><td class="r">${esc(r.turnover)}</td></tr>`).join('')}
  </tbody></table></div>${para(p.note, 'small muted')}`;
}

function betaTable(b) {
  return `${para(b.note, 'small muted')}<div class="table-wrap"><table><thead><tr><th>종목</th>${b.columns.map((c) => `<th class="r">${esc(c)}</th>`).join('')}</tr></thead><tbody>
    ${b.rows.map((r) => `<tr><td>${nameTag(r.ticker, {}, esc)}</td>${r.values.map((v) => `<td class="r ${/^[−-]/.test(v) ? 'down' : /^\+/.test(v) ? 'up' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>${list(b.notes)}`;
}

function themeRanking(d) {
  if (!d.theme_ranking || !d.theme_ranking.length) return '';
  const rows = d.theme_ranking.map((t) => `<tr><td>${t.pick === 'lead' ? `<span class="pick pick-lead">주도</span>` : t.pick === 'volatile' ? `<span class="pick pick-vol">변동</span>` : ''}${esc(t.name)}</td>
    <td class="r ${/^[−-]/.test(t.change) ? 'down' : 'up'}">${esc(t.change)}</td><td class="r">${t.lead_score ?? '—'}</td><td class="r">${t.volatile_score ?? '—'}</td><td class="r">${t.size}</td></tr>`).join('');
  return `<div class="table-wrap"><table><thead><tr><th>테마</th><th class="r">당일</th><th class="r">주도</th><th class="r">변동</th><th class="r">구성</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${d.theme_neglected ? `<p class="small">${inline(d.theme_neglected)}</p>` : ''}
    ${d.theme_promotion && d.theme_promotion.length ? `<h3 class="sub-h">승격 후보</h3>${list(d.theme_promotion)}` : ''}`;
}

function summaryCard(title, d) {
  return `<section class="card hero sig-${d.thermometer.signal || 'none'}">
    <div class="hero-top"><span class="eyebrow">${icon('spark')}${esc(title)}</span></div>
    ${thermometerAndGate(d, { big: true })}
    <p class="summary">${inline(d.summary)}</p>
  </section>`;
}

const ROUND = '①②③④⑤⑥⑦⑧⑨';

export function renderDaily(d, idx, { checks = [], openChecks = false } = {}) {
  const nav = jumpNav([
    checks.length && ['checks', '점검'], ['indicators', '지표'], ['regime', '체온계'], ['us-review', '미장 리뷰'], ['schedule', '일정'],
    ['scenarios', '시나리오'], ['stocks', '종목·테마'], d.flows && ['flows', '수급'], d.popular && ['popular', '인기'],
    ['news', '뉴스'], Array.isArray(d.signals) && d.signals.length && ['signals', '신호'], d.valuation && ['valuation', '밸류'], d.radar && ['radar', '고점·바닥'], ((d.signal_review && d.signal_review.length) || (d.signal_scores && d.signal_scores.length)) && ['review', '어제 채점'], d.beta && ['beta', '베타'], ['pullback', '눌림'], d.korea && d.korea.length && ['korea', '국장'],
    ['points', '투자 포인트'],
  ]);
  return `${renderPager('briefing', idx.daily, d.date)}
    ${nav}
    ${(idx.night || []).some((x) => x.date === d.date) ? `<a class="morning-link night-link" href="#/night/${esc(d.date)}">${icon('moon')}<span><b>미장 전 보고서</b> 이날 밤 1순위 행동과 레벨 표</span>${icon('chev-r')}</a>` : ''}
    ${summaryCard('오늘의 한 줄', d)}
    ${checks.length ? fold('브리핑 점검', `${checksList(checks)}<p class="small muted">같은 브리핑 안에서 표끼리 다르게 말하거나, 가격이 갱신 안 된 것 같은 곳이에요. 브리핑을 만드는 쪽에서 고칠 부분이고, 앱은 안전장치로 알려 줘요.</p>`, { id: 'checks', icon: 'alert', sub: `${checks.filter((c) => c.level === 'warn').length}곳 확인`, open: openChecks }) : ''}
    ${fold('시장 지표', `${indicators(d.indicators)}
      ${d.indicators_extra ? `<details class="sub"><summary>추가 지표 (선물·채권·크레딧·실물)${icon('chev-d')}</summary><p class="small">${inline(d.indicators_extra)}</p></details>` : ''}
      ${para(d.meta.data_notes, 'small muted')}
      ${d.meta.updated ? `<p class="small muted">다시 만든 판: ${esc(d.meta.updated)}</p>` : ''}`, { open: true, id: 'indicators', icon: 'pulse' })}
    ${fold('체온계 · 장세 온도계', `${thermometerAndGate(d)}<p class="small">${inline(d.thermometer.text)}</p>
      ${regimeItems(d.regime)}${action(d.regime)}`, { open: true, id: 'regime', icon: 'thermo' })}
    ${fold('미장 리뷰', d.us_review.map((s) => `<h3 class="sub-h">${s.no ? `<span class="sub-no">${ROUND[s.no - 1] || s.no}</span>` : ''}${esc(s.title)}</h3>${blocks(s.blocks)}`).join(''), { id: 'us-review', icon: 'globe' })}
    ${fold('오늘 밤 미장 일정', `${para(d.schedule.note, 'small muted')}${schedule(d.schedule, { showDate: true, base: d.date })}${list(d.schedule.notes)}`, { open: true, id: 'schedule', icon: 'calendar' })}
    ${fold('오늘 밤 시나리오', scenarios(d.scenarios), { open: true, id: 'scenarios', icon: 'branch' })}
    ${fold('관심 종목 & 테마', `<a class="btn" href="#/stocks">${icon('star')}종목 탭에서 카드로 보기${icon('chev-r')}</a>${para(d.master_table.note, 'small muted')}
      <h3 class="sub-h">테마 랭킹</h3>${themeRanking(d)}`, { id: 'stocks', icon: 'layers' })}
    ${d.flows ? fold(d.flows.title || '시장 수급', flowsBody(d.flows), { id: 'flows', icon: 'waves' }) : ''}
    ${d.popular ? fold('실시간 인기', popularTable(d.popular), { id: 'popular', icon: 'flame' }) : ''}
    ${fold('오늘의 시장 뉴스', news(d.news), { id: 'news', icon: 'news' })}
    ${Array.isArray(d.signals) && d.signals.length ? fold('오늘 신호', signalList(d), { id: 'signals', icon: 'bolt', sub: `${d.signals.length}개` }) : ''}
    ${d.valuation ? fold('밸류에이션', valuationTable(d.valuation), { id: 'valuation', icon: 'sort', sub: d.valuation.summary ? noEmoji(d.valuation.summary).replace(/\s*\(총.*$/, '') : '' }) : ''}
    ${d.radar ? fold('고점·바닥 레이더', radarBody(d.radar), { id: 'radar', icon: 'shield', sub: d.radar.overall || '' }) : ''}
    ${(d.signal_review && d.signal_review.length) || (d.signal_scores && d.signal_scores.length) ? fold('어제 신호 채점', `${scoreTable(d.signal_scores)}${list(d.signal_review || [])}<a class="more-link small-link" href="#/signals">앱의 신호 채점 보기${icon('chev-r')}</a>`, { id: 'review', icon: 'check' }) : ''}
    ${d.beta ? fold(d.beta.basis === 'QQQ' ? '베타 매트릭스(QQQ 기준)' : '매크로 민감도(Beta)', betaTable(d.beta), { id: 'beta', icon: 'target' }) : ''}
    ${fold('눌림 매수 후보', pullback(d.pullback_candidates), { id: 'pullback', icon: 'dip' })}
    ${d.korea && d.korea.length ? fold('국장 한 줄', list(d.korea), { id: 'korea', icon: 'flag' }) : ''}
    ${fold('오늘의 투자 포인트', points(d.points), { open: true, id: 'points', icon: 'bulb' })}
    ${closing(d.closing_line)}
    ${fold('출처 · 수집 상태', sourcesBlock(d.meta), { id: 'sources', icon: 'list' })}`;
}

export function renderWeekly(w, idx) {
  const r = w.regime;
  const hist = r.history && r.history.length ? `<h3 class="sub-h">장세 이력</h3><div class="table-wrap"><table><thead><tr><th>날짜</th><th class="r">점수</th><th class="r">200일선</th><th>장세</th><th class="r">HY OAS</th><th class="r">VIX</th><th class="r">SPY 고점대비</th><th class="r">QQQ</th></tr></thead><tbody>
    ${r.history.map((h) => `<tr><td>${esc(h.date.slice(5))}</td><td class="r">${esc(h.score)}</td><td class="r">${esc(h.ma200)}</td><td><i class="dot sig-${h.signal || 'none'}"></i></td><td class="r">${esc(h.hy_oas)}</td><td class="r">${esc(h.vix)}</td><td class="r">${esc(h.spy_from_high)}</td><td class="r">${esc(h.qqq)}</td></tr>`).join('')}
  </tbody></table></div>${para(r.history_note, 'small muted')}` : '';
  const tt = (x, ic) => (x ? fold(x.title, `${table(x.table)}${list(x.notes)}`, { icon: ic }) : '');
  return `${renderPager('weekly', idx.weekly, w.date)}
    ${summaryCard('이번 주 미장 한 줄', w)}
    ${fold('마감 지표', `${indicators(w.indicators)}${para(w.meta.data_notes, 'small muted')}`, { open: true, icon: 'pulse' })}
    ${fold('장세 온도계 주간 리뷰', `${thermometerAndGate(w)}<p class="small">${inline(w.thermometer.text)}</p>
      ${r.transition ? `<div class="notice">${icon('info')}<div>${inline(r.transition)}</div></div>` : ''}
      ${regimeItems(r)}${action(r)}${hist}${(r.commentary || []).map((c) => para(c)).join('')}`, { open: true, icon: 'thermo' })}
    ${w.friday_review ? fold(w.friday_review.title, list(w.friday_review.items), { icon: 'check' }) : ''}
    ${tt(w.weekly_snapshot, 'chart')}${tt(w.sectors, 'layers')}${tt(w.watchlist, 'star')}
    ${fold('다음 주 미장 일정', `${schedule(w.schedule, { showDate: true })}${para(w.schedule.note, 'small muted')}`, { open: true, icon: 'calendar' })}
    ${fold('다음 주 시나리오', scenarios(w.scenarios), { open: true, icon: 'branch' })}
    ${fold('눌림 매수 후보', pullback(w.pullback_candidates), { icon: 'dip' })}
    ${fold('주말에 읽을 뉴스', news(w.news), { icon: 'news' })}
    ${fold('다음 주 관점', points(w.outlook), { open: true, icon: 'bulb' })}
    ${closing(w.closing_line)}
    ${fold('출처', sourcesBlock(w.meta), { icon: 'list' })}`;
}

// 딥 밸류 후보는 배지가 이름을 말하니 규칙 글 앞머리는 뺀다
export function sigRule(x) {
  const r = x.rule || '';
  return x.deep_value ? r.replace(/^딥 밸류 후보\s*[—–-]\s*/, '') : r;
}

// 브리핑의 '어제 신호 채점' 표 (12/15부터)
const RESULT = { hit: ['맞음', 'res-hit'], miss: ['틀림', 'res-miss'] };
function scoreTable(rows) {
  if (!rows || !rows.length) return '';
  const hit = rows.filter((r) => r.result === 'hit').length;
  const miss = rows.filter((r) => r.result === 'miss').length;
  const n = (v) => (typeof v === 'number' ? v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—');
  const body = rows.map((r) => {
    const ch = typeof r.change_pct === 'number' ? `${r.change_pct > 0 ? '+' : ''}${r.change_pct.toFixed(2)}%` : '—';
    const cls = typeof r.change_pct === 'number' ? (r.change_pct > 0 ? 'up' : r.change_pct < 0 ? 'down' : 'flat') : '';
    const [label, rc] = RESULT[r.result] || ['—', 'muted'];
    return `<tr><td>${nameTag(r.ticker, {}, esc)}</td><td>${esc(SIGNAL_LABEL[r.kind] || r.kind || '')}</td><td class="r">${n(r.price)} → ${n(r.close)}</td><td class="r ${cls}">${ch}</td><td class="${rc}">${label}</td></tr>`;
  }).join('');
  return `<p class="small">맞음 <b>${hit}</b> · 틀림 <b>${miss}</b> · 아직 ${rows.length - hit - miss} <span class="muted">(${esc(rows[0].date || '')} 신호)</span></p>
    <div class="table-wrap"><table class="score-table"><thead><tr><th>종목</th><th>종류</th><th class="r">기준가 → 종가</th><th class="r">등락</th><th>결과</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

// 브리핑이 기계가 읽게 낸 신호(signals[]) 목록
const SIGNAL_LABEL = { gate: '시장 게이트', buy: KINDS.buy.name, take_profit: KINDS.take_profit.name, alert: KINDS.alert.name, gate_go: KINDS.gate_go.name, gate_red: KINDS.gate_red.name };
function signalList(d) {
  const rows = d.signals.map((x) => {
    const who = x.ticker === 'MARKET' ? '<b>시장 전체</b>' : `<a href="#/stock/${esc(x.ticker)}">${nameTag(x.ticker, {}, esc)}</a>`;
    const rule = sigRule(x);
    return `<li class="sig-row sig-${esc(x.kind)}${x.deep_value ? ' sig-deep' : ''}"><span class="sig-kind">${esc(x.deep_value ? '딥 밸류 후보' : SIGNAL_LABEL[x.kind] || x.kind)}</span> ${who}${rule ? ` <span class="muted">${esc(rule)}</span>` : ''}</li>`;
  }).join('');
  return `<ul class="sig-list">${rows}</ul>${d.signals_note ? `<p class="small muted">${esc(d.signals_note)}</p>` : ''}<a class="more-link small-link" href="#/signals">앱의 신호 채점 보기${icon('chev-r')}</a>`;
}

// 밸류에이션(기업 조사) 표. 판정은 점수 순위 상·하위 1/3이라 절대 기준이 아니다.
const noEmoji = (t) => String(t || '').replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{25A0}-\u{25FF}\u{FE0F}]/gu, '').replace(/\s{2,}/g, ' ').trim();
export const VALUATION_META = { under: '저평가', fair: '적정', over: '고평가', skip: '보류' };
export function valuationChip(label, type) {
  if (!label) return '';
  return `<span class="val-chip val-${esc(type || 'fair')}">${esc(label)}</span>`;
}
const n1 = (v, suf = '') => (typeof v === 'number' ? `${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}${suf}` : '—');
function valuationTable(v) {
  const rows = v.rows.map((r) => `<tr>
    <td><a href="#/stock/${esc(r.ticker)}">${esc(r.ticker)}</a></td>
    <td class="r">${n1(r.per)}</td><td class="r">${n1(r.peg)}</td>
    <td class="r">${typeof r.upside_pct === 'number' ? `${r.upside_pct > 0 ? '+' : ''}${r.upside_pct}%` : '—'}</td>
    <td class="r">${typeof r.roe_pct === 'number' ? `${r.roe_pct}%` : '—'}</td>
    <td>${valuationChip(r.verdict, r.verdict_type)}</td></tr>`).join('');
  return `<div class="table-wrap"><table class="val-table"><thead><tr><th>종목</th><th class="r">PER</th><th class="r">PEG</th><th class="r">목표가 여력</th><th class="r">ROE</th><th>판정</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${v.summary ? `<p class="small">${esc(noEmoji(v.summary))}</p>` : ''}
    <p class="small muted">판정은 이 목록 안의 점수 순위(상위·하위 1/3)예요. 애널리스트 목표가는 낙관적으로 나오는 편이에요.${v.as_of ? ` · ${esc(v.as_of)} KST` : ''}</p>`;
}
const RADAR_LABEL = { top: '고점 경계', bottom: '바닥 신호', neutral: '중립' };
function radarBody(r) {
  const rows = r.axes.map((a) => `<li class="radar-row radar-${esc(a.verdict_type || 'neutral')}">
    <div class="radar-head"><b>${esc(a.axis)}</b><span class="radar-v">${esc(a.verdict || RADAR_LABEL[a.verdict_type] || '')}</span></div>
    <p class="small muted">${esc(a.value || '')}${a.reason && a.reason !== '규칙 미충족' ? ` · ${esc(a.reason)}` : ''}</p></li>`).join('');
  return `${r.overall ? `<div class="notice">${icon('info')}<div><b>종합 ${esc(r.overall)}</b>${r.overall_note ? ` · ${esc(r.overall_note)}` : ''}</div></div>` : ''}
    <ul class="radar-list">${rows}</ul>
    ${r.as_of ? `<p class="small muted">${esc(r.as_of)} KST 기준</p>` : ''}`;
}
