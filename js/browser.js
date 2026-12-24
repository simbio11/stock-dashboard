// 브라우저에서만 도는 부분: 저장소·시세 연결, 화면 이동, 버튼·폼 처리, 실시간 숫자 고치기.
import { afterRender, setupChrome } from './motion.js';
import { createStore, KEY, readBackup, recordSummary } from './store.js';
import { createHub } from './live/hub.js';
import { connectCoinbase, connectFinnhub, pollRelay } from './live/sources.js';
import { ALL_MARKETS, usClock } from './live/markets.js';
import { paintQuotes, paintPortfolio, paintStatus } from './live/paint.js';
import { importFile, readStatementPdf, browserInflate } from './importers.js';
import { planTradeImport } from './store.js';
import { renderImportPreview, readImportForm, readPlanForm } from './render/portfolio.js';
import { readTaxOther } from './render/tax.js';
import { trendCard, pointAt, pointOff } from './render/trend.js';
import { trendView } from './trend.js';
import { namesFrom, useSavedNames } from './names.js';
import { searchSymbols, readNames, saveName, normSymbol, NAMES_KEY } from './symbols.js';
import { symResults } from './render/stocks.js';
import { demoState, demoBroken } from './demo.js';
import { deviceStorage, readFavs, toggleFav, unreadFile, FAV_KEY } from './keep.js';
import { keepBar } from './render/keep.js';
import { watchUpdates } from './update.js';
import { loadFundamentals, demoFundamentals, hydrateFund, fundHighs } from './fundamentals.js';
import { deviceEarnings, earnTickers, loadEarnings, isFund } from './earnings.js';
import { paintEarnings } from './render/earnings.js';
import { createAiStore, AI_KEY } from './ai/state.js';
import { createAssistant } from './ai/assistant.js';
import { PROVIDERS } from './ai/providers.js';
import { readAiForm } from './render/assistant.js';

