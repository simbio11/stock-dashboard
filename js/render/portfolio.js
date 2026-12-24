// 포트폴리오 탭: 계좌 요약, 오늘 할 일(전략), 보유 종목, 분할매수 계획, 가져오기·백업. 설정 화면도 여기.
import { APP_VERSION } from '../version.js';
import { esc, icon, fmtDate, plain } from '../format.js';
import { card } from './parts.js';
import { avatar } from './stocks.js';
import { earnChip, earnCard } from './earnings.js';
import { nameOf, namesFrom } from '../names.js';
import { ACCOUNTS, accountName, EXAMPLE_GATE_TODO, EXAMPLE_ACCEL } from '../store.js';
import { pfFields, usd, usdSigned, krw, stopWhose, atrStop } from '../portfolio.js';
import { glideStatus, sgovWeight, GATE_NAME } from '../strategy.js';
import { statusRow, srcBadge } from './live-parts.js';
import { planCard } from './today.js';
import { taxCard } from './tax.js';
import { trendCard } from './trend.js';
import { LEVERAGE, TECH_GROUPS, BASIS_NAME } from '../risk.js';
import { aiFields, readAiForm } from './assistant.js';

// 위험 요약 카드: 실제 노출, 묶음별(섹터) 쏠림, 기준 지수 하락 시나리오, 손절가까지 남은 손실
export function riskCard(rk) {
  if (!rk) return '';
  const minus = (n) => (n < 0 ? '−' : n > 0 ? '+' : '') + usd(Math.abs(n), 0);
  const bn = esc(BASIS_NAME[rk.basis] || 'S&P');
  const scen = rk.scenarios.map((s) => `<div><span>${bn} ${s.spx > 0 ? '+' : '−'}${Math.abs(s.spx)}%면</span><b class="${s.amount < 0 ? 'down' : 'up'}">${minus(s.amount)} <small>(${s.pct >= 0 ? '+' : '−'}${Math.abs(s.pct).toFixed(1)}%)</small></b></div>`).join('');
  const bars = rk.groups.map((g) => `<li class="${TECH_GROUPS.has(g.name) ? 'tech' : ''}${g.name === '단기채·현금' ? ' cash' : ''}">
      <span class="rg-name">${esc(g.name)}<small>${esc(g.tickers.join(' · '))}</small></span>
      <span class="rg-bar"><i style="width:${Math.min(100, g.pct).toFixed(1)}%"></i></span>
      <b>${g.pct.toFixed(1)}%</b></li>`).join('');
  const warn = rk.warnings.map((w) => `<p class="plan-warn">${icon('alert')}<span>${esc(w.text)}</span></p>`).join('');
  const lev = rk.levRows.length ? ` · ${rk.levRows.map((x) => `${x.ticker} ${x.lev}배`).join(', ')}` : '';
  const notes = [
    rk.estimated.length ? `${rk.estimated.join(', ')}은(는) 브리핑에 베타가 없어 ${rk.estimated.some((t) => LEVERAGE[t]) ? '레버리지 배수나 ' : ''}1로 어림했어요.` : '',
    rk.noStop.length ? `손절가가 없는 종목(${rk.noStop.join(', ')})은 손절 손실에서 빠졌어요.` : '',
    rk.stopFromBrief ? '일부 손절가는 브리핑 값이에요. 설정 > 손절 기준에서 평단 기준으로 바꿀 수 있어요.' : '',
  ].filter(Boolean).join(' ');
  return card('위험 요약', `
    ${warn}
    <div class="kv-grid">
      <div><span>실제 주식 노출</span><b>${usd(rk.exposure, 0)} <small>(계좌의 ${rk.exposurePct.toFixed(0)}%)</small></b></div>
      <div><span>단기채·현금</span><b>${((rk.cash / rk.total) * 100).toFixed(1)}%</b></div>
      ${scen}
      <div><span>손절가까지 다 내려가면</span><b class="${rk.toStop > 0 ? 'down' : ''}">${rk.stopCount ? minus(-rk.toStop) : '—'} <small>${rk.stopCount ? `${rk.stopCount}종목 기준` : ''}</small></b></div>
    </div>
    <ul class="risk-groups">${bars}</ul>
    <p class="small muted">노출은 레버리지 배수를 곱한 값이에요${esc(lev)}. 시나리오는 브리핑 베타(${bn} +1%일 때 종목 등락)로 어림한 값이라 실제와 달라요. ${esc(notes)}</p>`, { icon: 'shield', sub: '어림', id: 'risk' });
}

// data-pf="이름" 칸: 처음 그릴 때 글자를 넣고, 시세가 바뀌면 js/live/paint.js가 같은 이름으로 고친다
export const pfx = (f, key, tag = 'span', extra = '') => {
  const v = f[key] || { text: '—' };
  return `<${tag} class="${[extra, v.cls || ''].join(' ').trim()}" data-pf="${esc(key)}">${esc(v.text)}</${tag}>`;
};

