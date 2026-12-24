// 포트폴리오: 계좌 추이 그래프 (QQQ와 견주기 · 평가금액). 계산은 js/trend.js
import { esc, icon } from '../format.js';
import { card } from './parts.js';
import { sessionLabel } from '../live/markets.js';

const MINUS = '−';
const pctText = (n, digits = 1) => { const v = Number(n.toFixed(digits)); return `${v > 0 ? '+' : v < 0 ? MINUS : ''}${Math.abs(v).toFixed(digits)}%`; };
const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const dir = (n) => (Number(n.toFixed(1)) > 0 ? 'up' : Number(n.toFixed(1)) < 0 ? 'down' : 'flat');
const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

// 눈금: 보기 좋은 간격으로 3~5줄
export function scale(min, max) {
  const span = max - min || Math.abs(max) || 1;
  const unit = 10 ** Math.floor(Math.log10(span / 3));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * unit).find((s) => span / s <= 4) || 10 * unit;
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.max(Math.ceil(max / step - 1e-9) * step, lo + step);
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v / step) * step);
  return { lo, hi, step, ticks };
}

const DOTS_MAX = 45; // 이보다 많으면 점을 다 찍지 않는다

// 그림 하나. lines: [{ key, name, values(값|null) }], tick: 눈금 글자
// 선은 늘려 그리는 SVG, 점·글자는 HTML로 얹어서 폭이 달라도 찌그러지지 않는다.
function plot(days, lines, { tick, tip, label, zero = false }) {
  const all = lines.flatMap((l) => l.values).filter((v) => v !== null);
  const s = scale(Math.min(...all, ...(zero ? [0] : [])), Math.max(...all, ...(zero ? [0] : [])));
  const t = days.map((d) => Date.parse(d.date));
  const [t0, t1] = [t[0], t[t.length - 1]];
  const X = t.map((v) => ((v - t0) / (t1 - t0 || 1)) * 100);
  const Y = (v) => (1 - (v - s.lo) / (s.hi - s.lo)) * 100;
  const n = (v) => Number(v.toFixed(2));
  const grid = s.ticks.map((v) => `<i class="tr-grid${zero && Math.abs(v) < s.step / 1000 ? ' zero' : ''}" style="top:${n(Y(v))}%"><span>${esc(tick(v, s.step))}</span></i>`).join('');
  const paths = lines.map((l) => {
    const d = l.values.map((v, i) => (v === null ? null : `${n(X[i])} ${n(Y(v))}`)).filter(Boolean);
    return `<path class="tr-line tr-${l.key}" d="M${d.join('L')}" vector-effect="non-scaling-stroke"/>`;
  }).join('');
  const last = lines.map((l) => l.values.reduce((a, v, i) => (v === null ? a : i), -1));
  const dots = lines.map((l, k) => l.values.map((v, i) => {
    if (v === null || (days.length > DOTS_MAX && i !== last[k] && !(l.marks && days[i].changed))) return '';
    return `<i class="tr-dot tr-${l.key}${l.marks && days[i].changed ? ' ring' : ''}" style="left:${n(X[i])}%;top:${n(Y(v))}%"></i>`;
  }).join('')).join('');
  // 선 끝 이름표: 둘이 붙으면 벌려 놓는다 (높이의 9%)
  const ends = lines.map((l, k) => ({ name: l.name, y: Y(l.values[last[k]]) })).sort((a, b) => a.y - b.y);
  if (ends.length === 2 && ends[1].y - ends[0].y < 9) {
    const mid = Math.min(95.5, Math.max(4.5, (ends[0].y + ends[1].y) / 2));
    ends[0].y = mid - 4.5;
    ends[1].y = mid + 4.5;
  }
  const names = lines.length > 1 ? ends.map((e) => `<b class="tr-end" style="top:${n(e.y)}%">${esc(e.name)}</b>`).join('') : '';
  const midDay = X.length > 4 ? X.reduce((a, x, i) => (Math.abs(x - 50) < Math.abs(X[a] - 50) ? i : a), 0) : -1;
  const xs = [0, ...(midDay > 0 && X[midDay] > 25 && X[midDay] < 75 ? [midDay] : []), X.length - 1];
  const points = days.map((d, i) => [n(X[i]), tip(d), lines.map((l) => (l.values[i] === null ? null : n(Y(l.values[i]))))]);
  return `<div class="tr-chart${lines.length > 1 ? ' two' : ''}" data-trend tabindex="0" role="group" aria-label="${esc(label)}" data-points="${esc(JSON.stringify(points))}">
      <div class="tr-plot">${grid}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>
        ${dots}${names}
        <i class="tr-cross" hidden></i><div class="tr-tip" role="status" hidden></div>
      </div>
      <div class="tr-x" aria-hidden="true">${xs.map((i) => `<span style="left:${n(X[i])}%" class="${i === 0 ? 'first' : i === X.length - 1 ? 'last' : ''}">${md(days[i].date)}</span>`).join('')}</div>
    </div>`;
}

