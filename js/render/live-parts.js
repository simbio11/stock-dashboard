// 실시간 숫자 칸들. data-q="기호"가 붙은 칸은 시세가 바뀔 때 js/live/paint.js가 숫자만 고쳐 쓴다.
import { esc, icon } from '../format.js';
import { changeOf, SOURCE_LABEL } from '../live/hub.js';
import { marketOf, tradeSession, usSession, sessionLabel } from '../live/markets.js';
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

// 날짜·시각 글자 (뉴욕 장 기준 날짜는 뉴욕 시각, 브리핑은 서울 시각)
const md = (ts, tz) => new Intl.DateTimeFormat('ko-KR', { timeZone: tz, month: 'numeric', day: 'numeric' }).format(new Date(ts)).replace(/\.\s?/g, '/').replace(/\/$/, '');
const hm = (ts) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts));
const FRESH_MS = 15 * 60 * 1000;

const OFF_NAME = { pre: '프리마켓', post: '애프터마켓', night: '낮 거래' };
const shortDay = (date) => sessionLabel(date).replace(/\(.\)$/, '');

// 이 값이 지금 값인지: kind = live(실시간) | close(정규장 종가) | off(정규장 밖 체결) | late(지연·잠깐 끊김) | brief(브리핑) | none
// 미국 종목은 체결 시각으로 정한다. 시각이 말해 주지 않는 것은 종가라고 적지 않는다.
export function freshness(q, m = null, now = Date.now()) {
  if (!q) return { kind: 'none', text: '시세 없음' };
  if (q.source === 'coinbase') return { kind: 'live', text: '실시간' };
  if (q.source === 'finnhub') {
    const ts = q.ts || q.at || now;
    const t = tradeSession(ts);
    if (t.close) return { kind: 'close', text: `종가 ${shortDay(t.date)}` };
    const same = t.date && t.date === usSession(now).date; // 지금과 같은 거래일
    if (t.regular && now < t.end) return now - ts < FRESH_MS ? { kind: 'live', text: '실시간' } : { kind: 'late', text: `${hm(ts)} 체결` };
    const day = same ? '' : `${shortDay(t.date)} `;
    if (OFF_NAME[t.state] && !t.regular) return { kind: 'off', text: `${OFF_NAME[t.state]} ${day || hm(ts)}`.trim() };
    // 마감 직전 체결은 종가와 거의 같다. 그보다 이른 것은 몇 시 체결인지 적는다
    if (t.regular && t.end - ts < 5 * 60000) return { kind: 'close', text: `종가 ${shortDay(t.date)}` };
    return { kind: 'late', text: `${day}${hm(ts)} 체결` };
  }
  if (q.source === 'relay') {
    const d = q.delay || (m && m.delay) || 0;
    return { kind: 'late', text: d ? `${d}분 지연` : '1분마다' };
  }
  if (q.source === 'briefing') return { kind: 'brief', text: q.ts ? `브리핑 ${md(q.ts, 'Asia/Seoul')}` : '브리핑 기준' };
  return { kind: 'brief', text: SOURCE_LABEL[q.source] || q.source };
}

// 출처 표시: 실시간이면 깜빡이는 점, 장 마감이면 종가 날짜, 정규장 밖 체결이면 그 이름, 지연이면 몇 분 지연
export function srcBadge(q, m, now = Date.now()) {
  const f = freshness(q, m, now);
  const cls = { live: 'src-live', close: 'src-close', late: 'src-relay', off: 'src-relay' }[f.kind] || 'src-off';
  return `<span class="src ${cls}">${f.kind === 'live' ? '<i></i>' : ''}${esc(f.text)}</span>`;
}

const briefLabel = (date) => (date ? `브리핑 ${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}` : '브리핑 기준');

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
    <span class="qt-top"><span class="qt-name">${esc(name)}</span>${live || (q && !fallback) ? srcBadge(q, m) : `<span class="src src-off">${fallback ? esc(briefLabel(fallback.date)) : '시세 없음'}</span>`}</span>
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
