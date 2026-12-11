// 실시간 숫자 칸들. data-q="기호"가 붙은 칸은 시세가 바뀔 때 js/live/paint.js가 숫자만 고쳐 쓴다.
import { esc, icon } from '../format.js';
import { changeOf, SOURCE_LABEL } from '../live/hub.js';
import { marketOf } from '../live/markets.js';
import { signed } from '../portfolio.js';

export const STATUS_TEXT = {
  finnhub: { live: '실시간 연결됨', connecting: '연결 중', retry: '다시 연결 중', nokey: 'API 키 없음', badkey: 'API 키가 맞지 않아요', error: '오류' },
  coinbase: { live: '실시간 연결됨', connecting: '연결 중', retry: '다시 연결 중' },
  relay: { live: '연결됨 (1분마다)', nourl: '서버 주소 없음', error: '받아오지 못함' },
};
export const statusText = (src, s) => (STATUS_TEXT[src] && STATUS_TEXT[src][s]) || (s ? s : '꺼짐');
export const statusTone = (s) => (s === 'live' ? 'ok' : s === 'connecting' || s === 'retry' ? 'wait' : 'off');

export function fmtQuote(sym, price) {
  if (!Number.isFinite(price)) return '—';
  const m = marketOf(sym);
  const digits = sym === '^TNX' ? 3 : price >= 1000 ? 2 : price < 1 ? 4 : 2;
  const s = price.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  if (m && m.unit === '%') return `${s}%`;
  if (m || sym.endsWith('-USD')) return s;
  return `$${s}`;
}

export function chgText(q) {
  const c = changeOf(q);
  if (!c) return { text: '—', dir: 'flat' };
  return { text: `${signed(c.pct)}%`, dir: c.dir };
}

// 출처 표시: 실시간이면 깜빡이는 점, 지연이면 "10분 지연"
export function srcBadge(q, m) {
  if (!q) return '<span class="src src-off">시세 없음</span>';
  if (q.source === 'finnhub' || q.source === 'coinbase') return '<span class="src src-live"><i></i>실시간</span>';
  if (q.source === 'relay') {
    const d = q.delay || (m && m.delay) || 0;
    return `<span class="src src-relay">${d ? `${d}분 지연` : '1분마다'}</span>`;
  }
  return `<span class="src src-off">${esc(SOURCE_LABEL[q.source] || q.source)}</span>`;
}

// 시세 타일 하나. fallback = 브리핑 지표 표 값(글자)
export function quoteTile(sym, name, q, { href = '', fallback = null, sub = '' } = {}) {
  const m = marketOf(sym);
  const live = q && q.source !== 'briefing';
  let price;
  let chg;
  if (live || (q && !fallback)) { price = fmtQuote(sym, q.price); chg = chgText(q); } else if (fallback) {
    price = esc(fallback.price);
    chg = { text: esc(fallback.change), dir: fallback.dir || 'flat' };
  } else { price = '—'; chg = { text: '—', dir: 'flat' }; }
  const tag = href ? 'a' : 'div';
  return `<${tag} class="qt ${chg.dir}"${href ? ` href="${esc(href)}"` : ''} data-q="${esc(sym)}">
    <span class="qt-top"><span class="qt-name">${esc(name)}</span>${live ? srcBadge(q, m) : `<span class="src src-off">${fallback ? '브리핑 기준' : q ? '브리핑 기준' : '시세 없음'}</span>`}</span>
    <span class="qt-price q-price">${price}</span>
    <span class="qt-chg q-chg">${chg.dir === 'flat' ? '' : icon(chg.dir === 'up' ? 'up' : 'down')}<span>${chg.text}</span></span>
    ${sub ? `<span class="qt-sub">${sub}</span>` : ''}
  </${tag}>`;
}

// 들어온 가격 흐름을 작은 선으로 (시세가 들어올 때마다 다시 그림)
export function sparkPath(ticks, w = 300, h = 80) {
  if (!ticks || ticks.length < 2) return '';
  const xs = ticks.map((t) => t[0]);
  const ys = ticks.map((t) => t[1]);
  const x0 = Math.min(...xs); const x1 = Math.max(...xs);
  const y0 = Math.min(...ys); const y1 = Math.max(...ys);
  const sx = (x) => (x1 === x0 ? w : ((x - x0) / (x1 - x0)) * w);
  const sy = (y) => (y1 === y0 ? h / 2 : h - 4 - ((y - y0) / (y1 - y0)) * (h - 8));
  return ticks.map((t, i) => `${i ? 'L' : 'M'}${sx(t[0]).toFixed(1)} ${sy(t[1]).toFixed(1)}`).join(' ');
}

export function statusRow(status) {
  const items = [['finnhub', '미국 종목 (Finnhub)'], ['coinbase', '비트코인 (Coinbase)'], ['relay', '지수·선물 (중계 서버)']];
  return `<ul class="conn">${items.map(([k, label]) => `<li class="tone-${statusTone(status[k])}" data-status="${k}"><i></i><span>${label}</span><b>${esc(statusText(k, status[k]))}</b></li>`).join('')}</ul>`;
}