// 손가락·마우스가 가리키는 곳에서 가장 가까운 날을 보여 준다. at: 0~100(가로 %), step: 화살표 키로 옮길 칸
export function pointAt(chart, { at = null, step = 0 } = {}) {
  const pts = JSON.parse(chart.dataset.points);
  const was = chart.dataset.at === undefined ? pts.length - 1 : Number(chart.dataset.at);
  const i = at === null ? Math.max(0, Math.min(pts.length - 1, chart.dataset.at === undefined ? was : was + step))
    : pts.reduce((a, p, k) => (Math.abs(p[0] - at) < Math.abs(pts[a][0] - at) ? k : a), 0);
  chart.dataset.at = String(i);
  const [x, lines] = pts[i];
  const cross = chart.querySelector('.tr-cross');
  const tip = chart.querySelector('.tr-tip');
  cross.style.left = `${x}%`;
  cross.hidden = false;
  tip.textContent = '';
  for (const [k, text] of lines) {
    const row = tip.ownerDocument.createElement(k === 'day' ? 'b' : 'span');
    row.className = `tr-${k}`;
    row.textContent = text;
    tip.append(row);
  }
  tip.style.left = `${x}%`;
  tip.classList.toggle('left', x > 50); // 오른쪽 절반에선 왼쪽으로 펼친다
  tip.hidden = false;
}
export function pointOff(chart) {
  delete chart.dataset.at;
  chart.querySelector('.tr-cross').hidden = true;
  chart.querySelector('.tr-tip').hidden = true;
}

const how = (v) => `<details class="sub"><summary>어떻게 남기고 셈하는지${icon('chev-d')}</summary><ul class="lines small">
      <li>앱을 연 날, 마지막으로 끝난 미국 정규장의 종가와 그때 수량을 하루에 하나씩 이 기기에 남겨요. 열지 않은 거래일은 남지 않아서 앞뒤 기록을 선으로만 이어요.</li>
      <li>수익률은 앞 기록의 수량으로 다음 기록까지의 등락만 이어 붙여요. 돈을 넣고 빼거나 종목을 고친 금액은 수익으로 세지 않아요.</li>
      <li>사고판 종목은 앱에 넣은 다음 기록부터 세요. 사고판 값과 그날 종가의 차이는 들어 있지 않아요.</li>
      <li>주식만 달러로 세요. 예수금, 배당, 환율, 수수료는 넣지 않았어요. QQQ도 배당을 뺀 값이에요.</li>
      <li>종가를 못 받은 날은 마지막으로 안 종가로 셈하고, 다음에 받으면 한꺼번에 들어가요.</li>
      ${v.split.length ? `<li>${esc(v.split.join(', '))}은(는) 값이 갑자기 크게 바뀌어 주식 분할이나 병합으로 보고, 그 구간의 등락에서 뺐어요.</li>` : ''}
      <li>기록은 기기 백업 파일에 같이 들어가요.</li>
    </ul></details>`;

const TITLE = '계좌 추이';
const OPTS = { icon: 'chart', id: 'trend' };

