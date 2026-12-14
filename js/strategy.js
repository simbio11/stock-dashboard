// 전략 추적 (순수 계산): 내 분할매수 계획 회차, 단기채(SGOV 등) 비중, 위험 게이트별 오늘 할 일.
import { usd, usdSigned, stopWhose, CASH_LIKE } from './portfolio.js';

export const GATE_NAME = { green: '통과', yellow: '매수기회', red: '위험' };

export function glideStatus(qld) {
  if (!qld) return { set: false, perRound: 0, doneCount: 0, doneAmount: 0, remaining: 0, nextNo: 1, finished: false, pct: 0 };
  const perRound = qld.rounds > 0 ? qld.budget / qld.rounds : 0;
  const doneAmount = qld.done.reduce((a, x) => a + x.amount, 0);
  const doneCount = qld.done.length;
  return {
    set: qld.budget > 0 && qld.rounds > 0,
    perRound,
    doneCount,
    doneAmount,
    remaining: Math.max(0, qld.budget - doneAmount),
    nextNo: doneCount + 1,
    finished: qld.rounds > 0 && doneCount >= qld.rounds,
    pct: qld.budget ? Math.min(100, (doneAmount / qld.budget) * 100) : 0,
  };
}

// 브리핑 장세 ⑤ "QQQ $632.60 (52주고 $759.66)" → 고점 대비 하락률
export function qqqDrawdown(d, livePrice = null) {
  const it = d && d.regime && (d.regime.items || []).find((x) => x.no === 5);
  const m = it && String(it.text).match(/QQQ\s*\$?([\d,]+\.?\d*)\s*\(52주고\s*\$?([\d,]+\.?\d*)\)/);
  if (!m) return null;
  const high = Number(m[2].replace(/,/g, ''));
  const price = livePrice > 0 ? livePrice : Number(m[1].replace(/,/g, ''));
  if (!(high > 0 && price > 0)) return null;
  return { price, high, dd: ((high - price) / high) * 100, live: livePrice > 0, ref: 'QQQ' };
}

// 지금 앞에 둘 계획: 아직 안 끝난 첫 계획(없으면 첫 계획)
export function primaryPlan(st) {
  const plans = (st && st.plans) || [];
  return plans.find((p) => !glideStatus(p).finished) || plans[0] || null;
}

// 계획의 하락 기준 종목이 고점 대비 얼마나 내렸는지.
// QQQ는 브리핑 장세 줄(52주 고점)을, 다른 종목은 기업 지표로 받아 둔 52주 고점(highs)과 실시간 가격을 쓴다.
export function planDrawdown(plan, d, quotes = {}, highs = {}) {
  const ref = (plan && plan.ref) || 'QQQ';
  const q = quotes[ref];
  const live = q && q.source !== 'briefing' && q.price > 0 ? q.price : null;
  if (ref === 'QQQ') {
    const x = qqqDrawdown(d, live);
    if (x) return x;
  }
  const high = highs[ref];
  const price = live || (q && q.price > 0 ? q.price : null);
  if (!(high > 0 && price > 0)) return null;
  return { price, high, dd: Math.max(0, ((high - price) / high) * 100), live: !!live, ref };
}

// 하락 단계 규칙 중 지금 닿은 가장 깊은 것
export function accelHit(accel, dd) {
  if (!dd) return null;
  return accel.filter((a) => dd.dd >= a.dd).sort((a, b) => b.dd - a.dd)[0] || null;
}

export function sgovWeight(pf, target = 0) {
  const r = pf.rows.filter((x) => CASH_LIKE.has(x.ticker));
  const value = r.reduce((a, x) => a + x.value, 0);
  const total = pf.total.value;
  const p = total ? (value / total) * 100 : 0;
  return { value, pct: p, target, gap: target ? ((target - p) / 100) * total : 0, has: r.length > 0 };
}

const today = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); // 서울 날짜

