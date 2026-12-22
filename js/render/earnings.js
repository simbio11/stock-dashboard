// 실적 발표일 표시: 종목 카드의 작은 칩, 종목 상세 줄, 포트폴리오의 일정 카드, 홈의 임박 알림 줄.
// Finnhub 값이 뒤늦게 들어오면 paintEarnings 가 data-earn* 자리만 다시 채운다.
import { esc, icon } from '../format.js';
import { card } from './parts.js';
import { nameOf } from '../names.js';
import { nextEarnings, earningsList, isFund } from '../earnings.js';

export const SOON_DAYS = 7;
const WD = '일월화수목금토';
const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const mdw = (d) => `${md(d)}(${WD[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;
const dLabel = (e) => (e.days === 0 ? (e.kind === 'day' ? '오늘' : '이 기간 중') : `D-${e.days}`);
const when = (e) => (e.kind === 'day' ? mdw(e.date) : `${md(e.date)}~${md(e.to)}쯤`);
const HOUR = { bmo: '개장 전', amc: '장 마감 뒤', dmh: '장중' };
const KST = { bmo: '한국 시각으로 그날 밤 개장 전', amc: '한국 시각으로 다음 날 새벽', dmh: '한국 시각으로 그날 밤' };

export function earnChip(ticker, book) {
  if (!book || isFund(ticker)) return '';
  const e = nextEarnings(ticker, book);
  if (!e) return `<span class="earn-chip" data-earn="${esc(ticker)}" hidden></span>`;
  return `<span class="earn-chip${e.days <= SOON_DAYS ? ' soon' : ''}" data-earn="${esc(ticker)}">${icon('calendar')}실적 ${esc(when(e))} <b>${dLabel(e)}</b></span>`;
}

export function earnDetail(ticker, book, { hasKey = false } = {}) {
  if (!book || isFund(ticker)) return '';
  const e = nextEarnings(ticker, book);
  const attrs = `class="earn-line" data-earn-detail="${esc(ticker)}"${hasKey ? ' data-key="1"' : ''}`;
  if (!e) {
    return `<div ${attrs}>${icon('calendar')}<div><b>다음 실적 발표일을 아직 몰라요</b><small>${hasKey ? '브리핑과 Finnhub에 날짜가 없어요.' : '설정에 Finnhub 키를 넣으면 날짜를 찾아봐요.'}</small></div></div>`;
  }
  const sub = [
    e.hour ? `${HOUR[e.hour]} · ${KST[e.hour]}` : '',
    e.eps !== null ? `예상 EPS $${e.eps.toFixed(2)}` : '',
    e.kind === 'window' ? `${md(e.brief.seen)} 브리핑의 예상 기간` : `Finnhub 예정일${e.brief ? ` · 브리핑은 ${md(e.brief.from)}~${md(e.brief.to)}쯤` : ''}`,
    '회사가 확정하기 전엔 바뀔 수 있어요',
  ].filter(Boolean).join(' · ');
  return `<div ${attrs}>${icon('calendar')}<div><b>다음 실적 ${esc(when(e))} · ${dLabel(e)}</b><small>${esc(sub)}</small></div></div>`;
}

function listBody(tickers, book, { hasKey = false, names = {} } = {}) {
  const { known, unknown } = earningsList(tickers, book);
  const row = ({ ticker, e }) => `<li class="${e.days <= SOON_DAYS ? 'soon' : ''}"><a href="#/stock/${encodeURIComponent(ticker)}">
      <span class="el-d">${dLabel(e)}</span><span class="el-n"><b>${esc(nameOf(ticker, names))}</b><small>${esc(ticker)}</small></span>
      <span class="el-w">${esc(when(e))}${e.hour ? `<small>${HOUR[e.hour]}</small>` : ''}</span></a></li>`;
  const first = known.slice(0, 6);
  const rest = known.slice(6);
  return `${known.length ? `<ul class="earn-list">${first.map(row).join('')}</ul>` : ''}
    ${rest.length ? `<details class="sub"><summary>${rest.length}종목 더 보기${icon('chev-d')}</summary><ul class="earn-list">${rest.map(row).join('')}</ul></details>` : ''}
    ${unknown.length ? `<p class="small muted">날짜를 아직 모르는 종목: ${esc(unknown.join(', '))}${hasKey ? '' : ' · <a href="#/settings">설정</a>에 Finnhub 키를 넣으면 찾아봐요'}</p>` : ''}
    <p class="small muted">"쯤"은 브리핑의 예상 기간이에요. 날짜는 미국 기준이고, 회사가 확정하기 전엔 바뀔 수 있어요.</p>`;
}

// 포트폴리오: 보유·관심 종목 실적 일정
export function earnCard(tickers, book, opts = {}) {
  if (!book || !tickers.length) return '';
  return card('실적 발표 일정', `<div data-earn-list="${esc(tickers.join(','))}"${opts.hasKey ? ' data-key="1"' : ''}>${listBody(tickers, book, opts)}</div>`, { icon: 'calendar', sub: '보유·관심 종목', id: 'earnings' });
}

// 홈: 7일 안에 실적이 있는 보유·관심 종목이 있을 때만 한 줄
function soonBody(tickers, book) {
  const soon = earningsList(tickers, book).known.filter((r) => r.e.days <= SOON_DAYS);
  if (!soon.length) return '';
  const names = soon.slice(0, 3).map((r) => `${r.ticker} ${dLabel(r.e)}`).join(' · ');
  return `<a class="morning-link earn-soon" href="#/portfolio?to=earnings">${icon('calendar')}<span><b>곧 실적 발표</b> ${esc(names)}${soon.length > 3 ? ` 외 ${soon.length - 3}` : ''}</span>${icon('chev-r')}</a>`;
}
export function earnSoon(tickers, book) {
  return book && tickers.length ? `<div data-earn-soon="${esc(tickers.join(','))}">${soonBody(tickers, book)}</div>` : '';
}

// 새 값으로 그 자리만 다시 채운다 (브라우저 전용)
export function paintEarnings(root, book, { names = {} } = {}) {
  const key = (el) => ({ hasKey: el.dataset.key === '1', names });
  root.querySelectorAll('[data-earn]').forEach((el) => { el.outerHTML = earnChip(el.dataset.earn, book); });
  root.querySelectorAll('[data-earn-detail]').forEach((el) => { el.outerHTML = earnDetail(el.dataset.earnDetail, book, key(el)); });
  root.querySelectorAll('[data-earn-list]').forEach((el) => { el.innerHTML = listBody(el.dataset.earnList.split(','), book, key(el)); });
  root.querySelectorAll('[data-earn-soon]').forEach((el) => { el.innerHTML = soonBody(el.dataset.earnSoon.split(','), book); });
}
