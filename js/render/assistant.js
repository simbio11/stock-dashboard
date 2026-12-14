// 비서 화면: AI 연결, 오늘 내 계좌 브리핑(AI), 대화와 제안 카드
import { esc, icon, inline } from '../format.js';
import { card } from './parts.js';
import { usd } from '../portfolio.js';
import { PROVIDERS } from '../ai/providers.js';
import { ACTIONS } from '../ai/briefing.js';
import { TOOL_LABEL } from '../ai/harness.js';

export const STARTERS = [
  ['생각 중인 종목이 있어요', '관심 있는 종목이 있는데 같이 따져 보고 싶어요.'],
  ['내 계좌 점검', '지금 내 계좌를 점검해 주세요. 비중 쏠림이나 손절·익절 기준에 닿은 게 있는지 봐 주세요.'],
  ['분할매수 계획 세우기', '분할매수 계획을 같이 세우고 싶어요. 무엇부터 정하면 될까요?'],
  ['포트폴리오 짜기', '처음부터 포트폴리오를 같이 짜 보고 싶어요.'],
];

// 설정 화면·비서 화면이 같이 쓰는 입력칸
export function aiFields(s) {
  const p = PROVIDERS[s.aiProvider] || PROVIDERS.gemini;
  const claudeModels = PROVIDERS.claude.models;
  return `
    <label><span>AI 회사</span><select name="aiProvider" data-ai-provider>${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}"${k === s.aiProvider ? ' selected' : ''}>${esc(v.name)}${v.free ? ' · 무료 사용분 있음' : ' · 유료'}</option>`).join('')}</select></label>
    <label><span>API 키 <small><a href="${esc(p.keyUrl)}" target="_blank" rel="noopener noreferrer" data-ai-keylink>키 받는 곳</a></small></span>
      <span class="key-row"><input name="aiKey" type="password" value="${esc(s.aiKey)}" autocomplete="off" spellcheck="false" placeholder="키를 붙여 넣기"><button class="mini-btn" type="button" data-reveal>보기</button></span></label>
    <label><span>모델 <small>비우면 알맞은 걸 골라요</small></span><input name="aiModel" value="${esc(s.aiModel)}" list="ai-models" spellcheck="false" autocomplete="off" placeholder="${s.aiProvider === 'claude' ? 'claude-opus-5-5' : '자동 (최신 Gemini Flash)'}">
      <datalist id="ai-models">${s.aiProvider === 'claude' ? claudeModels.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('') : ''}</datalist></label>
    <p class="small muted" data-ai-note>${esc(p.note)}</p>
    <p class="small muted">${icon('lock')}키는 이 기기에만 저장되고 백업 파일엔 빠져요. 비서에게 묻거나 브리핑을 만들 때 질문과 함께 보유 종목·계획·현금 같은 내 계좌 정보가 고른 AI 회사로 보내져요.</p>`;
}

export function readAiForm(fd) {
  const g = (k) => (fd.get(k) ?? '').toString();
  return { aiProvider: g('aiProvider') || 'gemini', aiKey: g('aiKey'), aiModel: g('aiModel') };
}

// AI 답 글: 빈 줄로 문단, "- " 줄은 목록
export function fmtAi(text) {
  return String(text || '').split(/\n{2,}/).map((block) => {
    const lines = block.split('\n');
    if (lines.every((l) => /^\s*([-•*]|\d+[.)])\s+/.test(l))) {
      const ordered = /^\s*\d/.test(lines[0]);
      const items = lines.map((l) => `<li>${inline(l.replace(/^\s*([-•*]|\d+[.)])\s+/, ''))}</li>`).join('');
      return ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`;
    }
    return `<p>${inline(block)}</p>`;
  }).join('');
}

function planProposal(p) {
  const x = p.data;
  const per = x.rounds ? x.budget / x.rounds : 0;
  const accel = x.accel.length ? `${esc(x.ref)}가 고점 대비 ${x.accel.map((a) => `−${a.dd}%면 ${a.extra}회분`).join(', ')} 앞당김` : '';
  return `<div class="ai-prop-head">${icon('target')}<b>${esc(x.ticker)} 분할매수 계획</b><span class="badge">제안</span></div>
    <dl class="ai-prop-grid">
      <div><dt>총액</dt><dd>${usd(x.budget, 0)}</dd></div>
      <div><dt>회차</dt><dd>${x.rounds}회 · ${esc(x.every)}</dd></div>
      <div><dt>회당</dt><dd>${usd(per, 0)}</dd></div>
      <div><dt>손절 · 익절</dt><dd>${x.stop ? `−${x.stop}%` : '공통'} · ${x.tp ? `+${x.tp}%` : '없음'}</dd></div>
    </dl>
    ${accel ? `<p class="small">${accel}</p>` : ''}
    ${x.thesis ? `<p class="small muted ai-thesis">${esc(x.thesis)}</p>` : ''}`;
}

