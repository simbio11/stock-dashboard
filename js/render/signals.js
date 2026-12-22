// 신호 채점 화면: 지난 브리핑 판정이 그 뒤 가격과 맞았는지
import { esc, icon } from '../format.js';
import { card } from './parts.js';
import { segNav } from './briefing.js';
import { avatar } from './stocks.js';
import { KINDS, HORIZONS, PERIODS, NEW_FROM, filterSignals, inPeriod, summarize, relStats } from '../signals.js';

const md = (iso) => (iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '');
const ret = (n) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`);
const pp = (n) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%p`);
const hLabel = (h) => (h === 1 ? '다음 브리핑' : `${h}번째 브리핑`);
export const SMALL_SAMPLE = 20;

function rateClass(rate) {
  if (rate === null) return '';
  return rate >= 60 ? 'good' : rate < 45 ? 'bad' : 'mid';
}

// QQQ와의 차이를 한 줄로. 또렷하지 않으면 그렇다고만 말한다.
function relLine(x) {
  const r = x.by[HORIZONS[HORIZONS.length - 1]].rel;
  if (x.kind.startsWith('gate')) return '이 신호는 QQQ 가격으로 채점해서 QQQ와 비교하지 않아요.';
  if (!r.n) return '';
  if (!r.clear) return 'QQQ와의 차이는 아직 우연일 수 있는 크기예요.';
  const better = x.want === 'up' ? r.avg > 0 : r.avg < 0;
  if (x.want === 'up') return better ? '같은 기간 QQQ보다 나았어요.' : '같은 기간 QQQ를 산 쪽이 나았어요.';
  return better ? '들고 있기보다 QQQ로 옮긴 쪽이 나았어요.' : 'QQQ로 옮기기보다 들고 있는 쪽이 나았어요.';
}

function kindCard(x) {
  const lines = HORIZONS.map((h) => {
    const b = x.by[h];
    return `<div class="sc-line"><span>${hLabel(h)}까지</span>${b.n
      ? `<b class="sc-rate ${rateClass(b.rate)}">${b.hits}/${b.n} 맞음 · ${b.rate.toFixed(0)}%</b><small>평균 ${ret(b.avg)}</small>`
      : '<b class="muted">아직 결과 없음</b><small></small>'}</div>${b.rel.n
      ? `<div class="sc-line sc-rel"><span>QQQ보다</span><b>${pp(b.rel.avg)}</b><small>${b.rel.wins}/${b.rel.n}번 앞섬</small></div>` : ''}`;
  }).join('');
  const n = x.by[HORIZONS[0]].n;
  return `<li class="sc-kind">
    <div class="sc-head"><b>${esc(x.name)}</b><small>${esc(x.from)} · ${x.want === 'up' ? '오르면 맞음' : '내리면 맞음'}</small></div>
    ${lines}
    ${relLine(x) ? `<p class="small sc-say">${relLine(x)}</p>` : ''}
    <p class="small muted">신호 ${x.count}번${x.waiting ? ` · ${x.waiting}번은 그 뒤 가격이 없어 뺐어요` : ''}${n && n < SMALL_SAMPLE ? ' · 표본이 적어 아직 판단하기 일러요' : ''}</p>
  </li>`;
}

function recentList(signals, limit = 20) {
  const done = signals.filter((s) => s.fwd[HORIZONS[0]]).slice().sort((a, b) => b.date.localeCompare(a.date) || a.ticker.localeCompare(b.ticker)).slice(0, limit);
  if (!done.length) return '<div class="empty">아직 채점할 신호가 없어요.</div>';
  return `<ul class="sc-list">${done.map((s) => {
    const r1 = s.fwd[HORIZONS[0]];
    const hit = s.hit[HORIZONS[0]];
    const link = s.kind.startsWith('gate') && !s.archive ? '#/briefing/' + s.date : `#/stock/${encodeURIComponent(s.ticker)}`;
    return `<li><a href="${esc(link)}">
      ${avatar(s.ticker)}
      <span class="sc-what"><b>${esc(s.ticker)} · ${esc(KINDS[s.kind].name)}</b><small>${md(s.date)} 브리핑 ${s.price.toLocaleString('en-US')} → ${md(r1.date)} ${r1.price.toLocaleString('en-US')}${r1.rel === null || r1.rel === undefined ? '' : ` · QQQ보다 ${pp(r1.rel)}`}</small></span>
      <span class="sc-res ${hit ? 'hit' : 'miss'}">${icon(hit ? 'check' : 'x')}${ret(r1.ret)}</span>
    </a></li>`;
  }).join('')}</ul>`;
}

function filterChips(period, first) {
  const href = (p, f) => { const q = [p !== 'all' ? `p=${p}` : '', f ? 'first=1' : ''].filter(Boolean).join('&'); return `#/signals${q ? `?${q}` : ''}`; };
  return `<div class="fchips">${PERIODS.map(([k, label]) => `<a class="fchip${k === period ? ' on' : ''}" href="${href(k, first)}"${k === period ? ' aria-current="true"' : ''}>${label}</a>`).join('')}
    <a class="fchip sc-first${first ? ' on' : ''}" href="${href(period, !first)}" aria-pressed="${first}">${first ? icon('check', 'fchip-ic') : ''}처음 난 신호만</a></div>`;
}