export const CONFLICT_RULES = [
  ['show', '둘 다 보여 주고 내가 정하기'],
  ['gate', '게이트 따르기'],
  ['pause', '본문 따라 쉬기'],
];

const LEVEL_ICON = { go: 'check', hold: 'clock', stop: 'alert', info: 'info' };

export function todoList(todos, { limit = 0 } = {}) {
  const list = limit ? todos.slice(0, limit) : todos;
  if (!list.length) return '<div class="empty">오늘 따로 할 일은 없어요.</div>';
  return `<ul class="todos">${list.map((t) => {
    const inner = `<span class="todo-ic">${icon(LEVEL_ICON[t.level] || 'info')}</span>
      <span class="todo-body"><b>${esc(plain(t.title))}</b><span>${esc(plain(t.text))}</span>${t.sub ? `<small>${esc(plain(t.sub))}</small>` : ''}</span>
      ${t.link ? `<span class="chev">${icon('chev-r')}</span>` : ''}`;
    return `<li class="todo lv-${t.level}">${t.link ? `<a href="${esc(t.link)}">${inner}</a>` : `<div>${inner}</div>`}</li>`;
  }).join('')}</ul>`;
}

// 홈 첫 줄: 내 계좌 한 줄
export function accountLine(pf, fx) {
  if (!pf || !pf.rows.length) {
    return `<a class="account-line" href="#/portfolio" aria-label="내 계좌 (설정 필요)">
    <span class="account-ic">${icon('wallet')}</span>
    <span class="account-text"><span class="account-label">내 계좌</span><span class="account-hint">보유 종목을 넣으면 평가금액과 오늘 손익이 보여요</span></span>
    <span class="account-value">설정 필요</span>
    <span class="chev">${icon('chev-r')}</span>
  </a>`;
  }
  const f = pfFields(pf, fx);
  const warn = pf.alerts.length ? `<span class="acct-warn">${icon('alert')}손절선 ${pf.alerts.length}</span>` : '';
  return `<a class="account-line live" href="#/portfolio" aria-label="내 계좌">
    <span class="account-ic">${icon('wallet')}</span>
    <span class="account-text"><span class="account-label">내 계좌 ${warn}</span>${pfx(f, 'total.usd', 'span', 'account-total')}${pfx(f, 'total.krw', 'span', 'account-hint')}</span>
    ${pfx(f, 'total.dayShort', 'span', 'account-day')}
    <span class="chev">${icon('chev-r')}</span>
  </a>`;
}

function summary(pf, fx, fxSource) {
  const f = pfFields(pf, fx);
  const accs = ACCOUNTS.filter(([k]) => pf.byAccount[k]);
  return `<section class="card pf-hero">
    <div class="pf-label">${icon('wallet')}총 평가금액 <small>${pf.total.count}종목</small></div>
    ${pfx(f, 'total.usd', 'div', 'pf-total')}
    ${pfx(f, 'total.krw', 'div', 'pf-krw')}
    <div class="pf-lines">
      ${pfx(f, 'total.day', 'span', 'pf-chip')}
      <span class="pf-chip-wrap"><span class="muted">총 손익</span> ${pfx(f, 'total.pl', 'span')}</span>
    </div>
    ${accs.length ? `<div class="acc-row">${accs.map(([k, label]) => `<div class="acc"><span>${esc(label)}</span>${pfx(f, `acc.${k}`, 'b')}${pfx(f, `acc.${k}.day`, 'small')}</div>`).join('')}</div>` : ''}
    <p class="small muted pf-foot">${pf.total.missing ? `${pf.total.missing}종목은 가격을 몰라 산 값으로 셌어요. ` : ''}환율 ${fx ? `${fx.toLocaleString('en-US', { maximumFractionDigits: 2 })}원` : '없음'}${{ live: ' (실시간)', manual: ' (직접 입력)', briefing: ' (브리핑 기준)' }[fxSource] || ''}</p>
  </section>`;
}

