// 종목 상세: 카드를 누르면 열리는 한 종목 화면
// 오늘 판정·지지/저항·손절 + 애널 목표·실적 + 테마 + 눌림·베타·인기 + 날짜별 판정 흐름
import { valuationChip } from './briefing.js';
import { esc, inline, fmtNum, fmtDate, icon, stripEmoji } from '../format.js';
import { card } from './parts.js';
import { ACTION_META } from './home.js';
import { nameOf, namesFrom } from '../names.js';
import { avatar, favButton, levelBar, stopOf, distances, hasLevels, valLine, stopIsVal, VAL_STOP_PCT, prevCloseOf, priceDateText } from './stocks.js';
import { usd, usdSigned, pct, dirOf, stopWhose } from '../portfolio.js';
import { accountName } from '../store.js';
import { tickerScoreLines } from './signals.js';

const SIG_NAME = { buy: '매수 구간', take_profit: '익절 검토', alert: '이탈 경보', gate: '시장 게이트' };
import { checksList } from './checks.js';
import { sigRule } from './briefing.js';
import { fundCard } from '../fundamentals.js';
import { fmtQuote, chgText } from './live-parts.js';
import { earnDetail } from './earnings.js';

// 내 보유: 수량·평단·손익과 내 기준 손절가. 브리핑 손절가와 따로 보여 준다.
export function mineCard(rows = []) {
  if (!rows.length) return '';
  const body = rows.map((m) => {
    const dist = m.stop && m.price ? ((m.price - m.stop) / m.price) * 100 : null;
    const stopLine = m.stop
      ? `<div class="kv-grid">
          <div><span>${esc(stopWhose(m))}</span><b>${usd(m.stop)}</b></div>
          <div><span>지금 가격에서</span><b class="${dist !== null && dist < 0 ? 'down' : ''}">${dist === null ? '—' : dist < 0 ? `이미 ${Math.abs(dist).toFixed(1)}% 아래` : `${dist.toFixed(1)}% 남음`}</b></div>
          <div><span>그 값에 팔면</span><b class="${dirOf(m.atStop)}">${Number.isFinite(m.atStop) ? usdSigned(m.atStop) : '—'}</b></div>
          ${m.briefStop && m.stopFrom !== 'briefing' ? `<div><span>브리핑 손절가</span><b>${usd(m.briefStop)}</b></div>` : ''}
        </div>`
      : `<p class="small muted">손절가가 없어요.</p>`;
    return `<div class="mine-row">
      <div class="mine-top"><b>${esc(accountName(m.account))} · ${m.qty.toLocaleString('en-US')}주 · 평단 ${usd(m.avg)}</b><a class="mini-btn" href="#/portfolio/edit/${esc(m.id)}">손절가 정하기</a></div>
      <p class="small">${m.noPrice ? '<span class="muted">현재가를 몰라 손익을 계산하지 못했어요.</span>' : `현재 ${usd(m.price)} · 손익 <b class="${dirOf(m.pl)}">${usdSigned(m.pl)} (${pct(m.plPct)})</b>`}</p>
      ${stopLine}
      ${m.stopFrom === 'briefing' ? '<p class="small muted">지금은 브리핑 손절가로 보고 있어요. 시장 거래량 기준이라 내 평단과 상관없어요. 설정 &gt; 손절 기준에서 평단 기준을 켜거나 이 종목만 정할 수 있어요.</p>' : ''}
    </div>`;
  }).join('');
  return card('내 보유', body, { icon: 'wallet', sub: '이 기기에만 저장' });
}

