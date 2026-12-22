// 미장 전 보고서(평일 밤 23:10 KST) 계산. 화면은 js/render/night.js.
// 보고서의 "전일 종가 대비"는 기준 종가가 하루 어긋날 수 있어, 같은 날 아침 브리핑 종목표의
// 종가(보고서 바로 전 거래일)로 앱이 다시 계산한다. 문서가 고쳐지면 표시는 저절로 사라진다.
import { lastSessionDate } from './live/markets.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const change = (price, base) => (num(price) && num(base) && base > 0 ? (price / base - 1) * 100 : null);
const OFF_PCT = 0.15; // 이만큼(%p) 넘게 다르면 보고서 값이 틀린 것으로 본다 (반올림·시세 끝자리 차이는 봐준다)
const MOVE_WORDS = '급등|급락|폭등|폭락|무너|강세|약세|갭업|갭다운|뒤처|치솟';

export const signed = (v) => (num(v) ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}%` : '—');
const tickerRe = (t) => `(?<![A-Z0-9])${t.replace(/[.\-]/g, '\\$&')}(?![A-Z0-9])`;
const hasTicker = (text, t) => new RegExp(tickerRe(t)).test(text);

// 틀린 등락률이 적힌 자리 뒤에 앱이 계산한 값을 붙인다. 숫자 없이 "MU 급락"처럼 말로만 적혔으면 문장 끝에.
export function annotate(text, off) {
  let out = String(text ?? '');
  const tail = [];
  for (const r of off) {
    if (!hasTicker(out, r.ticker)) continue;
    const fix = signed(r.calc);
    const doc = Math.abs(r.change_pct).toFixed(2).replace('.', '\\.');
    const re = new RegExp(`(?<![\\d.])[+\\-−]?${doc}%`);
    if (re.test(out)) out = out.replace(re, (m) => `${m} (앱 계산 ${fix})`);
    else if (new RegExp(`${tickerRe(r.ticker)}[^→,.]{0,30}(${MOVE_WORDS})`).test(out)) tail.push(`${r.ticker} ${fix}`);
  }
  return tail.length ? `${out} (앱 계산 ${tail.join(' · ')})` : out;
}

// n: data/night/날짜.json, d: 같은 날 아침 브리핑(없으면 null)
export function nightView(n, d = null) {
  const session = lastSessionDate(Date.parse(`${n.date}T08:00:00+09:00`)); // 보고서 바로 전 거래일
  const table = d && d.date === n.date ? d.master_table : null;
  const rows = table && (!table.price_date || table.price_date === session) ? table.rows : [];
  const base = new Map(rows.filter((r) => num(r.price)).map((r) => [r.ticker, r]));

  const premarket = n.premarket.rows.map((r) => {
    const b = base.get(r.ticker);
    const calc = b ? change(r.price, b.price) : null;
    const off = calc !== null && num(r.change_pct) && Math.abs(calc - r.change_pct) > OFF_PCT;
    const older = off && b ? change(r.price, b.prev_close) : null;
    return { ...r, calc, off, oldBase: older !== null && Math.abs(older - r.change_pct) <= OFF_PCT };
  });
  const off = premarket.filter((r) => r.off);
  const live = new Set(premarket.map((r) => r.ticker));
  // 레벨 보드의 '프리마켓' 칸이 직전 종가와 똑같으면 프리마켓 시세를 못 받은 줄이다
  const levels = n.levels.rows.map((r) => {
    const b = base.get(r.ticker);
    return { ...r, carried: Boolean(b) && num(r.price) && Math.abs(r.price - b.price) < 0.005 && !live.has(r.ticker) };
  });
  const fix = (t) => (t ? annotate(t, off) : t);
  const all = (list) => list.map(fix);
  const known = [...new Set([...levels, ...premarket].map((r) => r.ticker))];
  const topTickers = known.filter((t) => n.top && hasTicker(n.top, t));
  return {
    date: n.date,
    weekday: n.weekday,
    asOf: n.meta.as_of ? n.meta.as_of.replace(/^기준:\s*/, '').split(/\s*갱신:/)[0].trim() : '',
    session,
    hasBase: base.size > 0,
    action: { ...n.action, text: fix(n.action.text), notes: all(n.action.notes) },
    top: fix(n.top),
    topTickers,
    topCarried: levels.filter((r) => r.carried && topTickers.includes(r.ticker)).map((r) => r.ticker),
    futures: n.futures,
    premarket: { rows: premarket, notes: all(n.premarket.notes) },
    off,
    oldBase: off.length > 0 && off.every((r) => r.oldBase),
    levels: { rows: levels, notes: n.levels.notes, carried: levels.filter((r) => r.carried).length },
    strategy: { rows: n.strategy.rows.map((r) => ({ if: fix(r.if), then: fix(r.then), basis: fix(r.basis), invalid: fix(r.invalid) })), notes: all(n.strategy.notes) },
    scenarios: all(n.scenarios),
    risks: all(n.risks),
    schedule: n.schedule,
    korea: n.korea,
    report: n.report,
    pullback: n.pullback,
    closing: fix(n.closing),
  };
}

// 홈에 띄울지: 그날 밤 장이 끝난 뒤 다음 아침 브리핑이 나올 시각(09시)까지만, 더 새 브리핑이 없을 때.
export function nightPhase(date, latestDaily, now) {
  if (!date || (latestDaily && date < latestDaily)) return '';
  const next = Date.parse(`${date}T00:00:00+09:00`) + 86400000;
  if (now >= next + 9 * 3600000) return '';
  return now >= next + 6 * 3600000 ? 'over' : 'tonight';
}