function holdingRows(pf, names, earn = null) {
  const f = pfFields(pf);
  return `<ul class="hold-list">${pf.rows.map((r) => `
    <li class="hold ${r.stopState ? `st-${r.stopState}` : ''}" data-q="${esc(r.ticker)}">
      <a class="hold-main" href="#/chart/${encodeURIComponent(r.ticker)}">
        ${avatar(r.ticker)}
        <span class="hold-name"><b>${esc(nameOf(r.ticker, names))}</b><small>${esc(r.ticker)} · ${esc(accountName(r.account))} · ${r.qty.toLocaleString('en-US')}주 · 평단 ${usd(r.avg)}</small></span>
        <span class="hold-num">${pfx(f, `row.${r.id}.value`, 'b')}${pfx(f, `row.${r.id}.pl`, 'small')}</span>
      </a>
      <div class="hold-sub">
        ${pfx(f, `row.${r.id}.price`, 'span', 'hold-price')}
        ${pfx(f, `row.${r.id}.day`, 'span', 'hold-day')}
        <span class="hold-src">${r.noPrice ? '<span class="src src-off">가격 없음</span>' : srcBadge({ source: r.source, delay: r.delay, ts: r.ts })}</span>
        ${r.stop ? `<span class="stop-chip ${r.stopState || ''}" title="${esc(stopWhose(r))}">${icon(r.stopState ? 'alert' : 'shield')}손절 ${usd(r.stop)}${r.stopState === 'below' ? ' 아래' : r.stopState === 'near' ? ' 근처' : ''}<small>${esc(stopWhose(r, true))}</small></span>` : ''}
        ${earnChip(r.ticker, earn)}
        <a class="mini-btn" href="#/portfolio/edit/${esc(r.id)}" aria-label="${esc(r.ticker)} 고치기">고치기</a>
      </div>
      ${r.stop && r.stopFrom !== 'briefing' && Number.isFinite(r.atStop) ? `<p class="hold-stop small muted">손절가에 팔면 산 값 대비 <b class="${r.atStop >= 0 ? 'up' : 'down'}">${usdSigned(r.atStop)}</b>${r.briefStop ? ` · 브리핑 손절가 ${usd(r.briefStop)}` : ''}</p>` : ''}
    </li>`).join('')}</ul>`;
}

function glideCard(state, pf, d) {
  const plans = state.strategy.plans;
  if (!plans.length) {
    return card('분할매수 계획', `<div class="empty">${icon('layers')}<p>살 종목과 총액·회차를 정하면 회차마다 금액과 진행을 따라가요. 비서와 같이 세울 수도 있어요.</p><div class="btn-row"><a class="btn primary" href="#/plan/new">${icon('target')}계획 만들기</a><a class="btn" href="#/assistant">${icon('spark')}비서와 세우기</a></div></div>`, { icon: 'layers' });
  }
  return plans.map((p) => planGlide(p, state, pf, d, plans.length > 1)).join('')
    + `<div class="btn-row plan-add"><a class="btn" href="#/plan/new">${icon('target')}계획 더하기</a></div>`;
}

function planGlide(p, state, pf, d, many) {
  const g = glideStatus(p);
  const gate = d && d.regime && d.regime.gate;
  const s = !many && state.strategy.sgovTarget ? sgovWeight(pf, state.strategy.sgovTarget) : null;
  const dots = Array.from({ length: Math.min(p.rounds, 40) }, (_, i) => `<i class="${i < g.doneCount ? 'on' : i === g.doneCount ? 'next' : ''}"></i>`).join('');
  const rounds = p.done.slice().reverse().slice(0, 8).map((x, i) => `<li><span class="r-no">${p.done.length - i}회</span><span>${esc(x.date)}</span><b>${usd(x.amount, 0)}</b>${x.price ? `<small>@ ${usd(x.price)}</small>` : '<small></small>'}<button class="x-btn" type="button" data-del-round="${esc(x.id)}" aria-label="${p.done.length - i}회차 기록 지우기">${icon('trash')}</button></li>`).join('');
  const rules = [p.stop ? `손절 평단 −${p.stop}%` : '', p.tp ? `익절 검토 +${p.tp}%` : '', p.accel.length ? `${esc(p.ref)} 하락 시 앞당김` : ''].filter(Boolean).join(' · ');
  return card(`${p.ticker} 분할매수`, `
    <div class="glide-head"><b>${g.doneCount} / ${p.rounds}회차</b><span class="muted">${esc(p.every)} ${usd(g.perRound, 0)}씩</span><a class="mini-btn" href="#/plan/${encodeURIComponent(p.id)}">규칙 고치기</a></div>
    <div class="glide-bar"><span style="width:${g.pct.toFixed(1)}%"></span></div>
    <div class="glide-dots" aria-hidden="true">${dots}</div>
    <div class="kv-grid">
      <div><span>집행</span><b>${usd(g.doneAmount, 0)}</b></div>
      <div><span>남은 금액</span><b>${usd(g.remaining, 0)}</b></div>
      <div><span>오늘 게이트</span><b class="sig-text sig-${gate ? gate.signal : 'none'}">${esc(gate ? gate.label || GATE_NAME[gate.signal] : '—')}</b></div>
      ${s ? `<div><span>단기채 비중</span><b>${s.pct.toFixed(1)}% <small class="muted">목표 ${s.target}%</small></b></div>` : ''}
    </div>
    ${rules ? `<p class="small muted plan-rules">${icon('shield')}${rules}</p>` : ''}
    ${p.thesis ? `<details class="plan-thesis"><summary class="small">계획 메모</summary><p class="small">${esc(p.thesis).replace(/\n/g, '<br>')}</p></details>` : ''}
    <form class="round-form" data-form="round">
      <input type="hidden" name="plan" value="${esc(p.id)}">
      <label><span>날짜</span><input name="date" type="date" required></label>
      <label><span>금액($)</span><input name="amount" inputmode="decimal" value="${g.perRound ? g.perRound.toFixed(0) : ''}" required></label>
      <label><span>체결가</span><input name="price" inputmode="decimal" placeholder="선택"></label>
      <button class="btn primary" type="submit">${icon('check')}${g.nextNo}회차 기록</button>
    </form>
    ${rounds ? `<ul class="rounds">${rounds}</ul>` : ''}`, { icon: 'layers', sub: '분할 매수 진행' });
}