function watchProposal(p) {
  return `<div class="ai-prop-head">${icon('star')}<b>관심 종목 ${p.data.tickers.map(esc).join(' · ')}</b><span class="badge">제안</span></div>
    ${p.data.reason ? `<p class="small muted">${esc(p.data.reason)}</p>` : ''}`;
}

export function proposalCard(p, { exists = false } = {}) {
  const body = p.kind === 'plan' ? planProposal(p) : watchProposal(p);
  const saveLabel = p.kind === 'plan' ? (exists ? '계획 고쳐 저장' : '계획 저장') : '관심 종목에 넣기';
  const foot = p.status === 'saved'
    ? `<p class="ai-prop-done">${icon('check')}${p.kind === 'plan' ? '저장했어요 · <a href="#/portfolio">포트폴리오에서 보기</a>' : '관심 종목에 넣었어요'}</p>`
    : p.status === 'dismissed' ? '<p class="small muted">안 하기로 했어요.</p>'
      : `<div class="btn-row"><button class="btn primary" type="button" data-ai-save="${esc(p.id)}">${icon('check')}${saveLabel}</button><button class="btn" type="button" data-ai-dismiss="${esc(p.id)}">안 할래요</button></div>`;
  return `<div class="ai-prop" data-pid="${esc(p.id)}">${body}${foot}</div>`;
}

function bubble(m, plans) {
  if (m.role === 'user') return `<li class="msg me"><div class="msg-b">${esc(m.text).replace(/\n/g, '<br>')}</div></li>`;
  const used = [...new Set(m.used || [])].map((n) => TOOL_LABEL[n]).filter(Boolean).map((t) => t.replace(/ 중$/, ''));
  const props = (m.proposals || []).map((p) => proposalCard(p, { exists: p.kind === 'plan' && plans.some((x) => x.id === p.data.id) })).join('');
  return `<li class="msg ai${m.error ? ' err' : ''}"><div class="msg-b">${fmtAi(m.text)}</div>${props}${used.length ? `<p class="msg-meta">${esc(used.join(' · '))}</p>` : ''}</li>`;
}

