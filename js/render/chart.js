// 차트 탭: 지수·선물·환율·비트코인·내 종목 실시간 타일 + 종목/지수별 차트 화면
import { esc, icon } from '../format.js';
import { card } from './parts.js';
import { MARKETS, CRYPTO, marketOf, briefIndicator, tvEmbedUrl } from '../live/markets.js';
import { quoteTile, statusRow, fmtQuote, chgText, srcBadge } from './live-parts.js';
import { nameOf, namesFrom } from '../names.js';
import { usd, usdSigned, pct, dirOf } from '../portfolio.js';

const href = (sym) => `#/chart/${encodeURIComponent(sym)}`;

function keyNotice(status, settings) {
  const notes = [];
  if (!settings.finnhubKey) notes.push('미국 종목을 실시간으로 보려면 설정에 Finnhub 무료 API 키를 넣어 주세요. 지금은 브리핑 기준 가격이에요.');
  if (!settings.relayUrl) notes.push('지수·선물·환율은 중계 서버 주소를 넣으면 1분마다 바뀌어요. 지금은 브리핑 기준 값이에요.');
  if (!notes.length) return '';
  return `<a class="notice notice-link" href="#/settings">${icon('info')}<span>${notes.map(esc).join('<br>')}</span><span class="chev">${icon('chev-r')}</span></a>`;
}

export function chartSymbols({ holdings = [], favs = [] } = {}) {
  return [...new Set([...holdings.map((h) => h.ticker), ...favs])];
}

export function renderChartList(d, { quotes = {}, status = {}, settings = {}, holdings = [], favs = [] } = {}) {
  const names = namesFrom(d);
  const groups = MARKETS.map((g) => card(g.group, `<div class="qt-grid">${g.items.map((m) => quoteTile(m.sym, m.name, quotes[m.sym], { href: href(m.sym), fallback: quotes[m.sym] ? null : briefIndicator(d, m) })).join('')}</div>`, { icon: g.group === '한국' ? 'globe' : g.group.startsWith('선물') ? 'pulse' : g.group.startsWith('금리') ? 'waves' : 'chart' })).join('');
  const crypto = card('비트코인', `<div class="qt-grid">${CRYPTO.map((m) => quoteTile(m.sym, m.name, quotes[m.sym], { href: href(m.sym), fallback: quotes[m.sym] ? null : briefIndicator(d, m) })).join('')}</div>`, { icon: 'bolt', sub: 'Coinbase' });
  const mine = chartSymbols({ holdings, favs });
  const stocks = mine.length
    ? card('내 종목 · 관심 종목', `<div class="qt-grid">${mine.map((t) => quoteTile(t, nameOf(t, names), quotes[t], { href: href(t), sub: esc(t) })).join('')}</div>`, { icon: 'star' })
    : card('내 종목 · 관심 종목', `<div class="empty">${icon('star')}<p>포트폴리오에 종목을 넣거나 종목 탭에서 별을 누르면 여기에 실시간으로 떠요.</p></div>`, { icon: 'star' });
  return `
    <h1 class="sec-title">${icon('chart')}실시간 시세</h1>
    ${keyNotice(status, settings)}
    ${stocks}
    ${crypto}
    ${groups}
    ${card('연결 상태', statusRow(status), { icon: 'pulse' })}`;
}

export function renderChartDetail(d, sym, { quotes = {}, holdings = [], theme = 'light', stop = null } = {}) {
  const m = marketOf(sym);
  const tv = !m || m.tv; // 미국 종목은 늘 있음
  const names = namesFrom(d);
  const name = m ? m.name : nameOf(sym, names);
  const q = quotes[sym] || null;
  const fb = !q || q.source === 'briefing' ? (m ? briefIndicator(d, m) : null) : null;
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
      <div class="qh-top"><div><h1 class="qh-name">${esc(name)}</h1><span class="qh-sym">${esc(sym)}</span></div>${q && q.source !== 'briefing' ? srcBadge(q, m) : '<span class="src src-off">브리핑 기준</span>'}</div>
      <div class="qh-price q-price">${price}</div>
      <div class="qh-chg q-chg">${chg.dir === 'flat' ? '' : icon(chg.dir === 'up' ? 'up' : 'down')}<span>${chg.text}</span></div>
      <svg class="live-spark empty" viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true"><path data-spark="${esc(sym)}" d=""/></svg>
      <p class="small muted spark-note${stop ? ' has-stop' : ''}"><span class="sn-flow">앱을 연 뒤 들어온 가격 흐름${stop ? ' · ' : ''}</span>${stop ? `손절가 ${usd(stop)}` : ''}</p>
      ${pos}
    </section>
    <section class="card tv-card">
      <h2 class="card-title"><span class="title-ic">${icon('chart')}</span><span class="title-text">차트</span><small>TradingView</small></h2>
      ${tv ? `<div class="tv-wrap"><iframe title="${esc(name)} 차트" src="${esc(tvEmbedUrl(sym, { theme }))}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>
      <p class="small muted">${m && m.tvNote ? `${esc(m.tvNote)} ` : ''}TradingView 무료 차트라 지연될 수 있어요.</p>`
    : `<div class="empty">${icon('info')}<p>이 지표는 TradingView 무료 차트에서 볼 수 없어요. 위의 실시간 값과 흐름만 보여줘요.</p></div>`}
    </section>`;
}
