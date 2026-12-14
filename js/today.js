// 내 계좌 기준 "오늘 할 일" 한 줄 (순수 계산).
// 브리핑의 위험 게이트 + 내 분할매수 계획 회차 + 내 현금·단기채 비중을 합쳐 행동 하나로 정리한다.
// 판단 규칙은 사용자가 설정에 적은 것만 쓴다. 투자 조언이 아니라 내 규칙을 따라가는 도우미.
import { glideStatus, planDrawdown, primaryPlan, accelHit, GATE_NAME } from './strategy.js';
import { usd, stopWhose, CASH_LIKE } from './portfolio.js';
import { accountName } from './store.js';
import { usMarket, nextUsOpen, seoulWhen } from './live/markets.js';
import { actionCode } from './codes.js';

// 브리핑 본문 행동 글이 게이트보다 조심하라고 하는지 (예: "오늘은 신규·추격 모두 하지 말고")
const CAUTION = /하지\s*말|보류|멈춤|멈추|중단|쉬어|쉬기|쉬고|금지/;
export function briefCaution(d) {
  const sig = d && d.regime && d.regime.gate ? d.regime.gate.signal : null;
  // "추격 금지"는 분할 매수와 함께 쓰는 말이라 쉬라는 뜻으로 보지 않는다
  const text = String((d && d.regime && d.regime.action) || '').replace(/\(?\s*추격\s*(?:매수\s*)?(?:금지|하지\s*말[^)]*)\s*\)?/g, '').trim();
  if (!text || sig === 'red' || !CAUTION.test(text)) return null;
  // 경고가 붙은 문장만 꺼낸다
  const parts = text.split(/(?<=[.。])\s+|\s*⚠️\s*/).map((x) => x.trim()).filter(Boolean);
  return parts.find((x) => CAUTION.test(x)) || text;
}

const md = (iso) => (iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '');
const seoulToday = (now) => new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);

// 현금: 증권사 파일 예수금(달러 + 원화÷환율) + 직접 입력한 대기 현금. SGOV는 따로.
export function cashOf(state, fx = 0) {
  let amount = 0;
  let known = false;
  const from = [];
  let missingFx = false;
  for (const [acc, c] of Object.entries(state.cash || {})) {
    if (c.usd) { amount += c.usd.amount; known = true; from.push({ acc, date: c.usd.date }); }
    if (c.krw && c.krw.amount) {
      if (fx > 0) { amount += c.krw.amount / fx; known = true; from.push({ acc, date: c.krw.date }); } else missingFx = true;
    }
  }
  const extra = state.strategy.extraCash || 0;
  if (extra > 0) { amount += extra; known = true; }
  const dates = from.map((x) => x.date).filter(Boolean).sort();
  const accs = [...new Set(from.map((x) => accountName(x.acc)))];
  const note = [
    accs.length ? `${accs.join('·')} 예수금${dates.length ? ` ${md(dates[dates.length - 1])}` : ''}` : '',
    extra > 0 ? '직접 입력 현금' : '',
  ].filter(Boolean).join(' + ');
  return { amount, known, note, missingFx };
}