// 계획 한 개 만들기·고치기
export function renderPlanForm(plan, { names = {}, tickers = [] } = {}) {
  const p = plan || { id: '', ticker: '', budget: '', rounds: '', every: '매주', ref: 'QQQ', accel: [], stop: '', tp: '', thesis: '' };
  const accel = [0, 1, 2].map((i) => p.accel[i] || { dd: '', extra: '' });
  return `<a class="back-link" href="#/portfolio">${icon('back')}포트폴리오</a>
    <h1 class="sec-title">${icon('layers')}${plan ? `${esc(p.ticker)} 계획 고치기` : '분할매수 계획 만들기'}</h1>
    <form class="form" data-form="plan">
      <input type="hidden" name="id" value="${esc(p.id)}">
      ${card('무엇을 얼마나', `
        <label><span>종목(티커)</span><input name="ticker" value="${esc(p.ticker)}" placeholder="예: VOO" autocapitalize="characters" autocomplete="off" list="plan-tickers" required></label>
        <datalist id="plan-tickers">${tickers.map((t) => `<option value="${esc(t)}">${esc(nameOf(t, names))}</option>`).join('')}</datalist>
        <div class="form-2">
          <label><span>총액($)</span><input name="budget" inputmode="decimal" value="${p.budget || ''}" placeholder="예: 10000" required></label>
          <label><span>회차</span><input name="rounds" inputmode="numeric" value="${p.rounds || ''}" placeholder="예: 10" required></label>
        </div>
        <label><span>주기</span><input name="every" value="${esc(p.every)}" placeholder="매주"></label>`, { icon: 'target' })}
      ${card('내 규칙', `
        <div class="form-2">
          <label><span>손절(평단 대비 −%) <small>비우면 공통 설정</small></span><input name="stop" inputmode="decimal" value="${p.stop || ''}" placeholder="예: 10"></label>
          <label><span>익절 검토(평단 대비 +%) <small>비우면 안 씀</small></span><input name="tp" inputmode="decimal" value="${p.tp || ''}" placeholder="예: 30"></label>
        </div>
        <fieldset class="accel"><legend>기준 종목이 고점 대비 내리면 앞당겨 사기</legend>
          <label><span>기준 종목 <small>QQQ는 브리핑 고점, 다른 종목은 기업 지표의 52주 고점</small></span><input name="ref" value="${esc(p.ref)}" autocapitalize="characters" placeholder="QQQ"></label>
          ${accel.map((a, i) => { const ex = EXAMPLE_ACCEL[i]; return `<div class="form-2"><label><span>하락(%)</span><input name="dd${i}" inputmode="decimal" value="${a.dd}"${ex ? ` placeholder="예: ${ex.dd}"` : ''}></label><label><span>추가 회차</span><input name="extra${i}" inputmode="numeric" value="${a.extra}"${ex ? ` placeholder="예: ${ex.extra}"` : ''}></label></div>`; }).join('')}
        </fieldset>
        <label><span>계획 메모 <small>왜 사는지, 언제 멈출지</small></span><textarea name="thesis" rows="4" placeholder="예: 3년 이상 둘 생각. 실적이 두 분기 연속 꺾이면 멈추고 다시 보기.">${esc(p.thesis)}</textarea></label>`, { icon: 'shield' })}
      <p class="form-err small" role="alert" hidden></p>
      <div class="sticky-save"><button class="btn primary wide" type="submit">${icon('check')}계획 저장</button></div>
    </form>
    ${plan ? `<div class="btn-row"><button class="btn danger" type="button" data-del-plan="${esc(p.id)}">${icon('trash')}이 계획 지우기</button></div>` : ''}`;
}

export function readPlanForm(fd) {
  const g = (k) => (fd.get(k) ?? '').toString();
  const accel = [0, 1, 2].map((i) => ({ dd: Number(g(`dd${i}`)), extra: Number(g(`extra${i}`)) })).filter((a) => a.dd > 0 && a.extra > 0);
  return { id: g('id') || undefined, ticker: g('ticker'), budget: g('budget'), rounds: g('rounds'), every: g('every') || '매주', ref: g('ref') || 'QQQ', accel, stop: g('stop'), tp: g('tp'), thesis: g('thesis') };
}

