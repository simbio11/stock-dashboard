// 앱 진입점: 해시 주소(#/home, #/briefing/2026-12-11 …)에 따라 화면을 그린다.
import { renderHome } from './render/home.js';
import { renderDaily, renderWeekly } from './render/briefing.js';
import { renderStocks, applySearch } from './render/stocks.js';
import { renderStockDetail, historyOf } from './render/stock-detail.js';
import { renderChartList, renderChartDetail, chartSymbols } from './render/chart.js';
import { renderPortfolio, renderHoldingForm, renderSettings, accountLine, todoList, readSettingsForm, renderPlanForm } from './render/portfolio.js';
import { namesFrom } from './names.js';
import { createStore } from './store.js';
import { createHub, seedFromBriefing } from './live/hub.js';
import { computePortfolio, briefingLevels, usdKrw } from './portfolio.js';
import { todayTodos } from './strategy.js';
import { usMarket, lastSessionDate, briefSession } from './live/markets.js';
import { todayPlan } from './today.js';
import { riskSummary } from './risk.js';
import { scoreSignals, tickerSignals, archiveDays } from './signals.js';
import { renderSignals } from './render/signals.js';
import { briefingChecks, checksFor } from './checks.js';
import { planCard } from './render/today.js';
import { taxView } from './tax.js';
import { trendView, trendTickers } from './trend.js';
import { morningSummary } from './morning.js';
import { renderMorning, morningLink } from './render/morning.js';
import { nightView, nightPhase } from './night.js';
import { renderNight, nightEmpty, nightCard } from './render/night.js';
import { earnTickers } from './earnings.js';
import { earnSoon } from './render/earnings.js';
import { card } from './render/parts.js';
import { renderGuide, welcomeCard } from './render/guide.js';
import { loadFailCard } from './render/keep.js';
import { esc, icon } from './format.js';
import { edited } from './keep.js';
import { renderAssistant } from './render/assistant.js';
import { createAiStore } from './ai/state.js';
import { kstDay } from './ai/assistant.js';

const TABS = ['home', 'briefing', 'stocks', 'chart', 'portfolio', 'assistant'];
const cache = new Map();
const HISTORY_DAYS = 30; // 판정 흐름에 쓸 최근 브리핑 수
const SIGNAL_DAYS = 120; // 신호 채점에 쓸 최근 브리핑 수

export function parseRoute(hash) {
  const [path, query = ''] = String(hash || '').replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(query));
  const tab = parts[0] || 'home';
  if (tab === 'weekly') return { tab: 'briefing', kind: 'weekly', date: parts[1] || null, params };
  if (tab === 'night') return { tab: 'briefing', kind: 'night', date: parts[1] || null, params };
  if (tab === 'briefing') return { tab: 'briefing', kind: 'daily', date: parts[1] || null, params };
  if (tab === 'stock') return { tab: 'stocks', kind: 'detail', ticker: decodeURIComponent(parts[1] || '').toUpperCase(), date: params.d || null, params };
  if (tab === 'chart' && parts[1]) return { tab: 'chart', kind: 'detail', symbol: decodeURIComponent(parts[1]).toUpperCase(), date: null, params };
  if (tab === 'signals') return { tab: 'briefing', kind: 'signals', date: null, params };
  if (tab === 'morning') return { tab: 'home', kind: 'morning', date: null, params };
  if (tab === 'guide') return { tab: 'home', kind: 'guide', date: null, params };
  if (tab === 'assistant' || tab === 'ai') return { tab: 'assistant', date: null, params };
  if (tab === 'settings') return { tab: 'portfolio', kind: 'settings', date: null, params };
  if (tab === 'plan') return { tab: 'portfolio', kind: 'plan', id: parts[1] && parts[1] !== 'new' ? decodeURIComponent(parts[1]) : '', date: null, params };
  if (tab === 'portfolio' && parts[1] === 'add') return { tab: 'portfolio', kind: 'add', date: null, params };
  if (tab === 'portfolio' && parts[1] === 'edit') return { tab: 'portfolio', kind: 'edit', id: parts[2] || '', date: null, params };
  return { tab: TABS.includes(tab) ? tab : 'home', date: parts[1] || null, params };
}

export const SKELETON = `<div class="skeleton" aria-label="불러오는 중"><div class="sk sk-line"></div><div class="sk sk-card sk-tall"></div><div class="sk-row"><div class="sk sk-tile"></div><div class="sk sk-tile"></div><div class="sk sk-tile"></div></div><div class="sk sk-card"></div></div>`;