// master_table.extra 의 "`MSFT` 목표 636.55 (+44.1%) · 실적 01/26–02/01 D-46 · `AAPL` …" 에서 한 종목 몫만
export function analystFor(extra, ticker) {
  const re = /`([A-Z][A-Z0-9.\-]*)`\s*([^`]*)/g;
  let m;
  while ((m = re.exec(String(extra || '')))) {
    if (m[1] === ticker) return m[2].replace(/[\s·]+$/, '').trim();
  }
  return '';
}
// "카드 밖 종목 애널·실적" 줄은 12/11까지 종목표 아래에, 12/14부터 테마 랭킹 아래에 있다
export const analystText = (d) => [d.master_table.extra, ...(d.theme_promotion || [])].filter((x) => /카드 밖 종목 애널/.test(x || '')).join('\n');

// 지난 브리핑들에서 이 종목의 기록 (최신 먼저)
export function historyOf(briefings, ticker) {
  return briefings
    .filter(Boolean)
    .map((b) => ({ b, r: b.master_table.rows.find((x) => x.ticker === ticker) }))
    .filter((x) => x.r)
    .sort((a, b) => (a.b.date < b.b.date ? 1 : -1))
    .map(({ b, r }) => ({ date: b.date, weekday: b.weekday, price: r.price, type: r.action_type, action: r.action, stop: stopOf(r) }));
}

// 가격 꺾은선 (오래된 → 최신)
export function sparkline(points) {
  const pts = points.filter((p) => typeof p.price === 'number').slice().reverse();
  if (pts.length < 2) return '';
  const w = 300; const h = 64; const pad = 6;
  const ys = pts.map((p) => p.price);
  const lo = Math.min(...ys); const hi = Math.max(...ys);
  const span = hi - lo || 1;
  const xy = pts.map((p, i) => [pad + (i * (w - pad * 2)) / (pts.length - 1), h - pad - ((p.price - lo) / span) * (h - pad * 2)]);
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const dir = ys[ys.length - 1] >= ys[0] ? 'up' : 'down';
  const [lx, ly] = xy[xy.length - 1];
  return `<figure class="spark ${dir}">
    <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="브리핑 날짜별 가격 흐름">
      <polyline class="spark-area" points="${pad},${h} ${line} ${w - pad},${h}"/>
      <polyline class="spark-line" points="${line}"/>
      <circle class="spark-dot" cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="3.5"/>
    </svg>
    <figcaption><span>${esc(pts[0].date.slice(5).replace('-', '/'))} ${fmtNum(pts[0].price)}</span><span>${esc(pts[pts.length - 1].date.slice(5).replace('-', '/'))} ${fmtNum(pts[pts.length - 1].price)}</span></figcaption>
  </figure>`;
}

function badge(type) {
  const meta = ACTION_META[type] || { label: '기타', icon: 'info' };
  return `<span class="badge at-${type}">${icon(meta.icon)}${esc(meta.label)}</span>`;
}

function historyList(hist) {
  if (!hist.length) return '';
  return `<ol class="hist">${hist.map((h, i) => {
    const prev = hist[i + 1];
    const changed = prev && prev.type !== h.type;
    const chg = prev && typeof prev.price === 'number' && typeof h.price === 'number' && prev.price
      ? ((h.price - prev.price) / prev.price) * 100 : null;
    return `<li class="${changed ? 'changed' : ''}">
      <div class="hist-head"><span class="hist-date">${esc(fmtDate(h.date, h.weekday))}</span>${badge(h.type)}${changed ? '<small class="hist-new">판정 바뀜</small>' : ''}
        <span class="hist-px">${fmtNum(h.price)}${chg === null ? '' : ` <small class="${chg >= 0 ? 'up' : 'down'}">${chg >= 0 ? '+' : '−'}${Math.abs(chg).toFixed(1)}%</small>`}</span></div>
      <p class="hist-act">${inline(stripEmoji(h.action))}</p>
    </li>`;
  }).join('')}</ol>`;
}

const field = (label, v) => (v ? `<div class="kv"><span>${label}</span><div>${inline(v)}</div></div>` : '');

export function renderStockDetail(d, ticker, { history = [], fav = false, date = '', mine = [], scores = [], checks = [], fund = null, quote = null, earn = null, hasKey = false } = {}) {
  const back = `<a class="back-link" href="${date ? `#/stocks/${date}` : '#/stocks'}">${icon('back')}종목 목록</a>`;
  const r = d && d.master_table.rows.find((x) => x.ticker === ticker);
  if (!r) return outsideDetail(d, ticker, { back, fav, mine, quote, fund, history, scores, earn, hasKey });
  const names = namesFrom(d);
  const name = nameOf(ticker, names);
  const stop = stopOf(r);
  const dist = distances(r);
  const levels = hasLevels(r);
  const prev = prevCloseOf(r);
  const analyst = analystFor(analystText(d), ticker);
  const themes = (d.themes || []).flatMap((t) => t.stocks.filter((s) => s.ticker === ticker).map((s) => ({ t, s })));
  const pb = d.pullback_candidates && d.pullback_candidates.rows.find((x) => x.ticker === ticker);
  const beta = d.beta && d.beta.rows.find((x) => x.ticker === ticker);
  const pop = d.popular && d.popular.rows.find((x) => x.ticker === ticker);
  const stat = (label, value, cls = '') => `<div class="dstat ${cls}"><span>${label}</span><b>${value}</b></div>`;

  const head = `<section class="card detail-head at-${r.action_type}">
    <div class="detail-top">${avatar(ticker)}<span class="nm-wrap"><b class="nm big">${esc(name)}</b>${name === ticker ? '' : `<small class="tk">${esc(ticker)}</small>`}</span>${favButton(ticker, fav)}</div>
    <div class="detail-px"><b${typeof r.price === 'number' ? ` data-count="${r.price}"` : ''}>${fmtNum(r.price)}</b>${badge(r.action_type)}</div>
    <p class="act">${inline(stripEmoji(r.action))}</p>
    ${levels ? `${levelBar(r)}
    <div class="lv-row"><span class="down">지지 ${r.support.map(fmtNum).join(' · ') || '—'}</span><span class="up">저항 ${r.resistance.map(fmtNum).join(' · ') || '—'}</span></div>` : valLine(r)}
    ${r.sector ? `<p class="sector small muted">${esc(r.sector)}</p>` : ''}
    <div class="dstats">
      ${stat(stopIsVal(r) ? `손절가(VAL−${VAL_STOP_PCT}%)` : '손절가', stop === null ? '—' : fmtNum(stop), stop === null ? '' : 'stop')}
      ${levels ? stat('지지선까지', dist.support === null ? '—' : `${dist.support.toFixed(1)}%`) : stat('VAL', fmtNum(r.val))}
      ${levels ? stat('저항선까지', dist.resist === null ? '—' : `${dist.resist.toFixed(1)}%`) : stat('전일 종가', prev === null ? '—' : fmtNum(prev))}
    </div>
    ${!levels && typeof r.atr14 === 'number' && typeof r.price === 'number' ? `<p class="small muted">하루 평균 변동폭(ATR14)이 ${fmtNum(r.atr14)}달러, 가격의 ${(r.atr14 / r.price * 100).toFixed(1)}%예요.</p>` : ''}
    ${r.flow ? `<p class="flow">${icon('waves')}<span>${inline(r.flow)}</span></p>` : ''}
    ${earnDetail(ticker, earn, { hasKey })}
    <div class="date-line inset">${icon('clock')}${esc(fmtDate(d.date, d.weekday))} 브리핑 기준${priceDateText(d)}</div>
  </section>`;

  const vr = d.valuation && d.valuation.rows.find((x) => x.ticker === ticker);
  const sigs = (d.signals || []).filter((x) => x.ticker === ticker);
  const pctTxt = (v) => (typeof v === 'number' ? `${v > 0 ? '+' : ''}${v}%` : '—');
  const valCard = vr ? card('브리핑 밸류에이션', `<p>${valuationChip(vr.verdict, vr.verdict_type)}</p>
    <div class="dstats four">${stat('PER', typeof vr.per === 'number' ? fmtNum(vr.per) : '—')}${stat('PEG', typeof vr.peg === 'number' ? fmtNum(vr.peg) : '—')}${stat('목표가 여력', pctTxt(vr.upside_pct))}${stat('ROE', typeof vr.roe_pct === 'number' ? `${vr.roe_pct}%` : '—')}</div>
    ${vr.analyst ? `<p class="small">애널리스트 ${esc(vr.analyst)}${vr.analyst_count ? ` (${vr.analyst_count}명)` : ''}</p>` : ''}
    <p class="small muted">판정은 브리핑 관심 종목 안의 점수 순위(상·하위 1/3)예요. 목표가는 낙관적으로 나오는 편이에요.</p>`, { icon: 'sort', sub: d.valuation.as_of ? `${d.valuation.as_of.slice(5)} 조사` : '' }) : '';
  const sigCard = sigs.length ? card('오늘 신호', `<ul class="sig-list">${sigs.map((x) => `<li class="sig-row sig-${esc(x.kind)}${x.deep_value ? ' sig-deep' : ''}"><span class="sig-kind">${esc(x.deep_value ? '딥 밸류 후보' : SIG_NAME[x.kind] || x.kind)}</span> <span class="muted">${esc(sigRule(x))}</span></li>`).join('')}</ul>`, { icon: 'bolt' }) : '';
  const analystCard = analyst ? card('애널 목표 · 실적', `<p class="small">${inline(analyst)}</p>`, { icon: 'target' }) : '';
  const themeCards = themes.map(({ t, s }) => card(`${t.name}`, `
    ${field('순위', `${t.kind === 'lead' ? '주도' : '변동'} 테마 ${t.rank}위 안 ${s.rank}번`)}
    ${field('왜', s.why)}${field('수치', s.stats)}${field('수급', s.flow)}${field('애널', s.analyst)}
    ${field('실적', s.earnings)}${field('코스트', s.cost)}${field('판정', s.verdict)}${field('뉴스', s.news)}`, { icon: 'layers', sub: '테마 덱' })).join('');
  // 같은 브리핑 안에서 종목표(신규 보류)와 눌림 표(매수 가능)가 엇갈리면 알린다
  const pbBuy = pb && /매수\s*가능|분할매수\s*가능/.test(String(pb.verdict || ''));
  const mtHold = r.action_type === 'alert' || /보류|금지|손절/.test(String(r.action || ''));
  const mtValM = String(r.action || '').match(/VAL\s*([\d,]+(?:\.\d+)?)/);
  const mtVal = mtValM ? Number(mtValM[1].replace(/,/g, '')) : null;
  const valGap = pb && typeof pb.val === 'number' && mtVal && Math.abs(pb.val - mtVal) / mtVal > 0.02;
  const pbConflict = pbBuy && mtHold
    ? `<p class="plan-warn conflict-note">${icon('alert')}<span>같은 브리핑의 종목표는 ${esc(stripEmoji(r.action || '').split('—')[0].trim() || '신규 보류')}로 보는데, 눌림 표는 매수 가능이라고 해요.${valGap ? ` 두 표의 VAL도 달라요(종목표 ${fmtNum(mtVal)} · 눌림 표 ${fmtNum(pb.val)}).` : ''} 브리핑을 만드는 쪽에서 고쳐야 할 부분이라, 지금은 더 조심스러운 쪽을 기준으로 보세요.</span></p>` : '';
  const pbCard = pb ? card('눌림 매수 판정', `${pbConflict}
    <div class="dstats">${stat('평균 코스트', fmtNum(pb.avg_cost))}${stat('괴리', esc(pb.gap), /^[−-]/.test(pb.gap) ? 'down' : 'up')}${stat('VAL', fmtNum(pb.val))}</div>
    ${field('이익권', pb.profit_zone)}${field('1개월', pb.m1)}${field('변동성', pb.volatility)}${field('판정', pb.verdict)}`, { icon: 'dip' }) : '';
  const betaCard = beta ? card('시장 민감도', `<div class="dstats four">${d.beta.columns.map((c, i) => stat(esc(c), esc(beta.values[i]), /^[−-]/.test(beta.values[i]) ? 'down' : /^\+/.test(beta.values[i]) ? 'up' : '')).join('')}</div>
    <p class="small muted">${d.beta.basis === 'QQQ' ? 'β는 나스닥100(QQQ)이 1% 움직일 때 이 종목이 평균적으로 움직인 정도예요. 상관이 낮으면 β가 잘 맞지 않아요.' : '시장 지표가 위 숫자만큼 움직일 때 이 종목이 평균적으로 움직인 정도예요.'}</p>`, { icon: 'pulse', sub: '베타' }) : '';
  const popCard = pop ? card('실시간 인기', `<div class="dstats">${stat('순위', `${pop.rank}위`)}${stat('등락률', esc(pop.change), pop.dir === 'up' ? 'up' : pop.dir === 'down' ? 'down' : '')}${stat('거래대금', esc(pop.turnover))}</div>`, { icon: 'flame' }) : '';
  const histCard = history.length ? card('날짜별 판정 흐름', `${sparkline(history)}${historyList(history)}${tickerScoreLines(scores)}`, { icon: 'history', sub: `브리핑 ${history.length}회` }) : '';

  // 판정 엇갈림 말고 이 종목의 다른 점검(VAL·가격 차이, 갱신 안 된 가격)은 위쪽 카드로
  const other = checks.filter((c) => !(pbConflict && (c.kind === 'verdict' || c.kind === 'val')));
  const checkCard = other.length ? card('브리핑 점검', `${checksList(other)}<p class="small muted">브리핑을 만드는 쪽에서 고쳐야 할 부분이에요. 그 전까지는 더 조심스러운 쪽을 기준으로 보세요.</p>`, { icon: 'alert', sub: '이 종목' }) : '';
  const fundBlock = fundCard(ticker, fund || { status: 'loading' }, typeof r.price === 'number' ? r.price : null);
  return `${back}${head}${checkCard}${sigCard}${mineCard(mine)}${valCard}${fundBlock}${analystCard}${themeCards}${pbCard}${betaCard}${popCard}${histCard}`;
}

// 브리핑 종목표에 없는 종목: 실시간 시세·기업 지표·차트만 (판정·VAL·신호는 브리핑 종목에만)
function outsideDetail(d, ticker, { back, fav, mine, quote, fund, history, scores, earn, hasKey }) {
  const name = nameOf(ticker, d ? namesFrom(d) : {});
  const live = quote && quote.source !== 'briefing' && quote.source !== 'demo' && typeof quote.price === 'number';
  const ch = live ? chgText(quote) : { text: '실시간 시세를 기다리는 중이에요', dir: 'flat' };
  const head = `<section class="card detail-head xfav-head">
    <div class="detail-top">${avatar(ticker)}<span class="nm-wrap"><b class="nm big">${esc(name)}</b>${name === ticker ? '' : `<small class="tk">${esc(ticker)}</small>`}</span>${favButton(ticker, fav)}</div>
    <div class="detail-px ${ch.dir}" data-q="${esc(ticker)}"><b class="q-price">${live ? fmtQuote(ticker, quote.price) : '—'}</b><span class="q-chg small"><span>${esc(ch.text)}</span></span></div>
    <p class="small muted">${fav ? '검색해서 넣은 관심 종목이에요.' : '별을 누르면 관심 종목에 넣어 종목 탭과 차트 탭에서 실시간으로 볼 수 있어요.'} 이 날 브리핑 종목표에는 없어서 판정·VAL·손절선·신호는 없어요.</p>
    ${earnDetail(ticker, earn, { hasKey })}
    <a class="more-link small-link" href="#/chart/${encodeURIComponent(ticker)}">${icon('chart')}실시간 차트 보기${icon('chev-r')}</a>
  </section>`;
  const histCard = history.length ? card('지난 브리핑 판정', `${sparkline(history)}${historyList(history)}${tickerScoreLines(scores)}`, { icon: 'history', sub: `브리핑 ${history.length}회` }) : '';
  return `${back}${head}${mineCard(mine)}${fundCard(ticker, fund || { status: 'loading' }, live ? quote.price : null)}${histCard}`;
}
