// "오늘 할 일" 카드: 내 계좌 기준 행동 한 줄 + 근거 숫자 + 경고 + 나머지 할 일
import { esc, icon, plain } from '../format.js';
import { todoList } from './portfolio.js';

const LEVEL = {
  go: { icon: 'check', tag: '할 수 있어요' },
  hold: { icon: 'clock', tag: '정할 것' },
  stop: { icon: 'alert', tag: '쉬어요' },
  info: { icon: 'info', tag: '' },
  setup: { icon: 'gear', tag: '' },
};

function fact(f) {
  const inner = `<span class="pf-label">${esc(f.label)}</span>
    <b class="pf-val">${f.sig ? `<span class="sig sig-${esc(f.sig)}"><i></i></span>` : ''}${esc(f.value)}</b>
    ${f.note ? `<span class="pf-note">${esc(f.note)}</span>` : ''}
    ${f.src ? `<span class="pf-src">${esc(f.src)}</span>` : ''}`;
  return f.link ? `<a class="plan-fact" href="${esc(f.link)}">${inner}</a>` : `<div class="plan-fact">${inner}</div>`;
}

export function planCard(plan, { todos = [], limit = 3, title = '오늘 할 일' } = {}) {
  const m = LEVEL[plan.level] || LEVEL.info;
  const setupLink = plan.level === 'setup' || /설정에 넣으면/.test(plan.detail);
  return `<section class="card today-plan lv-${esc(plan.level)}" aria-label="${esc(title)}">
    <div class="plan-top"><span class="eyebrow">${icon('bolt')}${esc(title)} · 내 계좌 기준</span>${m.tag ? `<span class="plan-tag">${esc(m.tag)}</span>` : ''}</div>
    <div class="plan-head"><span class="plan-ic">${icon(m.icon)}</span><p class="plan-line">${esc(plain(plan.headline))}</p></div>
    ${plan.detail ? `<p class="plan-detail">${esc(plain(plan.detail))}</p>` : ''}
    ${plan.facts.length ? `<div class="plan-facts">${plan.facts.map(fact).join('')}</div>` : ''}
    ${plan.warnings.map((w) => `<p class="plan-warn">${icon('alert')}<span>${esc(plain(w.text))}${w.link ? ` <a href="${esc(w.link)}">${esc(w.linkText || '정하기')}</a>` : ''}</span></p>`).join('')}
    ${todos.length ? todoList(todos, { limit }) : ''}
    <p class="plan-foot">${plan.marketNote ? `${icon('clock')}${esc(plan.marketNote)} · ` : ''}내가 설정에 적은 규칙으로 계산해요. 투자 조언이 아니에요.${setupLink ? ` <a href="#/settings?to=strategy">설정하기</a>` : ''}</p>
  </section>`;
}