function toolsCard() {
  return card('가져오기 · 백업', `
    <form class="import-form" data-form="import">
      <label><span>계좌</span><select name="account">${ACCOUNTS.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
      <label class="file-btn"><input name="file" type="file" accept=".pdf,application/pdf,.csv,.tsv,.txt,text/csv"><span>${icon('upload')}증권사 파일 고르기</span></label>
      <label class="check"><input name="replace" type="checkbox"><span>CSV: 이 계좌 보유 목록을 파일로 바꾸기</span></label>
    </form>
    <p class="small muted">토스증권 앱의 거래내역서 PDF(원화+달러)를 고르면 매매 기록으로 보유 수량·평단을 다시 계산해요. '티커·수량·평단' 열이 있는 CSV도 읽어요. 삼성증권 파일은 아직이에요.</p>
    <div class="btn-row">
      <button class="btn" type="button" data-backup="export">${icon('download')}기기 백업 받기</button>
      <label class="btn file-btn"><input type="file" accept=".json,application/json" data-backup="import">${icon('upload')}백업 되살리기</label>
    </div>
    <p class="small muted">${icon('lock')}파일은 이 기기 안에서만 읽어요. 보유 종목과 기록은 이 기기에만 저장되고, 공개 리포나 사이트로 올라가지 않아요. 백업 파일에는 API 키가 빠져요.</p>`, { icon: 'download', id: 'import' });
}

const signed = (n) => `${n >= 0 ? '+' : '−'}${usd(Math.abs(n))}`;
const md = (iso) => (iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '');

// 거래내역서 미리보기: 무엇이 바뀌는지 보여 주고, 모르는 티커·기간 전 평단만 물어본다
export function renderImportPreview(plan, statement, { names = {}, brokerName = '토스증권' } = {}) {
  const { summary } = plan;
  const pos = summary.positions.slice().sort((a, b) => (b.qty > 0) - (a.qty > 0) || b.trades - a.trades);
  const rows = pos.map((p) => {
    const tk = p.ticker;
    const head = tk ? `${avatar(tk)}<span class="ip-name"><b>${esc(tk)}</b><small>${esc(nameOf(tk, names) !== tk ? nameOf(tk, names) : p.name)}</small></span>`
      : `<span class="ip-name"><b>${esc(p.name || p.isin)}</b><small>${esc(p.isin)}</small></span>`;
    const hold = p.qty > 0 ? `보유 <b>${p.qty}주</b> · 평단 <b>${usd(p.avg)}</b>${p.estimated ? ' <span class="badge-est">어림</span>' : ''}` : '<span class="muted">이 기간에 다 팔았어요</span>';
    const pnl = `<small class="muted">매매 ${p.trades}건 · 실현 <span class="${p.realized >= 0 ? 'up' : 'down'}">${signed(p.realized)}</span> · 수수료·세금 ${usd(p.fees)}</small>`;
    const askTicker = tk ? '' : `<label class="ip-ask"><span>이 종목의 티커</span><input name="t:${esc(p.isin)}" placeholder="예: QQQ" autocapitalize="characters" autocomplete="off"></label>`;
    const askPrior = p.estimated || p.sells.some((x) => x.guess) ? `<label class="ip-ask"><span>${md(p.firstDate)} 전부터 있던 ${p.pre}주의 평단($) <small>모르면 비워 두세요. 첫 거래가로 어림하고, 더 앞 기간의 거래내역서를 올리면 맞춰져요</small></span><input name="p:${esc(p.isin)}" inputmode="decimal" placeholder="예: 52.10"></label>` : '';
    return `<li class="ip-row"><div class="ip-top">${head}</div><div class="ip-hold">${hold}</div>${pnl}${askTicker}${askPrior}</li>`;
  }).join('');
  const cash = summary.cash && summary.cash.usd ? ` · 달러 예수금 ${usd(summary.cash.usd.amount)}` : '';
  const per = statement.period ? `${md(statement.period.from)}~${md(statement.period.to)}` : '';
  const dup = statement.trades.length - summary.added;
  return `<section class="card import-preview" id="import-preview">
    <h2 class="card-title"><span class="title-ic">${icon('upload')}</span><span class="title-text">${esc(brokerName)} 거래내역 가져오기</span></h2>
    <p class="ip-sum">${esc(per)} 매매 ${statement.trades.length}건${dup > 0 ? ` (이미 있던 ${dup}건 제외)` : ''}${esc(cash)}</p>
    <form class="form" data-form="import-apply">
      <ul class="ip-list">${rows || '<li class="empty">이 기간에 주식 매매가 없어요.</li>'}</ul>
      ${summary.krwTrades ? `<p class="small muted">${icon('info')}국내 주식 매매 ${summary.krwTrades}건은 아직 계산하지 않아요.</p>` : ''}
      <p class="small muted">${icon('info')}파일에 거래가 없는 종목은 지금 목록 그대로 둬요. 평단은 수수료를 뺀 체결가 기준이에요.</p>
      <div class="btn-row"><button class="btn primary" type="submit">${icon('check')}보유 목록에 반영</button><button class="btn" type="button" data-import-cancel>취소</button></div>
    </form>
    <p class="small muted">${icon('lock')}파일은 이 기기 안에서만 읽었고 어디에도 보내지 않았어요.</p>
  </section>`;
}