export function renderBrief(b, { busy = false } = {}) {
  const items = (b.items || []).map((it) => `<li class="ai-item"><span class="ai-item-h"><b>${esc(it.ticker)}</b><span class="ai-act act-${esc(it.action)}">${esc(ACTIONS[it.action] || it.action)}</span></span><span>${esc(it.view)}</span><small class="muted">${esc(it.reason)}</small></li>`).join('');
  const plans = (b.plans || []).map((p) => `<li><b>${esc(p.ticker)}</b> ${esc(p.note)}</li>`).join('');
  const lst = (arr) => `<ul class="ai-list">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  return `<p class="ai-headline">${esc(b.headline)}</p>
    <p class="small">${esc(b.market)}</p>
    ${items ? `<ul class="ai-items">${items}</ul>` : ''}
    ${plans ? `<h3 class="mini-h">분할매수 계획</h3><ul class="ai-list">${plans}</ul>` : ''}
    ${b.risks && b.risks.length ? `<h3 class="mini-h">걱정거리</h3>${lst(b.risks)}` : ''}
    ${b.todo && b.todo.length ? `<h3 class="mini-h">오늘 할 일</h3>${lst(b.todo)}` : ''}
    <div class="btn-row"><button class="btn" type="button" data-ai-brief${busy ? ' disabled' : ''}>${icon('history')}다시 만들기</button></div>`;
}

function briefCard({ brief, run, today, failed }) {
  let body;
  if (run.briefBusy) body = `<p class="ai-wait"><span class="dots"><i></i><i></i><i></i></span><span data-ai-status>${esc(run.status || '자료 모으는 중')}</span></p>`;
  else if (brief && brief.ok !== false) body = renderBrief(brief, { busy: run.busy });
  else {
    body = `<p class="small muted">보유 종목·분할매수 계획·관심 종목과 앱의 시장 브리핑을 같이 보고 오늘 내 계좌 기준으로 정리해요.</p>
      ${failed ? `<p class="small form-err">형식이 맞지 않아 정리하지 못했어요. 받은 글은 아래에 있어요.</p><details class="ai-raw"><summary>받은 글 보기</summary><div>${fmtAi(failed.raw)}</div></details>` : ''}
      <div class="btn-row"><button class="btn primary" type="button" data-ai-brief${run.busy ? ' disabled' : ''}>${icon('spark')}오늘 브리핑 만들기</button></div>`;
  }
  const sub = brief && brief.ok !== false ? `${today.slice(5).replace('-', '/')} · ${(PROVIDERS[brief.provider] || {}).short || ''}` : today.slice(5).replace('-', '/');
  return card('오늘 내 계좌 브리핑', body, { icon: 'sun', sub, id: 'ai-brief', cls: 'ai-brief' });
}

export function renderAssistant({ settings, ai, run, today, plans = [], demo = false }) {
  const p = PROVIDERS[settings.aiProvider] || PROVIDERS.gemini;
  const head = `<h1 class="sec-title">${icon('spark')}투자 비서</h1>`;
  if (!settings.aiKey) {
    return `${head}
      ${card('같이 고민하는 비서', `<ul class="ai-list">
        <li>생각 중인 종목을 같이 따져 보고, 목표·기간·손실 한도에 맞춰 분할매수 계획을 세워요.</li>
        <li>내 계좌·시세·지표·뉴스·앱 브리핑을 보고 매일 내 계좌 기준 브리핑을 만들어요.</li>
        <li>계획과 관심 종목은 제안 카드로 보여 주고, 내가 저장을 눌러야 들어가요.</li></ul>`, { icon: 'bulb' })}
      ${card('AI 연결', `<form class="form" data-form="ai-settings">${aiFields(settings)}
        <p class="form-err small" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">${icon('check')}연결하기</button></form>
        ${demo ? '<p class="small muted">예시 화면에서는 넣은 키가 이 화면을 닫으면 사라져요.</p>' : ''}`, { icon: 'lock', sub: `기본은 ${PROVIDERS.gemini.short}(무료 사용분)`, id: 'ai' })}`;
  }
  const failed = ai.briefs[today] && ai.briefs[today].ok === false ? ai.briefs[today] : null;
  const brief = failed ? null : ai.briefs[today] || null;
  const msgs = ai.history.map((m) => bubble(m, plans)).join('');
  const empty = !ai.history.length && !run.busy
    ? `<div class="ai-empty"><p class="small muted">무엇이든 물어보세요. 예를 들면:</p><div class="chips">${STARTERS.map(([l, q]) => `<button class="chip" type="button" data-ai-prompt="${esc(q)}">${esc(l)}</button>`).join('')}</div></div>` : '';
  const wait = run.busy ? `<li class="msg ai wait"><div class="msg-b"><span class="dots"><i></i><i></i><i></i></span><span data-ai-status>${esc(run.status || '생각하는 중')}</span></div></li>` : '';
  return `${head}
    <p class="small muted ai-who">${esc(p.short)}${settings.aiModel ? ` · ${esc(settings.aiModel)}` : ''} 연결됨 · <a href="#/settings?to=ai">바꾸기</a></p>
    ${briefCard({ brief, run, today, failed })}
    <section class="card ai-chat">
      ${empty}
      <ol class="msgs" aria-live="polite">${msgs}${wait}</ol>
      ${run.error ? `<p class="small form-err" role="alert">${esc(run.error)}</p>` : ''}
      <form class="ai-form" data-form="ai-chat">
        <textarea name="q" rows="2" maxlength="2000" placeholder="예: 엔비디아 지금 사도 될까? 1년, 2천 달러 생각 중" ${run.busy ? 'disabled' : ''}></textarea>
        <button class="btn primary send" type="submit" aria-label="보내기"${run.busy ? ' disabled' : ''}>${icon('up')}</button>
      </form>
      <div class="ai-foot"><span class="small muted">참고용이에요. 사고팔기는 직접 정해요.</span>${ai.history.length ? '<button class="link-btn small" type="button" data-ai-clear>대화 지우기</button>' : ''}</div>
    </section>`;
}
