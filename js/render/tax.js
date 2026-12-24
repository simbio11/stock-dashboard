// 포트폴리오: 올해 해외주식 실현손익과 250만 원 공제까지 남은 금액. 숫자와 날짜만 보여 주고 사고팔라는 말은 하지 않는다.
import { esc, icon } from '../format.js';
import { card } from './parts.js';
import { avatar } from './stocks.js';
import { nameOf } from '../names.js';
import { accountName } from '../store.js';
import { sessionLabel } from '../live/markets.js';
import { DEDUCTION } from '../tax.js';

const won = (n) => {
  const a = Math.abs(n);
  return a >= 10000 ? `${Math.round(a / 10000).toLocaleString('ko-KR')}만 원` : `${Math.round(a).toLocaleString('ko-KR')}원`;
};
const signedWon = (n) => (Math.round(n) === 0 ? '0원' : `${n > 0 ? '+' : '−'}${won(n)}`);
const usdText = (n) => `${n >= 0 ? '+' : '−'}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dir = (n) => (n > 0 ? 'up' : n < 0 ? 'down' : 'flat');
const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const ymd = (d) => `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const range = ([a, b]) => (a === b ? md(a) : `${md(a)}~${md(b)}`);
// 증권사가 알린 그해 마지막 매도 시각 (메가경제·파이낸셜뉴스 2026-12 기사가 옮긴 토스증권 안내)
const CUTOFF = { 2026: '토스증권은 오전 9시 50분까지라고 안내해요.' };

// 무엇이 빠져서 숫자가 틀릴 수 있는지. part: 판 것이 빠졌을 수 있음, rough: 판 것은 있지만 산 값·환율을 어림함
function missingNotes(v) {
  const part = [];
  const rough = [];
  for (const c of v.cover) {
    const acc = v.cover.length > 1 ? `${accountName(c.account)} ` : '';
    if (!c.known) part.push(`${acc}거래내역서가 어느 기간 것인지 기록이 없어요. ${ymd(v.span.from)}부터 다시 받아 올리면 빠진 거래가 없는지 확인해 드려요.`);
    else if (c.missing.length) part.push(`${acc}거래내역서에서 ${c.missing.map(range).join(', ')} 기간이 빠져 있어요. 그때 판 것은 이 숫자에 없어요.`);
  }
  if (v.outside.length && v.other === null) part.push(`${v.outside.map((a) => (a === 'other' ? '다른 증권사' : accountName(a))).join(', ')}에서 판 것은 앱이 읽지 못해서 들어 있지 않아요. 아래에 적으면 같이 셈해요.`);
  if (v.gap.length) rough.push(`${v.gap.join(', ')}은(는) 파일에 없는 거래가 중간에 있어서 산 값을 어림했어요.`);
  if (v.guess.length) rough.push(`${v.guess.join(', ')}은(는) 파일 기간 전에 산 값을 몰라 첫 거래가로 어림했어요. 그때 거래내역서를 올리면 맞춰져요.`);
  if (v.noFx) rough.push(`${v.noFx}번의 매도는 그날 환율을 몰라 ${v.fx ? `지금 환율(${Math.round(v.fx).toLocaleString('ko-KR')}원)로 어림했어요` : '원화로 셈하지 못했어요'}. 거래내역서를 다시 올리면 채워져요.`);
  return { part, rough };
}
// 어디까지의 거래를 셌는지
const coverLine = (v) => v.cover.filter((c) => c.known).map((c) => `${accountName(c.account)} 거래내역 ${md(c.last)}까지 셌어요.${c.tail ? ' 그 뒤에 판 것은 거래내역서를 새로 올리면 들어가요.' : ''}`).join(' ');

function otherForm(v) {
  const has = v.other !== null;
  return `<details class="sub tax-other"><summary>${has ? `다른 증권사 손익 고치기` : '다른 증권사에서 판 것 적기'}${icon('chev-d')}</summary>
    <form class="form" data-form="tax-other">
      <input type="hidden" name="year" value="${v.year}">
      <p class="small muted">공제 250만 원은 모든 증권사를 합쳐 한 번이에요. 삼성증권처럼 앱이 읽지 못하는 곳에서 ${v.year}년에 판 해외주식의 실현손익을 적으면 같이 셈해요. 판 것이 없으면 0을 적어요.</p>
      <div class="form-2">
        <label><span>손익</span><select name="sign"><option value="1"${v.other < 0 ? '' : ' selected'}>이익</option><option value="-1"${v.other < 0 ? ' selected' : ''}>손실</option></select></label>
        <label><span>금액(원)</span><input name="amount" inputmode="numeric" value="${has ? Math.abs(v.other).toLocaleString('ko-KR') : ''}" placeholder="예: 500,000"></label>
      </div>
      <p class="form-err small" role="alert" hidden></p>
      <button class="btn" type="submit">${icon('check')}저장</button>
    </form></details>`;
}
export const readTaxOther = (fd) => {
  const raw = String(fd.get('amount') ?? '').replace(/[,\s원₩]/g, '');
  if (raw && !/^-?\d+(\.\d+)?$/.test(raw)) throw new Error('금액을 숫자로 적어 주세요.');
  return { year: Number(fd.get('year')), amount: raw === '' ? '' : Math.abs(Number(raw)) * (Number(fd.get('sign')) < 0 || raw.startsWith('-') ? -1 : 1) };
};

const deadline = (v) => (v.year === v.thisYear
  ? `<p class="small muted tax-dates">${icon('calendar')}<span>${v.year}년 것으로 세는 마지막 매도는 미국 ${sessionLabel(v.span.us)} 장, 한국 시간으로 ${sessionLabel(v.span.to)} 아침까지예요. ${CUTOFF[v.year] || '증권사마다 마감 시각이 달라요.'}</span></p>`
  : `<p class="small muted tax-dates">${icon('calendar')}<span>${v.year}년 것은 ${v.year + 1}년 5월에 신고해요.</span></p>`);

