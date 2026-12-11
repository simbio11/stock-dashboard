// 브리핑 탭: 일간 전체 섹션 + 주간
import { esc, inline, fmtDate } from '../format.js';
import {
  card, fold, list, para, table, blocks, indicators, thermometerAndGate, regimeItems, action,
  schedule, scenarios, points, news, pullback, closing, sourcesBlock,
} from './parts.js';

export function renderPager(kind, list, current) {
  const dates = list.map((e) => e.date);
  const i = dates.indexOf(current);
  const older = i >= 0 && i < dates.length - 1 ? dates[i + 1] : null;
  const newer = i > 0 ? dates[i - 1] : null;
  const entry = list[i];
  const link = (date, label, cls) => date
    ? `<a class="pg ${cls}" href="#/${kind}/${esc(date)}" aria-label="${label}">${cls === 'prev' ? '‹' : '›'}</a>`
    : `<span class="pg ${cls} off" aria-hidden="true">${cls === 'prev' ? '‹' : '›'}</span>`;
  return `<div class="pager">
    <div class="seg" role="tablist">
      <a role="tab" class="${kind === 'briefing' ? 'on' : ''}" href="#/briefing">일간</a>
      <a role="tab" class="${kind === 'weekly' ? 'on' : ''}" href="#/weekly">주간</a>
    </div>
    <div class="pager-row">
      ${link(older, '이전 날짜', 'prev')}
      <span class="pager-date">${entry ? esc(fmtDate(entry.date, entry.weekday)) : esc(current)}</span>
      ${link(newer, '다음 날짜', 'next')}
    </div>
  </div>`;
}

function flowsBody(f) {
  if (!f) return '';
  const b = f.breadth;
  const bar = b ? `<div class="breadth" aria-label="상승 ${b.up} 하락 ${b.down}">
      <div class="breadth-bar"><span class="up-bg" style="width:${(b.up / b.total * 100).toFixed(1)}%"></span><span class="down-bg" style="width:${(b.down / b.total * 100).toFixed(1)}%"></span></div>
      <div class="breadth-num"><span class="up">상승 ${b.up.toLocaleString()}</span><span>상승비율 <b>${b.up_ratio}%</b></span><span class="down">하락 ${b.down.toLocaleString()}</span></div>
    </div>` : '';
  return `${bar}${list(f.marketmap)}${list(f.market_lines)}
    ${f.options ? `<h3>${esc(f.options.title)}</h3>${table(f.options.table)}${list(f.options.notes)}` : ''}`;
}

function popularTable(p) {
  return `<div class="table-wrap"><table><thead><tr><th>#</th><th>종목</th><th class="r">현재가</th><th class="r">등락률</th><th class="r">거래대금</th></tr></thead><tbody>
    ${p.rows.map((r) => `<tr><td>${r.rank}</td><td><b>${esc(r.ticker)}</b> <small class="muted">${esc(r.name)}</small></td><td class="r">${esc(r.price)}</td><td class="r ${r.dir}">${esc(r.change)}</td><td class="r">${esc(r.turnover)}</td></tr>`).join('')}
  </tbody></table></div>${para(p.note, 'small muted')}`;
}

