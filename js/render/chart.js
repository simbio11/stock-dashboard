// 차트 탭: 지수·선물·환율·비트코인·내 종목 실시간 타일 + 종목/지수별 차트 화면
import { esc, icon } from '../format.js';
import { card } from './parts.js';
import { MARKETS, CRYPTO, marketOf, briefIndicator, tvEmbedUrl, tvOverviewUrl, tvQuoteUrl, usClock } from '../live/markets.js';
import { quoteTile, statusRow, fmtQuote, chgText, srcBadge } from './live-parts.js';
import { nameOf, namesFrom } from '../names.js';
import { usd, usdSigned, pct, dirOf } from '../portfolio.js';

const href = (sym) => `#/chart/${encodeURIComponent(sym)}`;

function keyNotice(status, settings) {
  const notes = [];
  if (!settings.finnhubKey) notes.push('내 종목 가격을 실시간으로 보려면 설정에 Finnhub 무료 API 키를 넣어 주세요. 지금은 브리핑에 실린 가격이에요.');
  else if (status.finnhub === 'badkey') notes.push('Finnhub API 키가 맞지 않아요. 설정에서 키를 다시 확인해 주세요. 지금은 브리핑에 실린 가격이에요.');
  if (!notes.length) return '';
  return `<a class="notice notice-link" href="#/settings">${icon('info')}<span>${notes.map(esc).join('<br>')}</span><span class="chev">${icon('chev-r')}</span></a>`;
}

// 미국 장이 열렸는지 한 줄. 장 밖 체결은 안 들어올 수 있어서, 가격이 어느 때 것인지는 종목마다 붙는 표시가 말한다.
function marketLine(now) {
  const c = usClock(now);
  const open = `${c.early ? `오늘은 ${c.early}.` : `${c.until}까지예요.`} 종목 가격이 체결될 때마다 바뀌어요.`;
  const next = c.next ? `다음 정규장은 ${c.next}${c.early ? `에 열려서 ${c.early}.` : '이에요.'}` : '';
  const note = c.state === 'closed' ? '' : `${c.state === 'pre' ? '' : ` 지금 거래는 ${c.until}까지예요.`} 무료 시세에는 정규장 밖 체결이 없을 수 있어요. 가격이 언제 것인지는 종목마다 적혀 있어요.`;
  return `<p class="mkt-line mkt-${c.state}"><i></i><b>${c.text}</b><span>${c.state === 'open' ? open : `${next}${note}`}</span></p>`;
}

// 중계 서버가 없을 때: TradingView 위젯이 지수·환율·원자재를 실제 값과 하루 차트로 보여 준다
function tvOverviewCard(theme) {
  return card('시장 지표', `<div class="tv-overview"><iframe title="시장 지표 차트" src="${esc(tvOverviewUrl({ theme }))}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>
    <p class="small muted">TradingView가 보여 주는 실제 시세예요. 항목마다 실시간이거나 조금 늦을 수 있고, 위젯 안의 등락 색은 TradingView 기준(오름 초록)이에요.</p>`, { icon: 'chart', sub: 'TradingView' });
}

export function chartSymbols({ holdings = [], favs = [] } = {}) {
  return [...new Set([...holdings.map((h) => h.ticker), ...favs])];
}

export function renderChartList(d, { quotes = {}, status = {}, settings = {}, holdings = [], favs = [], theme = 'light', now = Date.now() } = {}) {
  const names = namesFrom(d);
  const relay = Boolean(settings.relayUrl);
  const tile = (m) => quoteTile(m.sym, m.name, quotes[m.sym], { href: href(m.sym), fallback: quotes[m.sym] ? null : briefIndicator(d, m) });
  const groupIcon = (g) => (g.group === '한국' ? 'globe' : g.group.startsWith('선물') ? 'pulse' : g.group.startsWith('금리') ? 'waves' : 'chart');
  // 중계 서버가 있으면 기존 타일, 없으면 위젯 + 위젯에 없는 지표(코스피·코스닥·미 10년물)만 브리핑 값으로
  const markets = relay
    ? MARKETS.map((g) => card(g.group, `<div class="qt-grid">${g.items.map(tile).join('')}</div>`, { icon: groupIcon(g) })).join('')
    : `${tvOverviewCard(theme)}${card('한국 지수 · 미 10년물', `<div class="qt-grid">${MARKETS.flatMap((g) => g.items).filter((m) => !m.tv).map(tile).join('')}</div>
      <p class="small muted">${icon('info')}이 지표들은 무료 위젯에 없어서 아침 브리핑 값이에요. 실시간(코스피·코스닥은 20분 지연)으로 보려면 중계 서버가 필요해요.</p>`, { icon: 'globe' })}`;
  const crypto = card('비트코인', `<div class="qt-grid">${CRYPTO.map(tile).join('')}</div>`, { icon: 'bolt', sub: 'Coinbase' });
  const mine = chartSymbols({ holdings, favs });
  const stocks = mine.length
    ? card('내 종목 · 관심 종목', `<div class="qt-grid">${mine.map((t) => quoteTile(t, nameOf(t, names), quotes[t], { href: href(t), sub: esc(t) })).join('')}</div>`, { icon: 'star', sub: 'Finnhub' })
    : card('내 종목 · 관심 종목', `<div class="empty">${icon('star')}<p>포트폴리오에 종목을 넣거나 종목 탭에서 별을 누르면 여기에 실시간으로 떠요.</p></div>`, { icon: 'star' });
  return `
    <h1 class="sec-title">${icon('chart')}실시간 시세</h1>
    ${marketLine(now)}
    ${keyNotice(status, settings)}
    ${stocks}
    ${markets}
    ${crypto}
    ${card('연결 상태', statusRow(status), { icon: 'pulse' })}`;
}