// v: trendView(), by: 'qqq'(견주기) | 'value'(평가금액)
export function trendCard(v, { by = 'qqq' } = {}) {
  if (!v) return '';
  const n = v.days.length;
  const unknown = v.unknown.length ? `<p class="plan-warn">${icon('alert')}<span>${esc(v.unknown.join(', '))}은(는) 종가를 아직 한 번도 못 받아서 빠져 있어요.</span></p>` : '';
  if (n < 2) {
    const d = v.days[0];
    return card(TITLE, `<div class="empty">${icon('chart')}<p>${d ? `${sessionLabel(d.date)} 종가로 첫 기록을 남겼어요. 평가금액은 ${usd(d.value)}예요.` : '아직 남긴 기록이 없어요.'}</p>
      <p class="small muted">앱을 연 날마다 끝난 미국 장의 종가로 하나씩 남기고, 기록이 두 개가 되면 QQQ와 견준 그래프가 그려져요.</p></div>
      ${unknown}${how(v)}`, OPTS);
  }
  const days = v.days;
  const end = days[n - 1];
  const chips = `<div class="fchips">${[['qqq', 'QQQ와 비교'], ['value', '평가금액']].map(([k, t]) => `<a class="fchip${k === by ? ' on' : ''}" href="#/portfolio?to=trend&v=${k}"${k === by ? ' aria-current="true"' : ''}>${t}</a>`).join('')}</div>`;
  const gap = v.empty ? ` 앱을 열지 않은 거래일 ${v.empty}일은 점 없이 선만 이었어요.` : '';
  const rough = days.some((d) => d.rough) ? ' 종가를 못 받은 종목이 있던 날은 표에 어림으로 적었어요.' : '';
  let head;
  let chart;
  let note;
  if (by === 'value') {
    const diff = end.value - days[0].value;
    head = `<div class="tr-top"><span class="pf-label">${sessionLabel(end.date)} 종가 기준 평가금액</span><div class="pf-total">${usd(end.value)}</div>
      <p class="small muted">${sessionLabel(days[0].date)}보다 ${usd(Math.abs(diff))} ${diff < 0 ? '적어요' : '많아요'}. 사고팔아서 바뀐 금액도 들어 있어요.</p></div>`;
    chart = plot(days, [{ key: 'me', name: '평가금액', values: days.map((d) => d.value), marks: true }], {
      tick: (x) => usd(x),
      label: `평가금액 그래프, ${md(days[0].date)}부터 ${md(end.date)}까지. 아래 표에서 날마다 볼 수 있어요`,
      tip: (d) => [['day', sessionLabel(d.date)], ['me', usd(d.value)], ...(d.changed ? [['note', '수량이 바뀐 날']] : []), ...(d.rough ? [['note', '일부 어림']] : [])],
    });
    note = `${days.some((d) => d.changed) ? '속이 빈 점은 앞 기록보다 보유 수량이 바뀐 날이에요.' : ''}${gap}${rough}`;
  } else {
    const cmp = days.filter((d) => d.mine !== null);
    const q = cmp.filter((d) => d.qqq !== null).pop();
    const lines = [{ key: 'me', name: '나', values: cmp.map((d) => d.mine) }];
    if (v.hasQqq) lines.push({ key: 'qqq', name: 'QQQ', values: cmp.map((d) => d.qqq) });
    const same = q && q.date === end.date;
    const gapPt = same ? Number((end.mine - q.qqq).toFixed(1)) : 0;
    const stat = (key, name, x) => `<div><span><i class="tr-key tr-${key}"></i>${name}</span><b class="${dir(x)}">${pctText(x)}</b></div>`;
    head = `<div class="kv-grid tr-stats">${stat('me', '나', end.mine)}${q ? stat('qqq', 'QQQ', q.qqq) : ''}</div>
      <p class="small muted tr-sum">${sessionLabel(v.from)} 종가를 0%로 두고 ${sessionLabel(end.date)}까지예요.${same ? (gapPt ? ` QQQ보다 ${Math.abs(gapPt).toFixed(1)}%p ${gapPt > 0 ? '높아요' : '낮아요'}.` : ' QQQ와 같아요.') : q ? ` QQQ는 ${sessionLabel(q.date)}까지 받았어요.` : ' QQQ 종가는 아직 못 받았어요.'}</p>`;
    chart = cmp.length < 2 ? '<p class="small muted">QQQ 종가를 받은 기록이 하나 더 생기면 그려져요.</p>' : plot(cmp, lines, {
      zero: true,
      tick: (x, step) => pctText(x, step < 1 ? 1 : 0),
      label: `내 수익률과 QQQ 비교 그래프, ${md(cmp[0].date)}부터 ${md(end.date)}까지. 아래 표에서 날마다 볼 수 있어요`,
      tip: (d) => [['day', sessionLabel(d.date)], ['me', `나 ${pctText(d.mine)}`], ...(v.hasQqq ? [['qqq', `QQQ ${d.qqq === null ? '모름' : pctText(d.qqq)}`]] : []), ...(d.rough ? [['note', '일부 어림']] : [])],
    });
    note = `돈을 넣고 뺀 것은 수익률에 들어가지 않아요.${gap}${rough}`;
  }
  const rows = days.slice().reverse().map((d) => `<tr><td>${sessionLabel(d.date)}</td><td class="r">${usd(d.value)}${d.rough ? ' <span class="badge-est">어림</span>' : ''}</td><td class="r">${d.mine === null ? '—' : pctText(d.mine)}</td><td class="r">${d.qqq === null ? '—' : pctText(d.qqq)}</td></tr>`).join('');
  return card(TITLE, `${chips}${head}${chart}
    <p class="small muted">${note.trim()}</p>
    ${unknown}
    <details class="sub"><summary>날마다 표로 보기${icon('chev-d')}</summary><div class="table-wrap tr-table"><table><thead><tr><th>거래일</th><th class="r">평가금액</th><th class="r">나</th><th class="r">QQQ</th></tr></thead><tbody>${rows}</tbody></table></div></details>
    ${how(v)}`, { ...OPTS, sub: `기록 ${n}일` });
}