// 오늘 할 일 목록. level: go(하기) · hold(조심) · stop(멈춤) · info(참고)
export function todayTodos({ d, state, pf, quotes = {}, highs = {} }) {
  const out = [];
  const st = state.strategy;
  const gate = d && d.regime && d.regime.gate ? d.regime.gate : null;
  const sig = gate ? gate.signal : null;
  if (gate) {
    out.push({
      key: 'gate',
      level: sig === 'red' ? 'stop' : sig === 'yellow' ? 'hold' : 'go',
      title: `위험 게이트 ${gate.label || GATE_NAME[sig] || ''}`,
      text: st.gateTodo[sig] || '게이트별로 내가 할 일을 설정에 적어 두면 여기 보여요.',
      sub: d.regime.action ? `브리핑: ${d.regime.action}` : '',
      ...(st.gateTodo[sig] ? {} : { link: '#/settings?to=gates' }),
    });
  }
  const plans = st.plans || [];
  if (!plans.length) {
    out.push({ key: 'glide', level: 'info', title: '분할매수 계획', text: '종목과 총액·회차를 정해 계획을 만들면 회차를 따라가요.', link: '#/plan/new' });
  }
  for (const p of plans) {
    const g = glideStatus(p);
    const key = plans.length > 1 ? `glide-${p.id}` : 'glide';
    if (g.finished) { out.push({ key, ticker: p.ticker, level: 'info', title: `${p.ticker} 분할매수`, text: `${p.rounds}회차를 모두 마쳤어요.` }); continue; }
    const did = p.done.some((x) => x.date === today());
    const dd = planDrawdown(p, d, quotes, highs);
    const hit = accelHit(p.accel, dd);
    const extra = hit && sig !== 'red' ? ` ${dd.ref}가 고점 대비 −${dd.dd.toFixed(1)}%라 ${hit.extra}회분 앞당김 기준(−${hit.dd}%)에 닿았어요.` : '';
    out.push({
      key,
      ticker: p.ticker,
      level: did ? 'info' : sig === 'red' ? 'stop' : sig === 'yellow' ? 'hold' : 'go',
      title: `${p.ticker} ${g.nextNo}/${p.rounds}회차`,
      text: did ? '오늘 회차를 기록했어요.'
        : sig === 'red' ? `이번 회차(${usd(g.perRound, 0)})는 쉬어요. 게이트가 위험이에요.`
          : `${p.every} ${usd(g.perRound, 0)}씩, 이번이 ${g.nextNo}회차예요.${extra}`,
      sub: dd ? `${dd.ref} 고점 대비 −${dd.dd.toFixed(1)}% (${dd.live ? '실시간' : '브리핑 기준'})` : '',
    });
  }
  if (st.sgovTarget > 0 && pf.total.value > 0) {
    const s = sgovWeight(pf, st.sgovTarget);
    const short = s.gap > 0;
    out.push({
      key: 'sgov',
      level: Math.abs(s.pct - s.target) < 2 ? 'info' : short && sig === 'red' ? 'stop' : 'hold',
      title: `단기채 비중 ${s.pct.toFixed(1)}%`,
      text: `목표 ${s.target}% 대비 ${short ? `${usd(s.gap, 0)} 부족` : `${usd(-s.gap, 0)} 많음`}`,
    });
  }
  for (const r of pf.rows) {
    // 브리핑 손절가는 시장 거래량 분포(VAL×0.97) 기준이라 내 평단과 상관없다. 이미 지나간 값이면 참고로만 보여 준다.
    const gapBelow = r.stop ? (((r.stop - r.price) / r.stop) * 100).toFixed(1) : '';
    const atStop = Number.isFinite(r.atStop) ? ` · 그 값에 팔면 ${usdSigned(r.atStop)}` : '';
    if (r.stopState === 'below' && r.stopFrom === 'briefing') out.push({ key: `stop-${r.id}`, ticker: r.ticker, level: 'hold', title: `${r.ticker} 브리핑 손절선 아래 ${gapBelow}%`, text: `브리핑 손절가 ${usd(r.stop)}는 시장 거래량 기준이라 내 평단과 무관해요. 설정에서 평단 기준 손절을 켜거나 이 종목 손절가를 정해 두면 그걸로 봐요.`, link: `#/portfolio/edit/${r.id}` });
    else if (r.stopState === 'below') out.push({ key: `stop-${r.id}`, ticker: r.ticker, level: 'stop', title: `${r.ticker} 내 손절선 아래 ${gapBelow}%`, text: `현재 ${usd(r.price)} · ${stopWhose(r)} ${usd(r.stop)}${atStop}`, link: `#/stock/${r.ticker}` });
    else if (r.stopState === 'near') out.push({ key: `stop-${r.id}`, ticker: r.ticker, level: 'hold', title: `${r.ticker} 손절선 근처`, text: `현재 ${usd(r.price)} · ${r.stopFrom === 'briefing' ? '브리핑 손절가(시장 거래량 기준)' : stopWhose(r)} ${usd(r.stop)}까지 ${(((r.price - r.stop) / r.stop) * 100).toFixed(1)}%${r.stopFrom === 'briefing' ? '' : atStop}` });
  }
  // 내 계획의 익절 규칙(평단 대비 +%)에 닿은 종목
  const tpBy = Object.fromEntries(plans.filter((p) => p.tp > 0).map((p) => [p.ticker, p.tp]));
  for (const r of pf.rows) {
    const tp = tpBy[r.ticker];
    if (tp && !r.noPrice && r.plPct >= tp) out.push({ key: `mytp-${r.id}`, ticker: r.ticker, level: 'go', title: `${r.ticker} 내 익절 기준 도달`, text: `평단 대비 +${r.plPct.toFixed(1)}%예요. 계획에 적은 익절 기준은 +${tp}%예요.`, link: `#/stock/${r.ticker}` });
  }
  // 브리핑 익절 신호(코스트 상단 VAH 도달)는 내가 가진 종목만 할 일로. 평단 기준이 아니라 시장 거래량 기준이다.
  const tpSig = Object.fromEntries(((d && d.signals) || []).filter((x) => x && x.kind === 'take_profit').map((x) => [x.ticker, x]));
  const seen = new Set();
  for (const r of pf.rows) {
    if (seen.has(r.ticker)) continue;
    const ts = tpSig[r.ticker];
    if (ts && r.action_type !== 'take_profit' && !r.noPrice) out.push({ key: `tps-${r.ticker}`, ticker: r.ticker, level: 'go', title: `${r.ticker} 익절 검토`, text: `브리핑이 코스트 상단${typeof ts.level === 'number' ? `(${ts.level_name || 'VAH'} ${usd(ts.level)})` : ''} 도달로 봐요. 시장 거래량 기준이라 내 평단(${typeof r.plPct === 'number' ? `${r.plPct >= 0 ? '+' : ''}${r.plPct.toFixed(1)}%` : '—'})과는 따로 판단해요.`, link: `#/stock/${r.ticker}` });
    seen.add(r.ticker);
    if (r.action_type === 'take_profit') out.push({ key: `tp-${r.ticker}`, ticker: r.ticker, level: 'go', title: `${r.ticker} 익절 검토`, text: '브리핑 마스터 테이블이 20% 분할 익절 구간으로 봐요.', link: `#/stock/${r.ticker}` });
    if (r.action_type === 'alert') out.push({ key: `al-${r.ticker}`, ticker: r.ticker, level: 'stop', title: `${r.ticker} VAL 이탈`, text: '브리핑이 이탈 경보를 냈어요. 손절 기준을 확인해요.', link: `#/stock/${r.ticker}` });
  }
  return out;
}
