// 서비스 워커: 앱 껍데기는 미리 저장(오프라인에서도 열림), 브리핑 데이터는 네트워크 먼저.
const VERSION = 'v45';
const SHELL = `shell-${VERSION}`;
const DATA = `data-${VERSION}`;
const SHELL_FILES = [
  './', './index.html', './css/app.css', './manifest.webmanifest',
  './icons/mark-192.png', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png',
  './js/app.js', './js/codes.js', './js/fundamentals.js',
  './js/symbols.js', './js/browser.js', './js/format.js', './js/motion.js', './js/names.js',
  './js/store.js', './js/portfolio.js', './js/strategy.js', './js/importers.js', './js/demo.js', './js/pdftext.js', './js/trades.js',
  './js/live/hub.js', './js/live/sources.js', './js/live/markets.js', './js/live/paint.js',
  './js/render/parts.js', './js/render/home.js', './js/render/briefing.js', './js/render/stocks.js', './js/render/stock-detail.js',
  './js/render/live-parts.js', './js/render/chart.js', './js/render/portfolio.js',
  './js/render/guide.js',
  './js/render/today.js',
  './js/today.js',
  './js/update.js',
  './js/keep.js', './js/render/keep.js',
  './js/version.js', './js/risk.js', './js/signals.js', './js/render/signals.js', './js/checks.js', './js/render/checks.js', './js/morning.js', './js/render/morning.js', './js/night.js', './js/render/night.js', './js/earnings.js', './js/etf.js', './js/render/earnings.js', './js/tax.js', './js/render/tax.js', './js/trend.js', './js/render/trend.js',
  './js/ai/schema.js', './js/ai/providers.js', './js/ai/tools.js', './js/ai/harness.js', './js/ai/briefing.js', './js/ai/state.js', './js/ai/assistant.js', './js/render/assistant.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => ![SHELL, DATA].includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/data/')) {
    // 새 브리핑을 먼저 받고, 안 되면 저장해 둔 것
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(DATA).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
