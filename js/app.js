// 앱 진입점: 해시 주소(#/home, #/briefing/2026-12-11 …)에 따라 화면을 그린다.
import { renderHome } from './render/home.js';
import { renderDaily, renderWeekly } from './render/briefing.js';
import { renderStocks } from './render/stocks.js';
import { renderChart, renderPortfolio } from './render/placeholders.js';
import { esc } from './format.js';

const TABS = ['home', 'briefing', 'stocks', 'chart', 'portfolio'];
const cache = new Map();

export function parseRoute(hash) {
  const [path, query = ''] = String(hash || '').replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(query));
  const tab = parts[0] || 'home';
  if (tab === 'weekly') return { tab: 'briefing', kind: 'weekly', date: parts[1] || null, params };
  if (tab === 'briefing') return { tab: 'briefing', kind: 'daily', date: parts[1] || null, params };
  return { tab: TABS.includes(tab) ? tab : 'home', date: parts[1] || null, params };
}

export function createApp({ fetchJson, root }) {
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
    if (route.tab === 'stocks') {
      const date = route.date || idx.latest_daily;
      return renderStocks(date ? await load(`data/briefing/${date}.json`) : null, route.params.f || 'all');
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
    try {
      main.innerHTML = await view(route);
    } catch (e) {
      main.innerHTML = `<section class="card"><p>브리핑을 불러오지 못했어요.</p><p class="small muted">${esc(e.message)}</p></section>`;
    }
    return route;
  }

  return { render, parseRoute };
}

// 브라우저에서만 실행
if (typeof window !== 'undefined' && document.querySelector('#view')) {
  const app = createApp({
    root: document,
    fetchJson: async (path) => {
      const res = await fetch(new URL(path, document.baseURI), { cache: 'no-cache' });
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      return res.json();
    },
  });
  const go = () => app.render(location.hash).then(() => window.scrollTo(0, 0));
  window.addEventListener('hashchange', go);
  go();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}