// 미리보기 폼 → {tickers, prior}
export function readImportForm(fd) {
  const tickers = {};
  const prior = {};
  for (const [k, v] of fd.entries()) {
    const val = String(v).trim();
    if (!val) continue;
    if (k.startsWith('t:')) tickers[k.slice(2)] = val;
    if (k.startsWith('p:')) prior[k.slice(2)] = Number(val.replace(/[,$\s]/g, ''));
  }
  return { tickers, prior };
}

export function renderPortfolio(d, { state, pf, todos = [], plan = null, risk = null, fx = 0, fxSource = '', demo = false, earn = null, earnWatch = [], tax = null, trend = null, trendBy = 'qqq' } = {}) {
  const names = namesFrom(d);
  const earnings = earnCard(earnWatch, earn, { hasKey: !!state.settings.finnhubKey, names });
  const demoBar = demo ? `<div class="notice">${icon('info')}<span>예시 보유 종목으로 보는 중이에요. 저장되지 않아요. <a href="./#/portfolio">내 데이터로 돌아가기</a></span></div>` : '';
  if (!pf.rows.length) {
    return `<h1 class="sec-title">${icon('wallet')}포트폴리오<a class="sec-act" href="#/settings" aria-label="설정">${icon('gear')}</a></h1>
      ${demoBar}
      ${card('', `<div class="empty pf-empty">${icon('wallet')}<p><b>보유 종목을 넣어 볼까요?</b></p><p class="small muted">종목·수량·평단만 넣으면 실시간 가격으로 평가금액과 오늘 손익을 계산해요.</p>
        <div class="btn-row"><a class="btn primary" href="#/portfolio/add">${icon('plus')}종목 넣기</a><a class="btn" href="?demo=1#/portfolio">${icon('spark')}예시로 보기</a></div>
        <p class="small muted">토스증권을 쓰면 아래에서 거래내역서 PDF를 골라 한 번에 넣을 수 있어요.</p></div>`)}
      ${toolsCard()}
      ${tax && tax.hasTrades ? taxCard(tax, { names }) : ''}
      ${trend && trend.days.length ? trendCard(trend, { by: trendBy }) : ''}
      ${card('오늘 할 일', todoList(todos), { icon: 'bolt', sub: d ? `${fmtDate(d.date, d.weekday)} 브리핑` : '' })}
      ${earnings}
      ${glideCard(state, pf, d)}`;
  }
  return `<h1 class="sec-title">${icon('wallet')}포트폴리오<a class="sec-act" href="#/settings" aria-label="설정">${icon('gear')}</a></h1>
    ${demoBar}
    ${summary(pf, fx, fxSource)}
    ${plan ? planCard(plan, { todos: todos.filter((t) => t.key !== 'gate' && t.key !== 'glide') }) : card('오늘 할 일', todoList(todos), { icon: 'bolt', sub: d ? `${fmtDate(d.date, d.weekday)} 브리핑` : '' })}
    ${trendCard(trend, { by: trendBy })}
    ${riskCard(risk)}
    ${card('보유 종목', `${holdingRows(pf, names, earn)}<a class="btn wide" href="#/portfolio/add">${icon('plus')}종목 넣기</a>`, { icon: 'list', sub: '평가금액 큰 순' })}
    ${taxCard(tax, { names })}
    ${earnings}
    ${glideCard(state, pf, d)}
    ${toolsCard()}`;
}

