// 신호 채점 화면: 지난 브리핑 판정이 그 뒤 가격과 맞았는지
import { esc, icon } from '../format.js';
import { card } from './parts.js';
import { segNav } from './briefing.js';
import { avatar } from './stocks.js';
import { KINDS, HORIZONS } from '../signals.js';

const md = (iso) => (iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '');
const ret = (n) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`);
const hLabel = (h) => (h === 1 ? '다음 브리핑' : `${h}번째 브리핑`);
export const SMALL_SAMPLE = 20;

function rateClass(rate) {
  if (rate === null) return '';
  return rate >= 60 ? 'good' : rate < 45 ? 'bad' : 'mid';
}

function kindCard(x) {
  const lines = HORIZONS.map((h) => {
    const b = x.by[h];
    return `<div class="sc-line"><span>${hLabel(h)}까지</span>${b.n
      ? `<b class="sc-rate ${rateClass(b.rate)}">${b.hits}/${b.n} 맞음 · ${b.rate.toFixed(0)}%</b><small>평균 ${ret(b.avg)}</small>`
      : '<b class="muted">아직 결과 없음</b><small></small>'}</div>`;
  }).join('');
  const n = x.by[HORIZONS[0]].n;
  return `<li class="sc-kind">
    <div class="sc-head"><b>${esc(x.name)}</b><small>${esc(x.from)} · ${x.want === 'up' ? '오르면 맞음' : '내리면 맞음'}</small></div>
    ${lines}
    <p class="small muted">신호 ${x.count}번${x.waiting ? ` · ${x.waiting}번은 결과를 아직 몰라요` : ''}${n && n < SMALL_SAMPLE ? ' · 표본이 적어 아직 판단하기 일러요' : ''}</p>
  </li>`;
}

function recentList(signals, limit = 20) {
  const done = signals.filter((s) => s.fwd[HORIZONS[0]]).slice().sort((a, b) => b.date.localeCompare(a.date) || a.ticker.localeCompare(b.ticker)).slice(0, limit);
  if (!done.length) return '<div class="empty">아직 채점할 신호가 없어요.</div>';
  return `<ul class="sc-list">${done.map((s) => {
    const r1 = s.fwd[HORIZONS[0]];
    const hit = s.hit[HORIZONS[0]];
    const link = s.kind.startsWith('gate') ? '#/briefing/' + s.date : `#/stock/${encodeURIComponent(s.ticker)}`;
    return `<li><a href="${esc(link)}">
      ${avatar(s.ticker)}
      <span class="sc-what"><b>${esc(s.ticker)} · ${esc(KINDS[s.kind].name)}</b><small>${md(s.date)} 브리핑 ${s.price.toLocaleString('en-US')} → ${md(r1.date)} ${r1.price.toLocaleString('en-US')}</small></span>
      <span class="sc-res ${hit ? 'hit' : 'miss'}">${icon(hit ? 'check' : 'x')}${ret(r1.ret)}</span>
    </a></li>`;
  }).join('')}</ul>`;
}

export function renderSignals(scored) {
  const head = segNav('signals');
  if (!scored || !scored.signals.length) {
    return `${head}${card('신호 채점', '<div class="empty">브리핑이 두 번 넘게 쌓이면 채점해요.</div>', { icon: 'target' })}`;
  }
  const sameN = Object.values(scored.sameCount || {}).reduce((a, v) => a + v.length, 0);
  const notes = [
    scored.stale.length ? `${scored.stale.map(md).join(', ')} 브리핑은 가격이 직전과 거의 같아 뺐어요.` : '',
    sameN ? `직전 브리핑과 가격이 똑같은 종목 값 ${sameN}개(가격이 갱신 안 된 것으로 보여요)는 시작·결과 어느 쪽으로도 쓰지 않았어요.` : '',
  ].filter(Boolean).join(' ');
  return `${head}
    <h1 class="sec-title">${icon('target')}신호 채점<small class="muted">${md(scored.from)}~${md(scored.to)} · 브리핑 ${scored.days}회</small></h1>
    <p class="small muted intro">지난 브리핑이 낸 판정이 그 뒤 브리핑 가격으로 맞았는지 세요. 가격은 각 브리핑 종목표에 적힌 직전 마감 값이에요. 투자 성과가 아니라 판정 방향이 맞았는지만 봐요.</p>
    ${card('판정별 성적', `<ul class="sc-kinds">${scored.summary.map(kindCard).join('')}</ul>${notes ? `<p class="small muted">${esc(notes)}</p>` : ''}`, { icon: 'chart', sub: '맞은 비율' })}
    ${card('최근 채점', recentList(scored.signals), { icon: 'history', sub: `${hLabel(HORIZONS[0])} 기준` })}`;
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
    return `<li><b>${esc(KINDS[kind].name)}</b> ${xs.length}번 · ${done.length ? `다음 브리핑에 ${hits}/${done.length} 맞음` : '결과 아직'}</li>`;
  }).join('');
  return `<div class="sc-mini"><h3 class="sub-h">${icon('target')}이 종목 판정 채점</h3><ul>${lines}</ul><a class="small" href="#/signals">전체 채점 보기</a></div>`;
}