// 관심 종목 저장소. 브라우저에선 localStorage, 시험에선 메모리.
export function memoryPrefs(initial = []) {
  let favs = initial.slice();
  return {
    favs: () => favs.slice(),
    toggleFav: (t) => { favs = favs.includes(t) ? favs.filter((x) => x !== t) : [...favs, t]; return favs.includes(t); },
  };
}

// 보유 종목 + 시세 + 브리핑 → 포트폴리오 계산과 오늘 할 일
export function dayInfo(d, now = Date.now()) {
  return {
    open: usMarket(now) === 'open',
    live: lastSessionDate(now),
    brief: briefSession(d),
  };
}

export function liveContext({ d, state, quotes, now = Date.now(), highs = {} }) {
  const stopPctBy = Object.fromEntries((state.strategy.plans || []).filter((p) => p.stop > 0).map((p) => [p.ticker, p.stop]));
  const pf = computePortfolio(state.holdings, quotes, {
    levels: briefingLevels(d), nearPct: state.settings.stopNearPct, myStopPct: state.settings.myStopPct, atrMult: state.settings.atrStopMult, day: dayInfo(d, now), stopPctBy,
  });
  pf.rows.sort((a, b) => b.value - a.value);
  const fx = usdKrw(quotes, state.settings, d);
  const todos = todayTodos({ d, state, pf, quotes, highs });
  const plan = todayPlan({ d, state, pf, quotes, fx: fx.rate, now, highs });
  const risk = riskSummary(pf, d);
  return { pf, fx: fx.rate, fxSource: fx.source, todos, plan, risk };
}

