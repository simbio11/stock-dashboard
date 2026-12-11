// 앱 진입점: 해시 주소(#/home, #/briefing/2026-12-11 …)에 따라 화면을 그린다.
import { renderHome } from './render/home.js';
import { renderDaily, renderWeekly } from './render/briefing.js';
import { renderStocks, applySearch } from './render/stocks.js';
import { renderStockDetail, historyOf } from './render/stock-detail.js';
import { renderChart, renderPortfolio } from './render/placeholders.js';
import { esc, icon } from './format.js';

const TABS = ['home', 'briefing', 'stocks', 'chart', 'portfolio'];
const cache = new Map();
const HISTORY_DAYS = 30; // 판정 흐름에 쓸 최근 브리핑 수

export function parseRoute(hash) {
  const [path, query = ''] = String(hash || '').replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(query));
  const tab = parts[0] || 'home';
  if (tab === 'weekly') return { tab: 'briefing', kind: 'weekly', date: parts[1] || null, params };
  if (tab === 'briefing') return { tab: 'briefing', kind: 'daily', date: parts[1] || null, params };
  if (tab === 'stock') return { tab: 'stocks', kind: 'detail', ticker: decodeURIComponent(parts[1] || '').toUpperCase(), date: params.d || null, params };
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

export function createApp({ fetchJson, root, onRendered = () => {}, prefs = memoryPrefs() }) {
  async function load(path) {
    if (!cache.has(path)) cache.set(path, fetchJson(path).catch((e) => { cache.delete(path); throw e; }));
    return cache.get(path);
  }

  async function view(route) {
    const idx = await load('data/index.json');
    if (route.tab === 'home') {
      return renderHome(idx.latest_daily ? await load(`data/briefing/${idx.latest_daily}.json`) : null);
    }
    if (route.tab === 'briefing') {
      if (route.kind === 'weekly') {
        const date = route.date || idx.latest_weekly;
        if (!date) return '<p class="muted">주간 브리핑이 아직 없어요.</p>';
        return renderWeekly(await load(`data/weekly/${date}.json`), idx);
      }
      const date = route.date || idx.latest_daily;
      return renderDaily(await load(`data/briefing/${date}.json`), idx);
    }
    if (route.tab === 'stocks' && route.kind === 'detail') {
      const date = route.date || idx.latest_daily;
      const d = date ? await load(`data/briefing/${date}.json`) : null;
      const dates = (idx.daily || []).map((x) => x.date).filter((x) => !date || x <= date).slice(0, HISTORY_DAYS);
      const past = await Promise.all(dates.map((x) => load(`data/briefing/${x}.json`).catch(() => null)));
      return renderStockDetail(d, route.ticker, {
        history: historyOf(past, route.ticker), fav: prefs.favs().includes(route.ticker), date: route.date || '',
      });
    }
    if (route.tab === 'stocks') {
      const date = route.date || idx.latest_daily;
      return renderStocks(date ? await load(`data/briefing/${date}.json`) : null, route.params.f || 'all', {
        sort: route.params.s || 'brief', favs: prefs.favs(), date: route.date || '',
      });
    }
    if (route.tab === 'chart') return renderChart();
    return renderPortfolio();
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

  return { render, parseRoute, prefs };
}

// 브라우저에서만 실행
if (typeof window !== 'undefined' && document.querySelector('#view')) {
  const { afterRender, setupChrome } = await import('./motion.js');
  setupChrome(document);
  const FAV_KEY = 'favs';
  const readFavs = () => { try { return JSON.parse(localStorage.getItem(FAV_KEY)) || []; } catch (e) { return []; } };
  const prefs = {
    favs: readFavs,
    toggleFav: (t) => {
      const cur = readFavs();
      const next = cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t];
      try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch (e) { /* 저장 못 하면 이번만 */ }
      return next.includes(t);
    },
  };
  let searchText = '';
  const app = createApp({
    root: document,
    prefs,
    onRendered: (main, route) => {
      afterRender(main, route);
      const box = main.querySelector('.stock-search');
      if (box && searchText) { box.value = searchText; applySearch(main, searchText); }
    },
    fetchJson: async (path) => {
      const res = await fetch(new URL(path, document.baseURI), { cache: 'no-cache' });
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      return res.json();
    },
  });
  let lastKey = null;
  const go = ({ keepScroll = false } = {}) => {
    const r = parseRoute(location.hash);
    const key = r.kind === 'detail' ? `detail:${r.ticker}` : r.tab;
    const keep = keepScroll || (key === lastKey && key === 'stocks'); // 같은 목록에서 필터·정렬만 바꿀 땐 위치 유지
    if (key !== lastKey && key !== 'stocks') searchText = '';
    lastKey = key;
    return app.render(location.hash).then(() => { if (!keep) window.scrollTo(0, 0); });
  };
  // 별(관심 종목) 누르기, 검색, 정렬
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fav]');
    if (!b) return;
    e.preventDefault();
    const on = prefs.toggleFav(b.dataset.fav);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    if (parseRoute(location.hash).kind !== 'detail') go({ keepScroll: true });
  });
  document.addEventListener('input', (e) => {
    if (!e.target.matches('.stock-search')) return;
    searchText = e.target.value;
    applySearch(document.querySelector('#view'), searchText);
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches('.stock-sort')) location.hash = e.target.value;
  });
  window.addEventListener('hashchange', go);
  go();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}