export function renderSignals(scored, { period = 'all', first = false } = {}) {
  const head = segNav('signals');
  if (!scored || !scored.signals.length) {
    return `${head}${card('신호 채점', '<div class="empty">브리핑이 두 번 넘게 쌓이면 채점해요.</div>', { icon: 'target' })}`;
  }
  const per = PERIODS.some(([k]) => k === period) ? period : 'all';
  const list = filterSignals(scored.signals, { period: per, first });
  const summary = summarize(list);
  const dates = scored.dates.filter((x) => inPeriod(x, per));
  const hasOld = scored.dates.some((x) => x < NEW_FROM);
  const sameN = Object.values(scored.sameCount || {}).reduce((a, v) => a + v.length, 0);
  const notes = [
    first ? '' : '같은 종목에 며칠 이어진 신호는 서로 겹쳐서 표본이 실제보다 많아 보여요. "처음 난 신호만"을 누르면 겹침이 줄어요.',
    hasOld && per !== 'new' ? '9~11월은 규칙이 지금과 달랐어요(익절은 저항 돌파 때, 매수는 평균 코스트 하단 지지). 9/21까지는 종목표가 없어서 9/22부터 세요.' : '',
    scored.stale.length ? `${scored.stale.map(md).join(', ')} 브리핑은 가격이 직전과 거의 같아 뺐어요.` : '',
    sameN ? `직전 브리핑과 가격이 똑같은 종목 값 ${sameN}개(가격이 갱신 안 된 것으로 보여요)는 시작·결과 어느 쪽으로도 쓰지 않았어요.` : '',
  ].filter(Boolean).join(' ');
  return `${head}
    <h1 class="sec-title">${icon('target')}신호 채점<small class="muted">${dates.length ? `${md(dates[0])}~${md(dates[dates.length - 1])} · 브리핑 ${dates.length}회` : ''}</small></h1>
    <p class="small muted intro">지난 브리핑이 낸 판정이 그 뒤 브리핑 가격으로 맞았는지 세요. 가격은 각 브리핑 종목표에 적힌 직전 마감 값이에요. 투자 성과가 아니라 판정 방향이 맞았는지만 봐요. "QQQ보다"는 같은 기간 나스닥100(QQQ)이 움직인 만큼을 뺀 차이예요.</p>
    ${hasOld ? filterChips(per, first) : ''}
    ${card('판정별 성적', `${summary.length ? `<ul class="sc-kinds">${summary.map(kindCard).join('')}</ul>` : '<div class="empty">이 기간에는 신호가 없어요.</div>'}${notes ? `<p class="small muted">${esc(notes)}</p>` : ''}`, { icon: 'chart', sub: '맞은 비율' })}
    ${card('최근 채점', recentList(list), { icon: 'history', sub: `${hLabel(HORIZONS[0])} 기준` })}`;
}

// 종목 상세 판정 흐름 아래 한 줄씩
export function tickerScoreLines(list) {
  if (!list.length) return '';
  const by = {};
  for (const s of list) (by[s.kind] = by[s.kind] || []).push(s);
  const h = HORIZONS[0];
  const lines = Object.entries(by).map(([kind, xs]) => {
    const done = xs.filter((s) => s.fwd[h]);
    const hits = done.filter((s) => s.hit[h]).length;
    const rel = relStats(done, h);
    return `<li><b>${esc(KINDS[kind].name)}</b> ${xs.length}번 · ${done.length ? `다음 브리핑에 ${hits}/${done.length} 맞음` : '결과 아직'}${rel.n ? ` · QQQ보다 평균 ${pp(rel.avg)}` : ''}</li>`;
  }).join('');
  return `<div class="sc-mini"><h3 class="sub-h">${icon('target')}이 종목 판정 채점</h3><ul>${lines}</ul><a class="small" href="#/signals">전체 채점 보기</a></div>`;
}