function chartCard(sym, name, m, theme) {
  return `<section class="card tv-card">
      <h2 class="card-title"><span class="title-ic">${icon('chart')}</span><span class="title-text">차트</span><small>TradingView · 5분봉</small></h2>
      <div class="tv-wrap"><iframe title="${esc(name)} 차트" src="${esc(tvEmbedUrl(sym, { theme }))}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>
      <p class="small muted">${m && m.tvNote ? `${esc(m.tvNote)} ` : ''}TradingView 무료 차트예요. 위쪽 단추로 일봉·주봉으로 바꿀 수 있고, 종목에 따라 몇 분 늦을 수 있어요.</p>
    </section>`;
}

function detailWithWidget(sym, m, theme) {
  return `
    <a class="back-link" href="#/chart">${icon('back')}차트</a>
    <section class="card quote-hero">
      <div class="qh-top"><div><h1 class="qh-name">${esc(m.name)}</h1><span class="qh-sym">${esc(sym)}</span></div><span class="src src-close">TradingView</span></div>
      <div class="tv-quote"><iframe title="${esc(m.name)} 현재가" src="${esc(tvQuoteUrl(sym, { theme }))}" loading="lazy" scrolling="no"></iframe></div>
    </section>
    ${chartCard(sym, m.name, m, theme)}`;
}

export function renderChartDetail(d, sym, { quotes = {}, holdings = [], theme = 'light', stop = null } = {}) {
  const m = marketOf(sym);
  const tv = !m || m.tv; // 미국 종목은 늘 있음
  const names = namesFrom(d);
  const name = m ? m.name : nameOf(sym, names);
  const q = quotes[sym] || null;
  const fb = !q || q.source === 'briefing' ? (m ? briefIndicator(d, m) : null) : null;
  // 시장 지표인데 들어온 시세가 없으면 브리핑 숫자 대신 TradingView 현재가 위젯을 보여 준다
  if (m && m.tv && (!q || q.source === 'briefing')) return detailWithWidget(sym, m, theme);
  const c = chgText(q);
  const price = fb ? esc(fb.price) : q ? fmtQuote(sym, q.price) : '—';
  const chg = fb ? { text: esc(fb.change), dir: fb.dir } : c;
  const mine = holdings.filter((h) => h.ticker === sym);
  const qty = mine.reduce((a, h) => a + h.qty, 0);
  const cost = mine.reduce((a, h) => a + h.qty * h.avg, 0);
  const p = q ? q.price : 0;
  const pos = qty && p ? `<div class="kv-grid">
      <div><span>보유</span><b>${qty.toLocaleString('en-US')}주</b></div>
      <div><span>평단</span><b>${usd(cost / qty)}</b></div>
      <div><span>평가</span><b>${usd(qty * p)}</b></div>
      <div><span>손익</span><b class="${dirOf(qty * p - cost)}">${usdSigned(qty * p - cost)} (${pct(((qty * p - cost) / cost) * 100)})</b></div>
    </div>` : '';
  return `
    <a class="back-link" href="#/chart">${icon('back')}차트</a>
    <section class="card quote-hero ${chg.dir}" data-q="${esc(sym)}">
      <div class="qh-top"><div><h1 class="qh-name">${esc(name)}</h1><span class="qh-sym">${esc(sym)}</span></div>${q && !fb ? srcBadge(q, m) : `<span class="src src-off">${fb && fb.date ? `브리핑 ${Number(fb.date.slice(5, 7))}/${Number(fb.date.slice(8, 10))}` : '브리핑 기준'}</span>`}</div>
      <div class="qh-price q-price">${price}</div>
      <div class="qh-chg q-chg">${chg.dir === 'flat' ? '' : icon(chg.dir === 'up' ? 'up' : 'down')}<span>${chg.text}</span></div>
      <svg class="live-spark empty" viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true"><path data-spark="${esc(sym)}" d=""/></svg>
      <p class="small muted spark-note${stop ? ' has-stop' : ''}"><span class="sn-flow">앱을 연 뒤 들어온 가격 흐름${stop ? ' · ' : ''}</span>${stop ? `손절가 ${usd(stop)}` : ''}</p>
      ${pos}
    </section>
    ${tv ? chartCard(sym, name, m, theme) : `<section class="card tv-card"><div class="empty">${icon('info')}<p>이 지표는 TradingView 무료 차트에서 볼 수 없어요. 위의 값만 보여줘요.</p></div></section>`}`;
}