export function start({ createApp, parseRoute, applySearch, wantedStocks, saveSettings }) {
  setupChrome(document);
  const query = new URLSearchParams(location.search);
  const demo = query.get('demo') === '1';
  const device = deviceStorage(window);
  // 처음 여는 사람(이 기기에 저장된 데이터도, 안내를 본 기록도 없음)에겐 사용 안내부터 보여 준다
  const GUIDE_KEY = 'guideSeen';
  try {
    const fresh = !device.getItem(KEY) && !device.getItem(GUIDE_KEY);
    if (!demo && fresh && /^(#\/?(home)?)?$/.test(location.hash)) history.replaceState(null, '', '#/guide');
  } catch (e) { /* 저장소를 못 읽으면 그냥 홈 */ }
  // 예시 화면에 &fail=read·save 를 붙이면 읽기·저장이 안 될 때의 안내를 볼 수 있다(진짜 기록은 건드리지 않음)
  const broken = demoBroken(query.get('fail'));
  const store = !demo ? createStore(device) : broken ? createStore(broken) : createStore(null, demoState());
  const hub = createHub();
  const ai = createAiStore(demo ? null : device);
  const prefs = {
    favs: () => readFavs(device).value || [],
    toggleFav: (t) => toggleFav(device, t), // 못 읽었거나 저장이 안 되면 던진다
  };
  if (!demo) useSavedNames(readNames(device));
  const theme = () => {
    const t = document.documentElement.dataset.theme;
    if (t === 'light' || t === 'dark') return t;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  };

  // ---- 시세 연결 ----
  let conn = {};
  let linked = ''; // 지금 연결에 쓴 키와 주소
  const linkKey = () => { const s = store.get().settings; return `${s.finnhubKey} ${s.relayUrl}`; };
  const connect = () => {
    Object.values(conn).forEach((c) => c && c.close && c.close());
    const s = store.get().settings;
    linked = linkKey();
    conn = {
      coinbase: connectCoinbase(hub),
      finnhub: connectFinnhub(hub, { key: s.finnhubKey }),
      relay: pollRelay(hub, { url: s.relayUrl }),
    };
    subscribe();
  };
  const domSymbols = () => [...document.querySelectorAll('#view [data-q]')].map((el) => el.dataset.q);
  function subscribe() {
    const st = store.get();
    const stocks = wantedStocks(st, prefs.favs(), domSymbols());
    conn.finnhub.subscribe(stocks);
    // 지수·환율은 늘, 종목은 Finnhub 키가 없을 때만 중계 서버(지연)로 받는다
    conn.relay.setSymbols([...ALL_MARKETS.filter((m) => !m.sym.endsWith('-USD')).map((m) => m.sym), ...(st.settings.finnhubKey ? [] : stocks)]);
  }

  // ---- 기록 지키기 ---- 읽지 못한 것·저장하지 못한 것이 있으면 화면 위에 띠로 알리고, 풀리면 치운다
  const KEPT = [KEY, FAV_KEY, AI_KEY];
  const paintKeep = () => {
    const bar = document.querySelector('#keep-bar');
    if (!bar) return;
    const failed = [store.saveError(), ai.saveError()];
    bar.innerHTML = keepBar({
      // 자세한 안내 카드가 떠 있는 화면(포트폴리오 등)에선 띠를 겹쳐 보이지 않는다
      unread: main().querySelector('#load-fail') ? [] : [store.loadError() && 'record', !demo && readFavs(device).error && 'favs', ai.loadError() && 'ai'].filter(Boolean),
      unsaved: [failed[0] && 'record', failed[1] && 'ai'].filter(Boolean),
      full: failed.some((e) => e && e.name === 'QuotaExceededError'),
    });
    bar.hidden = !bar.innerHTML;
  };
  store.onChange(paintKeep);
  // 저장이 안 됐으면 "저장했어요" 대신 그 사실을 말한다
  const saved = (msg) => {
    if (store.saveError()) { toast('저장하지 못했어요. 화면 위 안내를 봐 주세요'); window.scrollTo(0, 0); } else toast(msg);
  };
  const download = (name, text) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = `${name}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ---- 화면 ----
  let searchText = '';
  // 브리핑 밖 종목 찾기 (치는 동안 잠깐 기다렸다가 한 번만)
  const symCache = new Map();
  let symTimer = null;
  let symSeq = 0;
  const findOutside = (wait = 300) => {
    clearTimeout(symTimer);
    const box = main() && main().querySelector('[data-sym-results]');
    if (!box) return;
    const q = searchText.trim();
    if (!q) { box.hidden = true; box.innerHTML = ''; return; }
    const seq = ++symSeq;
    symTimer = setTimeout(async () => {
      const inTable = new Set([...main().querySelectorAll('.stock[data-t]')].map((el) => el.dataset.t));
      const { d } = await app.latest();
      const res = await searchSymbols(q, { key: demo ? '' : store.get().settings.finnhubKey, fetchFn: (u) => fetch(u), extra: namesFrom(d), cache: symCache });
      if (seq !== symSeq || !box.isConnected) return;
      box.innerHTML = symResults(res, { favs: prefs.favs(), inTable, query: q });
      box.hidden = !box.innerHTML.trim();
    }, wait);
  };
  let app;
  const main = () => document.querySelector('#view');
  const repaintPortfolio = async () => {
    if (!main().querySelector('[data-pf]')) return;
    const { d } = await app.latest();
    const c = app.context(d);
    paintPortfolio(main(), c.pf, c.fx);
  };
  app = createApp({
    root: document,
    prefs,
    store,
    hub,
    demo,
    theme,
    highs: () => (demo ? {} : fundHighs(device)),
    earn: () => (demo ? {} : deviceEarnings(device)),
    hasUnread: () => !demo && !!unreadFile(device, KEPT),
    ai,
    onRendered: (el, route) => {
      afterRender(el, route);
      paintKeep();
      if (route.kind === 'guide') { try { device.setItem(GUIDE_KEY, '1'); } catch (e) { /* 다음에 또 보임 */ } }
      const box = el.querySelector('.stock-search');
      if (box && searchText) { box.value = searchText; applySearch(el, searchText); findOutside(0); }
      const date = el.querySelector('form[data-form="round"] input[name="date"]');
      if (date && !date.value) date.value = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      el.querySelectorAll('form[data-form]').forEach((f) => drawn.set(f, new FormData(f)));
      paintQuotes(el, hub);
      if (conn.finnhub) subscribe();
      hydrateFund(el, (t) => (demo ? Promise.resolve(demoFundamentals())
        : loadFundamentals(t, { key: store.get().settings.finnhubKey, fetchFn: (u) => fetch(u), storage: device })));
      refreshEarnings(route);
    },
    fetchJson: async (path) => {
      const res = await fetch(new URL(path, document.baseURI), { cache: 'no-cache' });
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      return res.json();
    },
  });

  // ---- 실적 발표일 ---- 보유·관심 종목(과 지금 보는 종목)만 하루 한 번 받아, 자리만 다시 채운다
  let earnBusy = false;
  let earnPause = 0;
  async function refreshEarnings(route) {
    const key = store.get().settings.finnhubKey;
    if (demo || !key || earnBusy || Date.now() < earnPause) return;
    const now = route && route.tab === 'stocks' && route.kind === 'detail' && /^[A-Z]/.test(route.ticker) && !isFund(route.ticker) ? [route.ticker] : [];
    earnBusy = true;
    try {
      const status = await loadEarnings([...new Set([...now, ...earnTickers(store.get(), prefs.favs())])], {
        key, fetchFn: (u) => fetch(u), storage: device,
        onUpdate: async () => { const { d } = await app.latest(); paintEarnings(main(), await app.earnBook(), { names: namesFrom(d) }); },
      });
      // 한도·키·연결 문제면 잠시 쉬고, 다 받았으면 바로 다음 화면에서 빠진 것만 본다
      if (status !== 'ok') earnPause = Date.now() + (status === 'badkey' ? 3600e3 : 120e3);
    } finally { earnBusy = false; }
  }

  // ---- 투자 비서 ----
  const onAssistant = () => parseRoute(location.hash).tab === 'assistant';
  const assistant = createAssistant({
    app, store, ai, prefs, storage: demo ? null : device,
    onChange: (what) => {
      if (what === 'end') paintKeep();
      if (!onAssistant()) { if (what === 'end') toast(ai.run.error || '비서가 답했어요'); return; }
      if (what === 'status') { const el = main().querySelector('[data-ai-status]'); if (el) el.textContent = ai.run.status; return; }
      go({ keepScroll: true }).then(() => {
        const last = main().querySelector('.msgs > li:last-child');
        if (last && what !== 'start') last.scrollIntoView({ block: 'start', behavior: 'smooth' });
        else if (last) last.scrollIntoView({ block: 'end', behavior: 'smooth' });
      });
    },
  });

  // ---- 계좌 추이 ---- 시세가 자리 잡으면 끝난 정규장 하루치를 남긴다. 바뀐 것이 없으면 저장하지 않는다
  const recordNow = () => {
    if (demo) return;
    const was = store.get();
    if (!store.recordDay(hub.snapshot())) return;
    if (shown.record === was) shown.record = store.get(); // 내가 남긴 것을 '다른 창에서 바꾼 것'으로 보지 않게
    const old = main().querySelector('#trend');
    if (!old) return;
    const { v } = parseRoute(location.hash).params;
    const box = document.createElement('div');
    box.innerHTML = trendCard(trendView(store.get().history), { by: v === 'value' ? 'value' : 'qqq' });
    old.replaceWith(box.firstElementChild);
  };
  let recTimer = null;
  const recordSoon = () => {
    if (recTimer) return;
    recTimer = setTimeout(() => { recTimer = null; recordNow(); }, 5000);
    if (recTimer.unref) recTimer.unref(); // 시험(Node)이 기다리지 않게
  };
  store.onChange(recordSoon); // 시세가 멈춰 있어도 방금 고친 수량이 그날 기록에 들어가게

  // 시세가 들어오면 한 화면 그리기마다 한 번만 숫자를 고친다
  let pending = new Set();
  let scheduled = false;
  hub.on((sym) => {
    if (sym) pending.add(sym);
    recordSoon();
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const changed = pending;
      pending = new Set();
      paintQuotes(main(), hub, changed.size ? changed : null);
      paintStatus(main(), hub.status);
      repaintPortfolio();
    });
  });

  // ---- 다른 창 따라가기 ---- 설치한 앱과 크롬 탭을 같이 열어 두면, 다른 창이 저장한 것을 읽어 와 화면도 맞춘다
  const drawn = new WeakMap(); // 폼 → 그려졌을 때의 값
  const cells = (fd) => JSON.stringify([...fd]);
  const typing = () => !!document.getElementById('import-preview')
    || [...main().querySelectorAll('form[data-form]')].some((f) => drawn.has(f) && cells(new FormData(f)) !== cells(drawn.get(f)));
  const clock = () => JSON.stringify(usClock());
  const onScreen = () => ({ record: store.get(), favs: String(prefs.favs()), ai: onAssistant() && ai.get(), clock: clock() });
  let shown = {}; // 마지막으로 그린 것
  const catchUp = () => {
    store.refresh();
    ai.refresh();
    useSavedNames(readNames(device));
    if (linkKey() !== linked) { earnPause = 0; connect(); }
    const now = onScreen();
    const changed = Object.keys(now).filter((k) => now[k] !== shown[k]);
    if (!changed.length) return;
    // 적던 글이 있으면 다시 그리지 않는다. 저장하면 다른 창의 것과 합쳐진다.
    if (typing()) { if (String(changed) !== 'clock') toast('다른 창에서 바꾼 것이 있어요. 적던 것을 저장하면 같이 보여요'); } else go({ keepScroll: true });
  };
  // 켜 둔 채로 장이 열리거나 끝나면, 장 시간을 적은 화면을 다시 그린다
  const tick = setInterval(() => {
    if (document.visibilityState === 'visible' && clock() !== shown.clock && main().querySelector('.mkt-line, .today-plan, .morning') && !typing()) go({ keepScroll: true });
  }, 60000);
  if (tick.unref) tick.unref(); // 시험(Node)이 이 시계 때문에 안 끝나지 않게

  let lastKey = null;
  const go = ({ keepScroll = false } = {}) => {
    shown = onScreen();
    const r = parseRoute(location.hash);
    const key = r.kind === 'detail' ? `detail:${r.ticker || r.symbol}` : `${r.tab}:${r.kind || ''}`;
    const keep = keepScroll || (key === lastKey && key === 'stocks:');
    if (key !== lastKey && key !== 'stocks:') searchText = '';
    lastKey = key;
    return app.render(location.hash).then(() => {
      if (!keep) window.scrollTo(0, 0);
      if (r.params.to) document.getElementById(r.params.to)?.scrollIntoView();
    });
  };
  const toast = (msg) => {
    let t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = msg;
    t.classList.remove('show');
    void t.offsetWidth;
    t.classList.add('show');
  };
  // 거래내역서 미리보기 (적용 전까지 아무것도 저장하지 않는다)
  let pendingImport = null;
  const showImportPreview = async (statement) => {
    pendingImport = statement;
    const plan = planTradeImport(store.get(), statement.account, statement);
    const { d } = await app.latest();
    const old = document.getElementById('import-preview');
    if (old) old.remove();
    const box = document.createElement('div');
    box.innerHTML = renderImportPreview(plan, statement, { names: namesFrom(d), brokerName: statement.brokerName });
    const el = box.firstElementChild;
    const anchor = main().querySelector('.sec-title');
    if (anchor) anchor.after(el); else main().prepend(el);
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const formError = (form, msg) => {
    const p = form.querySelector('.form-err');
    if (p) { p.textContent = msg; p.hidden = false; } else toast(msg);
  };

  // 기록을 통째로 바꾼 뒤 (백업 되살리기·빈 기록으로 시작)
  const unreadFate = () => (store.canKeepUnread() ? '읽지 못한 기록은 이 기기에 따로 남겨 둘게요.' : '읽지 못한 기록은 되돌릴 수 없어요.');
  const replaceRecord = (change, msg) => {
    try { change(); } catch (err) { toast(err.message); go({ keepScroll: true }); return; }
    saved(msg);
    connect();
    go({ keepScroll: true });
  };

  // ---- 버튼 ----
  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add-sym]');
    if (add) {
      e.preventDefault();
      const sym = normSymbol(add.dataset.addSym);
      if (!sym) return;
      try { if (!prefs.favs().includes(sym)) prefs.toggleFav(sym); } catch (err) { toast(err.message); return; }
      if (!demo) useSavedNames(saveName(device, sym, add.dataset.name));
      toast(`${sym}을(를) 관심 종목에 넣었어요`);
      go({ keepScroll: true });
      return;
    }
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      e.preventDefault();
      let on;
      try { on = prefs.toggleFav(fav.dataset.fav); } catch (err) { toast(err.message); return; }
      paintKeep();
      fav.classList.toggle('on', on);
      fav.setAttribute('aria-pressed', String(on));
      if (parseRoute(location.hash).kind !== 'detail') go({ keepScroll: true });
      return;
    }
    // 종목 고치기: 손절가 도움 버튼
    const fill = e.target.closest('[data-fill-stop],[data-fill-stop-pct]');
    if (fill) {
      const form = fill.closest('form');
      const avg = Number(String(form.elements.avg.value).replace(/[,$\s]/g, ''));
      const v = fill.hasAttribute('data-fill-stop-pct') ? (avg > 0 ? (avg * (1 - Number(fill.dataset.fillStopPct) / 100)).toFixed(2) : '') : fill.dataset.fillStop;
      if (fill.hasAttribute('data-fill-stop-pct') && !(avg > 0)) { formError(form, '평단을 먼저 넣어 주세요.'); return; }
      form.elements.stop.value = v;
      return;
    }
    const a = e.target.closest('[data-ai-save],[data-ai-dismiss],[data-ai-brief],[data-ai-clear],[data-ai-prompt]');
    if (a) {
      if (a.dataset.aiSave) {
        try {
          const p = assistant.save(a.dataset.aiSave);
          if (p) (p.kind === 'plan' ? saved : toast)(p.kind === 'plan' ? `${p.data.ticker} 계획을 저장했어요` : '관심 종목에 넣었어요');
          if (p && p.kind === 'plan') connect();
        } catch (err) { toast(err.message); }
        go({ keepScroll: true });
      } else if (a.dataset.aiDismiss) {
        assistant.dismiss(a.dataset.aiDismiss);
        go({ keepScroll: true });
      } else if (a.hasAttribute('data-ai-brief')) {
        assistant.brief();
      } else if (a.hasAttribute('data-ai-clear')) {
        if (!confirm('비서와 나눈 대화를 지울까요? 저장한 계획은 그대로예요.')) return;
        ai.clear();
        if (store.saveError()) store.retrySave(); // 자리가 생겼으면 못 한 저장부터
        go({ keepScroll: true });
      } else if (a.dataset.aiPrompt) {
        const box = main().querySelector('form[data-form="ai-chat"] textarea');
        if (box) { box.value = a.dataset.aiPrompt; box.focus(); }
      }
      return;
    }
    const t = e.target.closest('[data-del-holding],[data-del-round],[data-del-plan],[data-backup="export"],[data-reset],[data-import-cancel],[data-reveal],[data-keep-reload],[data-keep-retry],[data-keep-blank],[data-keep-file]');
    if (!t) return;
    if (t.dataset.delHolding) {
      if (!confirm('이 종목을 지울까요?')) return;
      store.removeHolding(t.dataset.delHolding);
      saved('지웠어요');
      location.hash = '#/portfolio';
    } else if (t.dataset.delPlan) {
      if (!confirm('이 계획과 회차 기록을 지울까요?')) return;
      store.removePlan(t.dataset.delPlan);
      saved('지웠어요');
      location.hash = '#/portfolio';
    } else if (t.dataset.delRound) {
      if (!confirm('이 회차 기록을 지울까요?')) return;
      store.removeRound(t.dataset.delRound);
      saved('지웠어요');
      go({ keepScroll: true });
    } else if (t.dataset.backup === 'export') {
      download('pythia-backup', store.exportJson());
    } else if (t.hasAttribute('data-keep-file')) {
      download('pythia-unread', unreadFile(device, KEPT));
    } else if (t.hasAttribute('data-keep-reload')) {
      location.reload();
    } else if (t.hasAttribute('data-keep-retry')) {
      if (store.saveError()) store.retrySave();
      if (ai.saveError()) ai.retrySave();
      paintKeep();
      toast(store.saveError() || ai.saveError() ? '아직 저장하지 못했어요' : '저장했어요');
    } else if (t.hasAttribute('data-keep-blank')) {
      if (!confirm(`빈 기록으로 시작할까요? ${unreadFate()}`)) return;
      replaceRecord(() => store.reset(), '빈 기록으로 시작했어요');
    } else if (t.hasAttribute('data-reset')) {
      if (!confirm('이 기기에 저장된 보유 종목·기록·설정을 모두 지울까요?')) return;
      store.reset();
      connect();
      saved('모두 지웠어요');
      location.hash = '#/portfolio';
    } else if (t.hasAttribute('data-import-cancel')) {
      pendingImport = null;
      const el = document.getElementById('import-preview');
      if (el) el.remove();
    } else if (t.hasAttribute('data-reveal')) {
      const input = t.parentElement.querySelector('input');
      input.type = input.type === 'password' ? 'text' : 'password';
      t.textContent = input.type === 'password' ? '보기' : '숨기기';
    }
  });

  // ---- 폼 ----
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    const fd = new FormData(form);
    const was = drawn.get(form) || null; // 고친 칸만 저장하려고 견준다
    try {
      if (form.dataset.form === 'holding') {
        const read = (f) => ({ id: f.get('id') || undefined, ticker: f.get('ticker'), account: f.get('account'), qty: f.get('qty'), avg: f.get('avg'), stop: f.get('stop') });
        store.upsertHolding(read(fd), was && read(was));
        saved('저장했어요');
        location.hash = '#/portfolio';
      } else if (form.dataset.form === 'settings') {
        const before = store.get().settings;
        saveSettings(store, fd, was);
        const after = store.get().settings;
        if (before.finnhubKey !== after.finnhubKey || before.relayUrl !== after.relayUrl) { earnPause = 0; connect(); }
        saved('설정을 저장했어요');
        go({ keepScroll: true });
      } else if (form.dataset.form === 'import-apply') {
        if (!pendingImport) throw new Error('파일을 다시 골라 주세요.');
        const r = store.applyTradeImport(pendingImport.account, pendingImport, readImportForm(fd));
        pendingImport = null;
        const held = r.positions.filter((p) => p.ticker && p.qty > 0).length;
        saved(`매매 ${r.added}건을 반영했어요 · 보유 ${held}종목`);
        go({ keepScroll: false });
      } else if (form.dataset.form === 'ai-settings') {
        const v = readAiForm(fd);
        if (!v.aiKey.trim()) throw new Error('API 키를 넣어 주세요.');
        store.setSettings(v);
        saved('비서를 연결했어요');
        go({ keepScroll: false });
      } else if (form.dataset.form === 'ai-chat') {
        const q = String(fd.get('q') || '').trim();
        if (!q) return;
        assistant.ask(q);
      } else if (form.dataset.form === 'plan') {
        const p = store.upsertPlan(readPlanForm(fd), was && readPlanForm(was));
        saved(`${p.ticker} 계획을 저장했어요`);
        connect();
        location.hash = '#/portfolio';
      } else if (form.dataset.form === 'tax-other') {
        const { year, amount } = readTaxOther(fd);
        store.setTaxOther(year, amount);
        saved(amount === '' ? '지웠어요' : '저장했어요');
        go({ keepScroll: true });
      } else if (form.dataset.form === 'round') {
        store.addRound({ date: fd.get('date'), amount: fd.get('amount'), price: fd.get('price') }, fd.get('plan') || '');
        saved('회차를 기록했어요');
        go({ keepScroll: true });
      }
    } catch (err) {
      formError(form, err.message);
    }
  });

  document.addEventListener('change', async (e) => {
    if (e.target.matches('.stock-sort')) { location.hash = e.target.value; return; }
    if (e.target.matches('[data-ai-provider]')) {
      const p = PROVIDERS[e.target.value] || PROVIDERS.gemini;
      const form = e.target.form;
      const link = form.querySelector('[data-ai-keylink]');
      if (link) link.href = p.keyUrl;
      const note = form.querySelector('[data-ai-note]');
      if (note) note.textContent = p.note;
      const model = form.elements.aiModel;
      if (model) { model.value = ''; model.placeholder = e.target.value === 'claude' ? 'claude-opus-5-5' : '자동 (최신 Gemini Flash)'; }
      const dl = form.querySelector('#ai-models');
      if (dl) dl.innerHTML = (p.models || []).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
      return;
    }
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      if (e.target.closest('form[data-form="import"]') && (/\.pdf$/i.test(file.name) || file.type === 'application/pdf')) {
        const statement = await readStatementPdf(new Uint8Array(await file.arrayBuffer()), browserInflate);
        showImportPreview(statement);
        return;
      }
      const text = await file.text();
      if (e.target.matches('[data-backup="import"]')) {
        const has = `백업 파일: ${recordSummary(readBackup(text))}`;
        if (!confirm(store.loadError() ? `읽지 못한 기록 대신 이 백업으로 시작할까요? ${unreadFate()}\n\n${has}`
          : `백업 파일로 이 기기 데이터를 바꿀까요?\n\n${has}\n지금 기기: ${recordSummary(store.get())}`)) return;
        replaceRecord(() => store.importJson(text), '백업을 되살렸어요');
        return;
      } else if (e.target.closest('form[data-form="import"]')) {
        const form = e.target.closest('form');
        const account = form.account.value;
        const list = importFile(text, account);
        store.mergeHoldings(list, { replaceAccount: form.replace.checked ? account : '' });
        saved(`${list.length}종목을 가져왔어요`);
      } else return;
      go({ keepScroll: true });
    } catch (err) {
      toast(err.message);
    } finally {
      e.target.value = '';
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.target.matches('[data-trend]')) {
      e.preventDefault();
      pointAt(e.target, { step: e.key === 'ArrowLeft' ? -1 : 1 });
      return;
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.matches('form[data-form="ai-chat"] textarea')) {
      e.preventDefault();
      e.target.form.requestSubmit();
    }
  });

  document.addEventListener('input', (e) => {
    // 평단을 바꾸면 손절가 도움 버튼의 값도 바꾼다
    if (e.target.name === 'avg' && e.target.closest('form[data-form="holding"]')) {
      const avg = Number(String(e.target.value).replace(/[,$\s]/g, ''));
      e.target.form.querySelectorAll('[data-stop-preview]').forEach((b) => {
        b.textContent = avg > 0 ? '$' + (avg * (1 - Number(b.dataset.stopPreview) / 100)).toFixed(2) : '';
      });
      return;
    }
    if (!e.target.matches('.stock-search')) return;
    searchText = e.target.value;
    applySearch(main(), searchText);
    findOutside();
  });
  // 밝기를 바꾸면 차트(TradingView)도 다시 그린다
  new MutationObserver(() => { if (parseRoute(location.hash).kind === 'detail' && parseRoute(location.hash).tab === 'chart') go({ keepScroll: true }); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // 계좌 추이 그래프: 누르거나 문지르면 그날 숫자, 화살표 키로도 옮긴다
  const chartOf = (e) => (e.target.closest ? e.target.closest('[data-trend]') : null);
  const point = (e) => {
    const chart = chartOf(e);
    if (!chart) return;
    const r = chart.querySelector('.tr-plot').getBoundingClientRect();
    pointAt(chart, { at: ((e.clientX - r.left) / r.width) * 100 });
  };
  document.addEventListener('pointerdown', (e) => {
    if (!chartOf(e)) document.querySelectorAll('[data-trend][data-at]').forEach(pointOff);
    point(e);
  });
  document.addEventListener('pointermove', point);
  document.addEventListener('pointerout', (e) => { const c = chartOf(e); if (c && e.pointerType === 'mouse' && !c.contains(e.relatedTarget)) pointOff(c); });
  document.addEventListener('focusout', (e) => { const c = chartOf(e); if (c) pointOff(c); });

  window.addEventListener('hashchange', () => go());
  go().then(connect);
  // 화면이 다시 보이면 끊긴 연결을 새로 잇는다 (폰에서 앱을 껐다 켰을 때)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') conn.relay && conn.relay.refresh();
    else recordNow(); // 바로 닫아도 그날 기록이 남게
  });
  if (!demo) {
    // key 가 null 이면 저장소가 통째로 비워진 것
    window.addEventListener('storage', (e) => { if (e.key === null || [...KEPT, NAMES_KEY].includes(e.key)) catchUp(); });
    // 잠들었던 창은 소식을 놓칠 수 있어, 다시 보일 때도 본다
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') catchUp(); });
  }

  // 저장하지 못한 것이 있으면 저절로 새로고침하지 않는다(새로고침하면 사라진다)
  const updater = watchUpdates({ onPrompt: showUpdateBar, unsaved: () => !!(store.saveError() || ai.saveError()) });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-update-check]');
    if (!b) return;
    toast('새 버전이 있는지 보는 중이에요');
    if (updater) updater.check();
  });
}

// 새 버전 띠: 누르면 새로고침해서 바로 적용
function showUpdateBar(apply) {
  if (document.querySelector('.update-bar')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'update-bar';
  b.textContent = '새 버전이 있어요 · 눌러서 적용';
  b.addEventListener('click', apply);
  document.body.append(b);
}