export function createApp({
  fetchJson, root, onRendered = () => {}, prefs = memoryPrefs(), store = createStore(), hub = createHub(),
  demo = false, theme = () => 'light', now = () => Date.now(), highs = () => ({}), earn = () => ({}), hasUnread = () => false, ai = createAiStore(),
}) {
  let seeded = '';
  async function load(path) {
    if (!cache.has(path)) cache.set(path, fetchJson(path).catch((e) => { cache.delete(path); throw e; }));
    return cache.get(path);
  }
  async function latest() {
    const idx = await load('data/index.json');
    const d = idx.latest_daily ? await load(`data/briefing/${idx.latest_daily}.json`) : null;
    if (d && seeded !== d.date) { seedFromBriefing(hub, d, await prevOf(idx, d.date)); seeded = d.date; }
    return { idx, d };
  }
  // 날짜 바로 앞 브리핑 (가격이 갱신됐는지 보려고)
  async function prevOf(idx, date) {
    const ds = (idx.daily || []).map((x) => x.date).filter((x) => x < date).sort();
    return ds.length ? load(`data/briefing/${ds[ds.length - 1]}.json`).catch(() => null) : null;
  }
  // 9~11월 보관본의 가격·판정 (신호 채점용, 없으면 빈 목록)
  const oldDays = () => load('data/signal-archive.json').then(archiveDays).catch(() => []);
  // 실적 발표일: 브리핑이 모은 예상 기간 + 이 기기에서 받은 날짜
  async function earnBook() {
    const j = await load('data/earnings.json').catch(() => null);
    return { brief: (j && j.tickers) || {}, device: earn(), today: kstDay(now()) };
  }
  // 미장 전 보고서 + 같은 날 아침 브리핑(등락률 다시 계산용)
  async function nightOf(idx, date) {
    const n = await load(`data/night/${date}.json`);
    const has = (idx.daily || []).some((x) => x.date === date);
    return { view: nightView(n, has ? await load(`data/briefing/${date}.json`).catch(() => null) : null), hasDaily: has };
  }
  const ctx = (d) => liveContext({ d, state: store.get(), quotes: hub.snapshot(), now: now(), highs: highs() });

  async function view(route) {
    if (route.kind === 'guide') return renderGuide({ hasKey: !!store.get().settings.finnhubKey });
    // 기록을 읽지 못했으면, 빈 화면에서 새로 적지 않게 기록을 고치는 화면 대신 안내를 보여 준다
    const unread = store.loadError();
    if (unread && (route.tab === 'portfolio' || route.tab === 'assistant')) return loadFailCard(unread, { canKeep: store.canKeepUnread() });
    if (route.tab === 'assistant') {
      const st = store.get();
      return renderAssistant({ settings: st.settings, ai: ai.get(), run: ai.run, today: kstDay(now()), plans: st.strategy.plans, demo });
    }
    const { idx, d } = await latest();
    if (route.kind === 'morning') {
      const c = ctx(d);
      const t = now();
      const today = new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
      const checks = d ? briefingChecks(d, await prevOf(idx, d.date)) : [];
      const m = morningSummary({ d, pf: c.pf, plan: c.plan, risk: c.risk, checks, now: t, today });
      return renderMorning(m, { pf: c.pf, fx: c.fx, unread: !!unread });
    }
    if (route.tab === 'home') {
      const c = ctx(d);
      // 행동 한 줄(게이트+글라이드)은 카드 머리에, 손절선·SGOV 같은 나머지는 아래 목록에
      const todos = c.todos.filter((t) => t.key !== 'gate' && t.key !== 'glide' && t.level !== 'info');
      const st = store.get();
      const mine = !unread && (c.pf.rows.length || st.strategy.plans.length > 0 || demo);
      const extra = mine ? planCard(c.plan, { todos, limit: 3 }) : '';
      // 보유 종목이 없으면 계좌 줄 대신 첫 안내를 보여 준다
      const account = unread ? '' : !c.pf.rows.length && !demo ? welcomeCard() : accountLine(c.pf, c.fx);
      const t = now();
      const today = new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
      const weekly = idx.latest_weekly && d && idx.latest_weekly > d.date ? idx.latest_weekly : '';
      const checks = d ? briefingChecks(d, await prevOf(idx, d.date)) : [];
      const phase = nightPhase(idx.latest_night, d && d.date, t);
      const night = phase ? nightCard((await nightOf(idx, idx.latest_night).catch(() => ({}))).view, phase) : '';
      return renderHome(d, { account, extra, today, now: t, weekly, checks, morning: morningLink(), night, earnSoon: earnSoon(earnTickers(st, prefs.favs()), await earnBook()) });
    }
    if (route.tab === 'briefing') {
      if (route.kind === 'signals') {
        const dates = (idx.daily || []).map((x) => x.date).slice(0, SIGNAL_DAYS);
        const all = await Promise.all(dates.map((x) => load(`data/briefing/${x}.json`).catch(() => null)));
        return renderSignals(scoreSignals([...await oldDays(), ...all]), { period: route.params.p || 'all', first: route.params.first === '1' });
      }
      if (route.kind === 'night') {
        const date = route.date || idx.latest_night;
        if (!date) return nightEmpty(idx);
        const { view: v, hasDaily } = await nightOf(idx, date);
        return renderNight(v, idx, { hasDaily });
      }
      if (route.kind === 'weekly') {
        const date = route.date || idx.latest_weekly;
        if (!date) return '<p class="muted">주간 브리핑이 아직 없어요.</p>';
        return renderWeekly(await load(`data/weekly/${date}.json`), idx);
      }
      const date = route.date || idx.latest_daily;
      const day = await load(`data/briefing/${date}.json`);
      return renderDaily(day, idx, { checks: briefingChecks(day, await prevOf(idx, day.date)), openChecks: route.params.checks === '1' });
    }
    if (route.tab === 'stocks' && route.kind === 'detail') {
      const date = route.date || idx.latest_daily;
      const dd = date ? await load(`data/briefing/${date}.json`) : null;
      const dates = (idx.daily || []).map((x) => x.date).filter((x) => !date || x <= date).slice(0, HISTORY_DAYS);
      const past = await Promise.all(dates.map((x) => load(`data/briefing/${x}.json`).catch(() => null)));
      return renderStockDetail(dd, route.ticker, {
        history: historyOf(past, route.ticker), fav: prefs.favs().includes(route.ticker), date: route.date || '',
        quote: hub.snapshot()[route.ticker] || null,
        earn: route.date ? null : await earnBook(), hasKey: !!store.get().settings.finnhubKey,
        mine: ctx(d).pf.rows.filter((x) => x.ticker === route.ticker),
        scores: tickerSignals(scoreSignals([...(await oldDays()).filter((x) => !date || x.date <= date), ...past]), route.ticker),
        checks: dd ? checksFor(briefingChecks(dd, past.find((b) => b && b.date < dd.date) || null), route.ticker) : [],
      });
    }
    if (route.tab === 'stocks') {
      const date = route.date || idx.latest_daily;
      return renderStocks(date ? await load(`data/briefing/${date}.json`) : null, route.params.f || 'all', {
        sort: route.params.s || 'brief', favs: prefs.favs(), date: route.date || '', quotes: hub.snapshot(), earn: route.date ? null : await earnBook(),
      });
    }
    const state = store.get();
    if (route.tab === 'chart') {
      const opts = { quotes: hub.snapshot(), status: hub.status, settings: state.settings, holdings: state.holdings, favs: prefs.favs(), theme: theme() };
      if (route.kind === 'detail') {
        const row = ctx(d).pf.rows.find((r) => r.ticker === route.symbol);
        return renderChartDetail(d, route.symbol, { ...opts, stop: row ? row.stop : null });
      }
      return renderChartList(d, opts);
    }
    if (route.kind === 'settings') return renderSettings(state, { status: hub.status, hasUnread: hasUnread() });
    if (route.kind === 'plan') {
      const plan = route.id ? state.strategy.plans.find((x) => x.id === route.id) : null;
      if (route.id && !plan) return `<section class="card"><div class="empty">${icon('alert')}<p>그 계획을 찾지 못했어요.</p><a class="btn" href="#/portfolio">포트폴리오로</a></div></section>`;
      const tickers = [...new Set([...state.holdings.map((h) => h.ticker), ...prefs.favs(), ...(d && d.master_table ? d.master_table.rows.map((r) => r.ticker) : [])])];
      return renderPlanForm(plan, { names: namesFrom(d), tickers });
    }
    const formOpts = { myStopPct: state.settings.myStopPct, atrMult: state.settings.atrStopMult, levels: briefingLevels(d) };
    if (route.kind === 'add') return renderHoldingForm(null, d, formOpts);
    if (route.kind === 'edit') {
      const h = state.holdings.find((x) => x.id === route.id);
      return h ? renderHoldingForm(h, d, formOpts) : `<section class="card"><div class="empty">${icon('alert')}<p>그 종목을 찾지 못했어요.</p><a class="btn" href="#/portfolio">포트폴리오로</a></div></section>`;
    }
    const c = ctx(d);
    const tax = taxView(state, { year: Number(route.params.y) || 0, today: kstDay(now()), fx: c.fx });
    return renderPortfolio(d, { state, ...c, tax, trend: trendView(state.history), trendBy: route.params.v === 'value' ? 'value' : 'qqq', demo, earn: await earnBook(), earnWatch: earnTickers(state, prefs.favs()) });
  }

  async function render(hash) {
    const route = parseRoute(hash);
    const main = root.querySelector('#view');
    root.querySelectorAll('.tabbar a').forEach((a) => {
      a.classList.toggle('on', a.dataset.tab === route.tab);
      if (a.dataset.tab === route.tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    // 오래 걸리면 뼈대(스켈레톤)를 먼저 보여준다
    const slow = setTimeout(() => { main.innerHTML = SKELETON; }, 160);
    try {
      main.innerHTML = await view(route);
    } catch (e) {
      main.innerHTML = `<section class="card error"><div class="empty">${icon('alert')}<p>브리핑을 불러오지 못했어요.</p><p class="small muted">${esc(e.message)}</p><a class="btn" href="#/home">홈으로</a></div></section>`;
    } finally {
      clearTimeout(slow);
    }
    onRendered(main, route);
    return route;
  }

  return { render, parseRoute, prefs, store, hub, ai, latest, context: ctx, earnBook };
}

// 지금 화면과 보유 종목에 필요한 미국 종목 기호 (QQQ는 글라이드 앞당김 계산과 계좌 추이에 늘 필요)
export function wantedStocks(state, favs, domSymbols = []) {
  const plans = (state.strategy && state.strategy.plans) || [];
  return [...new Set([...chartSymbols({ holdings: state.holdings, favs }), 'QQQ', ...plans.flatMap((p) => [p.ticker, p.ref]), ...trendTickers(state.history), ...domSymbols])]
    .filter((s) => /^[A-Z][A-Z0-9.]{0,9}$/.test(s));
}

// 설정 폼 값을 저장소에 넣는다 (브라우저·시험 공용). was: 폼이 그려졌을 때의 값(고친 칸만 넣는다)
export function saveSettings(store, fd, was = null) {
  const v = readSettingsForm(fd);
  const w = was ? readSettingsForm(was) : { strategy: {} };
  const settings = edited(v.settings, w.settings);
  // AI 회사·키·모델은 한 벌이라, 하나라도 고쳤으면 같이 넣는다
  const ai = Object.fromEntries(['aiProvider', 'aiKey', 'aiModel'].filter((k) => k in v.settings).map((k) => [k, v.settings[k]]));
  store.setSettings(Object.keys(ai).some((k) => k in settings) ? { ...settings, ...ai } : settings);
  store.setStrategy({ ...edited(v.strategy, was && w.strategy), gateTodo: edited(v.strategy.gateTodo, w.strategy.gateTodo) });
}

// 브라우저에서만 실행
if (typeof window !== 'undefined' && document.querySelector('#view')) {
  const { start } = await import('./browser.js');
  start({ createApp, parseRoute, applySearch, wantedStocks, saveSettings });
}