export function renderHoldingForm(h = null, d = null, { myStopPct = 0, atrMult = 0, levels = {} } = {}) {
  const names = namesFrom(d);
  const isNew = !h;
  const v = h || { id: '', ticker: '', account: 'toss', qty: '', avg: '', stop: null };
  const tickers = d ? d.master_table.rows.map((r) => r.ticker) : [];
  return `<a class="back-link" href="#/portfolio">${icon('back')}포트폴리오</a>
    <section class="card">
      <h1 class="card-title"><span class="title-ic">${icon(isNew ? 'plus' : 'edit')}</span><span class="title-text">${isNew ? '종목 넣기' : `${esc(nameOf(v.ticker, names))} 고치기`}</span></h1>
      <form class="form" data-form="holding">
        <input type="hidden" name="id" value="${esc(v.id)}">
        <label><span>티커</span><input name="ticker" value="${esc(v.ticker)}" placeholder="예: AAPL" autocapitalize="characters" autocomplete="off" list="tickers" required></label>
        <datalist id="tickers">${[...tickers, 'SGOV'].map((t) => `<option value="${esc(t)}">${esc(nameOf(t, names))}</option>`).join('')}</datalist>
        <label><span>계좌</span><select name="account">${ACCOUNTS.map(([k, label]) => `<option value="${k}"${k === v.account ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>
        <div class="form-2">
          <label><span>수량(주)</span><input name="qty" inputmode="decimal" value="${esc(v.qty)}" required></label>
          <label><span>평단($)</span><input name="avg" inputmode="decimal" value="${esc(v.avg)}" required></label>
        </div>
        <label><span>내 손절가($) <small>${myStopPct > 0 ? `비우면 평단 −${myStopPct}%` : atrMult > 0 ? `비우면 종가 − ATR14×${atrMult}` : '비우면 브리핑 손절가'}</small></span><input name="stop" inputmode="decimal" value="${esc(v.stop || '')}"></label>
        ${stopHints(v, myStopPct, levels, atrMult)}
        <p class="form-err small" role="alert" hidden></p>
        <div class="btn-row">
          <button class="btn primary" type="submit">${icon('check')}저장</button>
          ${isNew ? '' : `<button class="btn danger" type="button" data-del-holding="${esc(v.id)}">${icon('trash')}지우기</button>`}
        </div>
      </form>
      <p class="small muted">${icon('lock')}이 기기에만 저장돼요.</p>
    </section>`;
}

// 손절가 고르기 도움: 평단 −n% 몇 가지와 브리핑 값. 누르면 칸에 채운다(평단을 바꾸면 다시 계산).
export function stopHints(v, myStopPct = 0, levels = {}, atrMult = 0) {
  const pcts = [...new Set([myStopPct, 5, 8, 10, 15].filter((x) => x > 0))].slice(0, 4);
  const lv = v.ticker && levels[v.ticker] ? levels[v.ticker] : null;
  const brief = lv ? lv.stop : null;
  const atrs = lv && lv.atr14 > 0 ? [...new Set([atrMult, 2, 3].filter((x) => x > 0))].slice(0, 2).map((k) => [k, atrStop(lv, k)]).filter(([, x]) => x) : [];
  const avg = Number(v.avg) || 0;
  const btn = (p) => `<button class="chip-btn" type="button" data-fill-stop-pct="${p}">평단 −${p}%<b data-stop-preview="${p}">${avg ? usd(avg * (1 - p / 100)) : ''}</b></button>`;
  return `<div class="stop-hints" data-stop-hints>
    ${pcts.map(btn).join('')}
    ${atrs.map(([k, x]) => `<button class="chip-btn" type="button" data-fill-stop="${x}">ATR×${k}<b>${usd(x)}</b></button>`).join('')}
    ${brief ? `<button class="chip-btn" type="button" data-fill-stop="${brief}">브리핑<b>${usd(brief)}</b></button>` : ''}
    <button class="chip-btn" type="button" data-fill-stop="">비우기</button>
  </div>
  <p class="small muted">브리핑 손절가는 시장 거래량(VAL) 기준이라 내 평단과 상관없어요. 내가 감당할 손실로 정하려면 평단 기준을, 종목 변동폭에 맞추려면 ATR 기준을 골라요.</p>`;
}

export function renderSettings(state, { status = {}, hasUnread = false } = {}) {
  const s = state.settings;
  const st = state.strategy;
  return `<a class="back-link" href="#/portfolio">${icon('back')}포트폴리오</a>
    <h1 class="sec-title">${icon('gear')}설정</h1>
    <form class="form" data-form="settings">
      ${card('실시간 시세', `
        <label><span>Finnhub API 키 <small>finnhub.io 무료 가입 후 대시보드에 보이는 키</small></span>
          <span class="key-row"><input name="finnhubKey" type="password" value="${esc(s.finnhubKey)}" autocomplete="off" spellcheck="false" placeholder="키를 붙여 넣기"><button class="mini-btn" type="button" data-reveal>보기</button></span></label>
        <label><span>중계 서버 주소 <small>선택 · 지수·환율 실시간용. 없어도 돼요</small></span>
          <input name="relayUrl" type="url" value="${esc(s.relayUrl)}" placeholder="https://pythia-relay.○○.workers.dev"></label>
        <label><span>환율(원) <small>중계 서버 없을 때</small></span><input name="usdkrw" inputmode="decimal" value="${s.usdkrw || ''}" placeholder="브리핑 값"></label>
        ${statusRow(status)}
        <p class="small muted">${icon('lock')}키는 이 기기에만 저장되고 Finnhub에만 보내요.</p>`, { icon: 'bolt' })}
      ${card('AI 비서', aiFields(s), { icon: 'spark', id: 'ai' })}
      ${card('손절 기준', `
        <div class="form-2">
          <label><span>평단 기준 손절(%) <small>비우면 안 씀</small></span><input name="myStopPct" inputmode="decimal" value="${s.myStopPct || ''}" placeholder="예: 8"></label>
          <label><span>ATR14 배수 <small>비우면 안 씀</small></span><input name="atrStopMult" inputmode="decimal" value="${s.atrStopMult || ''}" placeholder="예: 2"></label>
        </div>
        <label><span>손절선 근처(%)</span><input name="stopNearPct" inputmode="decimal" value="${s.stopNearPct}"></label>
        <p class="small muted">평단 기준에 8을 넣으면 평단 $100인 종목은 $92가 손절가예요. ATR14 배수에 2를 넣으면 브리핑 종가에서 하루 평균 변동폭(ATR14)의 2배 아래가 손절가예요(ATR14가 적힌 종목만). 순서는 종목마다 따로 적은 값 → 평단 기준 → ATR 기준 → 브리핑 손절가(VAL −3%)이고, SGOV 같은 단기채는 빼요.</p>`, { icon: 'shield', id: 'stops' })}
      ${card('분할매수 계획 · 현금', `
        ${st.plans.length ? `<ul class="plan-list">${st.plans.map((p) => `<li><a href="#/plan/${encodeURIComponent(p.id)}"><b>${esc(p.ticker)}</b><span class="muted">${usd(p.budget, 0)} · ${p.rounds}회 · ${esc(p.every)}</span>${icon('chev-r')}</a></li>`).join('')}</ul>` : '<p class="small muted">아직 계획이 없어요.</p>'}
        <div class="btn-row"><a class="btn" href="#/plan/new">${icon('target')}계획 만들기</a><a class="btn" href="#/assistant">${icon('spark')}비서와 세우기</a></div>
        <div class="form-2">
          <label><span>단기채 목표 비중(%) <small>SGOV 같은 현금성</small></span><input name="sgovTarget" inputmode="decimal" value="${st.sgovTarget || ''}" placeholder="예: 20"></label>
          <label><span>대기 현금($) <small>파일 예수금 말고</small></span><input name="extraCash" inputmode="decimal" value="${st.extraCash || ''}" placeholder="예: 3000"></label>
        </div>
        <p class="small muted">오늘 할 일의 현금 비중은 증권사 거래내역서의 예수금, 여기 적은 대기 현금, 단기채(SGOV·BIL 등)를 더해 계산해요.</p>`, { icon: 'layers', id: 'strategy' })}
      ${card('게이트별 오늘 할 일', `${['green', 'yellow', 'red'].map((k) => `
        <label><span><span class="sig sig-${k}"><i></i>${GATE_NAME[k]}</span></span><textarea name="gate_${k}" rows="2" placeholder="${esc(EXAMPLE_GATE_TODO[k])}">${esc(st.gateTodo[k])}</textarea></label>`).join('')}
        <label><span>브리핑 본문이 게이트보다 조심하라고 할 때</span><select name="conflictRule">${CONFLICT_RULES.map(([k, label]) => `<option value="${k}"${k === st.conflictRule ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`, { icon: 'shield', sub: '브리핑 게이트에 맞춰 보여줘요', id: 'gates' })}
      <p class="form-err small" role="alert" hidden></p>
      <div class="sticky-save"><button class="btn primary wide" type="submit">${icon('check')}설정 저장</button></div>
    </form>
    ${card('앱 정보', `<p class="small">Pythia의 브리핑과 할 일은 참고용 정보이고 투자 조언이 아니에요. 투자 판단과 책임은 본인에게 있어요.</p>
      <a class="btn" href="#/guide">${icon('info')}사용 안내 다시 보기</a>
      <p class="small muted app-ver">앱 버전 ${APP_VERSION} · <button class="link-btn" type="button" data-update-check>새 버전 확인</button></p>`, { icon: 'info' })}
    ${card('기기 데이터', `<p class="small muted">이 기기에 저장된 보유 종목·기록·설정을 모두 지워요.</p><button class="btn danger" type="button" data-reset>${icon('trash')}모두 지우기</button>
      ${hasUnread ? `<p class="small muted">전에 읽지 못한 기록을 이 기기에 따로 남겨 뒀어요. 파일로 받아 두면 되살릴 수 있는지 살펴볼 수 있어요. API 키는 빼고 담아요.</p><button class="btn" type="button" data-keep-file>${icon('download')}읽지 못한 기록 받기</button>` : ''}`, { icon: 'lock' })}`;
}

// 폼 값 → 저장할 값
export function readSettingsForm(fd) {
  const g = (k) => (fd.get(k) ?? '').toString();
  return {
    settings: {
      finnhubKey: g('finnhubKey'), relayUrl: g('relayUrl'), usdkrw: g('usdkrw'), stopNearPct: g('stopNearPct') || 3, myStopPct: g('myStopPct') || 0, atrStopMult: g('atrStopMult') || 0,
      ...(fd.get('aiProvider') !== null && fd.get('aiProvider') !== undefined ? readAiForm(fd) : {}),
    },
    strategy: {
      sgovTarget: g('sgovTarget'),
      extraCash: g('extraCash'),
      conflictRule: g('conflictRule') || 'show',
      gateTodo: { green: g('gate_green'), yellow: g('gate_yellow'), red: g('gate_red') },
    },
  };
}

export { krw };