function betaTable(b) {
  return `${para(b.note, 'small muted')}<div class="table-wrap"><table><thead><tr><th>종목</th>${b.columns.map((c) => `<th class="r">${esc(c)}</th>`).join('')}</tr></thead><tbody>
    ${b.rows.map((r) => `<tr><td><b>${esc(r.ticker)}</b></td>${r.values.map((v) => `<td class="r ${/^[−-]/.test(v) ? 'down' : /^\+/.test(v) ? 'up' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>${list(b.notes)}`;
}

function themeRanking(d) {
  if (!d.theme_ranking || !d.theme_ranking.length) return '';
  const rows = d.theme_ranking.map((t) => `<tr><td>${t.pick === 'lead' ? '🎯 ' : t.pick === 'volatile' ? '⚡ ' : ''}${esc(t.name)}</td>
    <td class="r ${/^[−-]/.test(t.change) ? 'down' : 'up'}">${esc(t.change)}</td><td class="r">${t.lead_score ?? '—'}</td><td class="r">${t.volatile_score ?? '—'}</td><td class="r">${t.size}</td></tr>`).join('');
  return `<div class="table-wrap"><table><thead><tr><th>테마</th><th class="r">당일</th><th class="r">주도</th><th class="r">변동</th><th class="r">구성</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${d.theme_neglected ? `<p class="small">${inline(d.theme_neglected)}</p>` : ''}
    ${d.theme_promotion && d.theme_promotion.length ? `<h3>승격 후보</h3>${list(d.theme_promotion)}` : ''}`;
}

export function renderDaily(d, idx) {
  return `${renderPager('briefing', idx.daily, d.date)}
    ${card('☀️ 오늘의 한 줄', `<p class="summary">${inline(d.summary)}</p>`, { cls: 'hero' })}
    ${fold('📊 시장 지표', `${indicators(d.indicators)}
      ${d.indicators_extra ? `<details class="sub"><summary>추가 지표 (선물·채권·크레딧·실물)</summary><p class="small">${inline(d.indicators_extra)}</p></details>` : ''}
      ${para(d.meta.data_notes, 'small muted')}`, { open: true, id: 'indicators' })}
    ${fold('🌡️ 체온계 · 장세 온도계', `${thermometerAndGate(d)}<p class="small">${inline(d.thermometer.text)}</p>
      ${regimeItems(d.regime)}${action(d.regime)}`, { open: true, id: 'regime' })}
    ${fold('🇺🇸 미장 리뷰', d.us_review.map((s) => `<h3>${s.no ? `${'①②③④⑤⑥⑦'[s.no - 1]} ` : ''}${esc(s.title)}</h3>${blocks(s.blocks)}`).join(''), { id: 'us-review' })}
    ${fold('📅 오늘 밤 미장 일정', `${para(d.schedule.note, 'small muted')}${schedule(d.schedule, { showDate: true })}${list(d.schedule.notes)}`, { open: true, id: 'schedule' })}
    ${fold('🔫 오늘 밤 시나리오', scenarios(d.scenarios), { open: true, id: 'scenarios' })}
    ${fold('⭐ 관심 종목 & 테마', `<p><a class="btn" href="#/stocks">종목 탭에서 카드로 보기 ›</a></p>${para(d.master_table.note, 'small muted')}
      <h3>테마 랭킹</h3>${themeRanking(d)}`, { id: 'stocks' })}
    ${d.flows ? fold(`🌊 ${d.flows.title || '시장 수급'}`.replace('🌊 🌊', '🌊'), flowsBody(d.flows), { id: 'flows' }) : ''}
    ${d.popular ? fold('🔥 실시간 인기', popularTable(d.popular), { id: 'popular' }) : ''}
    ${fold('📰 오늘의 시장 뉴스', news(d.news), { id: 'news' })}
    ${d.beta ? fold('🎯 매크로 민감도(Beta)', betaTable(d.beta), { id: 'beta' }) : ''}
    ${fold('🎯 눌림 매수 후보', pullback(d.pullback_candidates), { id: 'pullback' })}
    ${d.korea && d.korea.length ? fold('🇰🇷 국장 한 줄', list(d.korea), { id: 'korea' }) : ''}
    ${fold('💡 오늘의 투자 포인트', points(d.points), { open: true, id: 'points' })}
    ${closing(d.closing_line)}
    ${fold('출처 · 수집 상태', sourcesBlock(d.meta), { id: 'sources' })}`;
}

export function renderWeekly(w, idx) {
  const r = w.regime;
  const hist = r.history && r.history.length ? `<h3>📋 장세 이력</h3><div class="table-wrap"><table><thead><tr><th>날짜</th><th class="r">점수</th><th class="r">200일선</th><th>장세</th><th class="r">HY OAS</th><th class="r">VIX</th><th class="r">SPY 고점대비</th><th class="r">QQQ</th></tr></thead><tbody>
    ${r.history.map((h) => `<tr><td>${esc(h.date.slice(5))}</td><td class="r">${esc(h.score)}</td><td class="r">${esc(h.ma200)}</td><td><i class="dot sig-${h.signal || 'none'}"></i></td><td class="r">${esc(h.hy_oas)}</td><td class="r">${esc(h.vix)}</td><td class="r">${esc(h.spy_from_high)}</td><td class="r">${esc(h.qqq)}</td></tr>`).join('')}
  </tbody></table></div>${para(r.history_note, 'small muted')}` : '';
  const tt = (x) => (x ? fold(x.title, `${table(x.table)}${list(x.notes)}`) : '');
  return `${renderPager('weekly', idx.weekly, w.date)}
    ${card('🌙 이번 주 미장 한 줄', `<p class="summary">${inline(w.summary)}</p>`, { cls: 'hero' })}
    ${fold('📊 마감 지표', `${indicators(w.indicators)}${para(w.meta.data_notes, 'small muted')}`, { open: true })}
    ${fold('🌡️ 장세 온도계 주간 리뷰', `${thermometerAndGate(w)}<p class="small">${inline(w.thermometer.text)}</p>
      ${r.transition ? `<div class="notice">${inline(r.transition)}</div>` : ''}
      ${regimeItems(r)}${action(r)}${hist}${(r.commentary || []).map((c) => para(c)).join('')}`, { open: true })}
    ${w.friday_review ? fold(w.friday_review.title, list(w.friday_review.items)) : ''}
    ${tt(w.weekly_snapshot)}${tt(w.sectors)}${tt(w.watchlist)}
    ${fold('📅 다음 주 미장 일정', `${schedule(w.schedule, { showDate: true })}${para(w.schedule.note, 'small muted')}`, { open: true })}
    ${fold('🔫 다음 주 시나리오', scenarios(w.scenarios), { open: true })}
    ${fold('🎯 눌림 매수 후보', pullback(w.pullback_candidates))}
    ${fold('📰 주말에 읽을 뉴스', news(w.news))}
    ${fold('💡 다음 주 관점', points(w.outlook), { open: true })}
    ${closing(w.closing_line)}
    ${fold('출처', sourcesBlock(w.meta))}`;
}