export function todayPlan({ d, state, pf, quotes = {}, fx = 0, now = Date.now(), highs = {} }) {
  const st = state.strategy;
  const gate = d && d.regime && d.regime.gate ? d.regime.gate : null;
  const sig = gate ? gate.signal : null;
  const p = primaryPlan(st);
  const g = glideStatus(p);
  const T = p ? p.ticker : '';
  const more = (st.plans || []).length > 1 ? ` 외 ${st.plans.length - 1}개 계획` : '';
  const caution = briefCaution(d);
  const facts = [];
  const warnings = [];

  // ── 현금·SGOV 비중 ──
  const cash = cashOf(state, fx);
  const sgov = pf.rows.filter((r) => CASH_LIKE.has(r.ticker)).reduce((a, r) => a + r.value, 0);
  const wait = cash.amount + sgov;
  const total = pf.total.value + cash.amount;
  if (cash.known || sgov > 0) {
    const label = cash.known && sgov > 0 ? '현금·단기채' : cash.known ? '현금' : '단기채';
    const rounds = g.set && g.perRound > 0 ? Math.floor(wait / g.perRound) : null;
    facts.push({
      key: 'cash', label,
      value: total > 0 ? `${((wait / total) * 100).toFixed(1)}%` : usd(wait, 0),
      note: [usd(wait, 0), rounds !== null ? `${rounds}회분` : '', cash.known ? '' : '현금 모름'].filter(Boolean).join(' · '),
      src: cash.note || '',
    });
  } else if (pf.rows.length) {
    facts.push({ key: 'cash', label: '현금', value: '모름', note: '설정에 현금을 적거나 토스 거래내역서를 올리면 계산해요', link: '#/settings?to=strategy' });
  }
  if (cash.missingFx) warnings.push({ key: 'fx', text: '원화 예수금은 환율을 몰라 빼고 계산했어요.' });

  // ── 게이트 ──
  if (gate) facts.push({ key: 'gate', label: '위험 게이트', value: gate.label || GATE_NAME[sig] || '—', sig, src: `${md(d.date)} 브리핑` });
  const ac = actionCode(d);
  if (ac) facts.push({ key: 'code', label: '오늘 행동 코드', value: ac.label, note: ac.code, sig, src: `${md(d.date)} 브리핑` });

  // ── 기준 종목(기본 QQQ) 고점 대비 ──
  const dd = planDrawdown(p || { ref: 'QQQ' }, d, quotes, highs);
  const hit = g.set ? accelHit(p.accel, dd) : null;
  if (dd) facts.push({ key: 'qqq', label: `${dd.ref} 고점 대비`, value: `−${dd.dd.toFixed(1)}%`, src: dd.live ? '실시간' : `${md(d.date)} 브리핑` });

  // ── 브리핑 본문과 게이트가 다를 때 ──
  let stance = sig === 'red' ? 'stop' : sig ? 'go' : 'none';
  let why = sig === 'red' ? '게이트가 위험이에요.' : '';
  if (caution) {
    if (st.conflictRule === 'pause') { stance = 'stop'; why = '브리핑 본문이 쉬라고 해서, 내 규칙대로 쉬어요.'; }
    else if (st.conflictRule === 'show') {
      stance = 'ask';
      warnings.push({ key: 'conflict', text: `게이트는 ${gate.label || GATE_NAME[sig]}인데 브리핑 본문은 "${caution}"라고 해요. 둘이 다를 때 무엇을 따를지 설정에서 정해 두면 한 줄로 정리해요.`, link: '#/settings?to=gates' });
    }
  }

  // ── 헤드라인 ──
  let level = 'info';
  let headline = '';
  let detail = '';
  const gateRule = sig && st.gateTodo[sig] ? st.gateTodo[sig] : '';
  if (!g.set) {
    if (!gate) { level = 'setup'; headline = '아직 오늘 브리핑이 없어요.'; }
    else {
      level = stance === 'stop' ? 'stop' : stance === 'ask' ? 'hold' : sig === 'yellow' ? 'hold' : 'go';
      headline = gateRule || `위험 게이트 ${gate.label || GATE_NAME[sig]}`;
      detail = gateRule ? '' : '분할매수 계획(종목·총액·회차)과 게이트별 할 일을 정해 두면 내 계좌 기준으로 정리해요.';
    }
  } else if (g.finished) {
    level = 'info';
    headline = `${T} 분할매수 ${p.rounds}회차를 모두 마쳤어요.`;
  } else {
    const last = p.done.map((x) => x.date).filter(Boolean).sort().pop();
    const extraN = hit && stance === 'go' ? hit.extra : 0;
    const amount = g.perRound * (1 + extraN);
    const round = `${T} ${g.nextNo}/${p.rounds}회차`;
    if (last === seoulToday(now)) {
      level = 'info'; headline = `오늘 ${T} ${g.doneCount}/${p.rounds}회차를 기록했어요.`;
    } else if (stance === 'stop') {
      level = 'stop'; headline = `오늘은 ${round}를 쉬어요.`; detail = why;
    } else if (stance === 'ask') {
      level = 'hold'; headline = `${round}(${usd(g.perRound, 0)}), 할지 정해야 해요.`;
    } else {
      level = 'go';
      headline = `${round} 분할매수 가능 · ${usd(amount, 0)}`;
      if (extraN) detail = `${dd.ref}가 고점 대비 −${dd.dd.toFixed(1)}%라 ${extraN}회분을 앞당기는 내 기준(−${hit.dd}%)에 닿았어요.`;
    }
    if (last && level !== 'info') facts.push({ key: 'last', label: '지난 회차', value: md(last), note: p.every });
    // 사려는 종목 자체가 손절선 근처·아래이거나 브리핑이 신규 보류로 보면 같이 알린다
    if (level === 'go' || level === 'hold') {
      const q = pf.rows.find((r) => r.ticker === T && r.stopState);
      const mr = d && d.master_table ? d.master_table.rows.find((r) => r.ticker === T) : null;
      const parts = [];
      if (q) {
        const gap = Math.abs((q.price - q.stop) / q.stop) * 100;
        const whose = stopWhose(q);
        parts.push(`${T}가 ${whose} ${usd(q.stop)} ${q.stopState === 'below' ? `아래(${gap.toFixed(1)}%)` : `근처(${gap.toFixed(1)}%)`}예요`);
      }
      if (mr && mr.action_type === 'alert') parts.push(`브리핑 종목표는 ${T}를 VAL 이탈·신규 보류로 봐요`);
      if (parts.length) warnings.push({ key: 'qld', text: `${parts.join('. ')}. 분할매수 규칙과 손절 기준이 부딪히니 회차 전에 확인해요.`, link: `#/stock/${encodeURIComponent(T)}`, linkText: `${T} 보기` });
    }
    if ((level === 'go' || level === 'hold') && (cash.known || sgov > 0) && wait < amount) {
      warnings.push({ key: 'short', text: `현금${sgov > 0 ? '·단기채' : ''}(${usd(wait, 0)})가 이번 회차 금액보다 적어요.` });
    }
  }
  if (gateRule && g.set && level !== 'info') detail = [detail, `내 게이트 규칙: ${gateRule}`].filter(Boolean).join(' ');

  // ── 미국 장 ──
  const mkt = usMarket(now);
  const open = mkt === 'open' ? null : nextUsOpen(now);
  const marketNote = mkt === 'open' ? '미국 정규장 중이에요.' : open ? `다음 미국 정규장: ${seoulWhen(open)}` : '';

  if (more && g.set) detail = [detail, `${more.trim()}은 아래 할 일에 있어요.`].filter(Boolean).join(' ');
  return { level, headline, detail, facts, warnings, marketNote, date: d ? d.date : null };
}
