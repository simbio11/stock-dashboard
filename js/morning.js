// 개선 6: 아침 한 화면 요약 (순수 계산). 아침에 꼭 볼 것만 골라 줄 단위로 만든다.
// 알림은 없다. 앱 안에서만 보여 준다.
import { plain } from './format.js';
import { usMarket, nextUsOpen, seoulWhen, US_MARKET_TEXT } from './live/markets.js';

const KEY_INDICATORS = [
  { name: 'S&P 500', match: /^S&P ?500$/ },
  { name: '나스닥', match: /^나스닥$/ },
  { name: 'VIX', match: /^VIX/ },
];

const evTime = (e) => (e.date && /^\d{1,2}:\d{2}$/.test(e.time || '') ? Date.parse(`${e.date}T${e.time.padStart(5, '0')}:00+09:00`) || 0 : 0);
// 일정 제목에서 마크업·이모지 국기·내부 파일 이름을 걷어 낸다
export const cleanTitle = (t) => plain(String(t || '').replace(/\s*\(`?[\w.-]+\.(json|py|csv|md)`?\)/g, ''))
  .replace(/[\u{1F1E6}-\u{1F1FF}]{2}\s*/gu, '').trim();
// 첫 문장만 (마침표·줄바꿈 기준)
const firstSentence = (s) => {
  const t = plain(s).replace(/\s+/g, ' ').trim();
  const m = t.match(/^.+?[.!?。](?=\s|$)/);
  return m ? m[0] : t;
};

// 다가오는 일정: 지금 이후, 중요도 높은 것 우선, 시간 순으로 최대 n개
export function upcomingEvents(sch, now, n = 3) {
  const evs = (sch && sch.events) || [];
  const future = evs.map((e) => ({ e, t: evTime(e) })).filter((x) => !x.t || x.t >= now);
  const pickFrom = future.filter((x) => (x.e.importance || 0) >= 2);
  const list = (pickFrom.length ? pickFrom : future).slice().sort((a, b) => (a.t || 0) - (b.t || 0)).slice(0, n);
  return list.map(({ e, t }) => ({ date: e.date || '', time: e.time || e.when || '', title: cleanTitle(e.title), importance: e.importance || 1, at: t }));
}

export function morningSummary({ d, pf = null, plan = null, risk = null, checks = [], now = Date.now(), today = '' }) {
  const state = usMarket(now);
  const next = nextUsOpen(now);
  const market = { state, text: US_MARKET_TEXT[state], next: next ? seoulWhen(next) : '' };
  if (!d) return { date: '', market, empty: true };

  const g = d.regime && d.regime.gate;
  const signals = [
    { kind: '체온계', signal: d.thermometer.signal, label: d.thermometer.label },
    ...(g ? [{ kind: '위험 게이트', signal: g.signal, label: g.label }] : []),
  ];
  const action = d.regime && d.regime.action ? firstSentence(d.regime.action) : '';

  // 조심할 것: 손절선 · 위험 쏠림 · 브리핑 점검을 한 줄씩
  const cautions = [];
  if (pf && pf.alerts.length) {
    const below = pf.alerts.filter((r) => r.stopState === 'below').map((r) => r.ticker);
    const near = pf.alerts.filter((r) => r.stopState === 'near').map((r) => r.ticker);
    const parts = [below.length ? `손절선 아래 ${below.join(', ')}` : '', near.length ? `손절선 근처 ${near.join(', ')}` : ''].filter(Boolean);
    cautions.push({ key: 'stop', text: parts.join(' · '), link: '#/portfolio' });
  }
  if (risk && risk.warnings && risk.warnings.length) {
    cautions.push({ key: 'risk', text: risk.warnings[0].text, link: '#/portfolio?to=risk', more: risk.warnings.length - 1 });
  }
  const warn = checks.filter((c) => c.level === 'warn');
  if (warn.length) cautions.push({ key: 'checks', text: `브리핑 안에 엇갈리거나 갱신 안 된 곳 ${warn.length}개`, link: `#/briefing/${d.date}?checks=1` });

  const indicators = KEY_INDICATORS.map((k) => {
    const it = (d.indicators || []).concat(d.indicators_extra || []).find((x) => k.match.test(x.name));
    return it ? { name: k.name, price: it.price, change: it.change, dir: it.dir } : null;
  }).filter(Boolean);

  return {
    date: d.date,
    weekday: d.weekday || '',
    stale: !!today && d.date < today,
    market,
    signals,
    action,
    hasAccount: !!(pf && pf.rows.length),
    plan: plan && plan.headline ? { level: plan.level, headline: plan.headline, warnings: plan.warnings.length } : null,
    cautions: cautions.slice(0, 3),
    events: upcomingEvents(d.schedule, now),
    indicators,
  };
}