export function taxCard(v, { names = {} } = {}) {
  if (!v) return '';
  const tabs = v.years.length > 1 ? `<div class="fchips">${v.years.map((y) => `<a class="fchip${y === v.year ? ' on' : ''}" href="#/portfolio?to=tax&y=${y}"${y === v.year ? ' aria-current="true"' : ''}>${y}년</a>`).join('')}</div>` : '';
  if (!v.hasTrades && v.other === null) {
    return card('올해 실현손익', `<div class="empty">${icon('wallet')}<p>토스증권 거래내역서를 올리면 ${v.year}년에 판 해외주식의 손익과 250만 원 공제까지 남은 금액을 어림해요.</p>
      <p class="small muted">기간은 ${ymd(v.span.from)}부터 오늘까지로 받아요. 한 번에 안 되면 나눠 받아서 차례로 올려도 돼요.</p>
      <a class="btn" href="#/portfolio?to=import">${icon('upload')}거래내역서 올리기</a></div>
      ${deadline(v)}`, { icon: 'list', sub: '해외주식 · 어림', id: 'tax' });
  }
  const { part, rough } = missingNotes(v);
  const tag = part.length ? '일부만 셈' : rough.length ? '산 값 어림' : '';
  const covered = coverLine(v);
  const over = v.left < 0;
  const used = Math.min(100, Math.max(0, (v.total / DEDUCTION) * 100));
  const row = (r) => `<li>${r.ticker ? avatar(r.ticker) : ''}<span class="tax-n"><b>${esc(r.ticker ? nameOf(r.ticker, names) : r.name || r.isin)}</b><small>${esc(r.ticker || r.isin)} · ${r.count}번 판매 · ${usdText(r.usd)}</small></span>
      <span class="tax-v"><b class="${dir(r.krw)}">${signedWon(r.krw)}</b>${r.guess || r.gap ? '<small class="badge-est">어림</small>' : ''}</span></li>`;
  const first = v.rows.slice(0, 5);
  const rest = v.rows.slice(5);
  return card(`${v.year}년 실현손익`, `
    ${tabs}
    <div class="tax-top"><span class="pf-label">${v.year}년에 판 해외주식 손익 ${tag ? `<span class="badge-est">${tag}</span>` : ''}</span>
      <div class="pf-total ${dir(v.total)}">${signedWon(v.total)}</div>
      ${covered ? `<p class="small muted">${esc(covered)}</p>` : ''}</div>
    <div class="glide-bar tax-bar${over ? ' over' : ''}" role="img" aria-label="250만 원 공제 중 ${used.toFixed(0)}% 사용"><span style="width:${used.toFixed(1)}%"></span></div>
    <div class="kv-grid">
      ${over ? `<div><span>250만 원 공제를 넘은 금액</span><b>${won(-v.left)}</b></div><div><span>넘은 금액의 22%</span><b>${won(v.tax)}</b></div>`
    : `<div><span>250만 원 공제까지 남은 금액</span><b>${won(v.left)}</b></div><div><span>공제에 쓴 금액</span><b>${won(Math.max(0, v.total))}</b></div>`}
      ${v.other !== null ? `<div><span>앱이 센 것</span><b class="${dir(v.sum)}">${signedWon(v.sum)}</b></div><div><span>다른 증권사(직접 입력)</span><b class="${dir(v.other)}">${signedWon(v.other)}</b></div>` : ''}
    </div>
    ${[...part, ...rough].map((n) => `<p class="plan-warn">${icon('alert')}<span>${esc(n)}</span></p>`).join('')}
    ${v.rows.length ? `<ul class="tax-list">${first.map(row).join('')}</ul>${rest.length ? `<details class="sub"><summary>${rest.length}종목 더 보기${icon('chev-d')}</summary><ul class="tax-list">${rest.map(row).join('')}</ul></details>` : ''}` : v.hasTrades ? `<p class="small muted">${v.year}년에 판 해외주식이 거래내역에 없어요.</p>` : ''}
    ${otherForm(v)}
    ${deadline(v)}
    <details class="sub"><summary>어떻게 셈했는지${icon('chev-d')}</summary><ul class="lines small">
      <li>팔아서 정해진 이익과 손실을 합쳤어요. 들고 있는 주식의 평가손익과 배당은 넣지 않았어요.</li>
      <li>산 값은 이동평균이에요. 토스증권이 쓰는 방식이고, 선입선출을 쓰는 증권사와는 숫자가 달라요.</li>
      <li>원화는 거래내역서에 적힌 거래일 환율로 바꿨어요. 세금은 결제일 환율로 계산해서 조금 달라요.</li>
      <li>수수료와 제세금은 뺐어요.</li>
      <li>${v.split.length ? `${esc(v.split.join(', '))}은(는) 주식 분할이나 병합이 있었던 것으로 보고 맞췄어요. ` : ''}거래일자 ${ymd(v.span.from)}~${ymd(v.span.to)}에 판 것을 ${v.year}년 것으로 세요. 결제가 하루 뒤에 되기 때문이에요.</li>
      <li>국내 주식은 넣지 않았어요. 대주주나 비상장 주식 매매가 있으면 공제를 같이 써요.</li>
      <li>신고할 숫자는 증권사가 주는 양도소득세 자료로 확인해요.</li>
    </ul></details>`, { icon: 'list', sub: '해외주식 · 어림', id: 'tax' });
}
