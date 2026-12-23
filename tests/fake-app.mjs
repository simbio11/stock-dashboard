// 시험용 도우미: 일부러 고장 낼 수 있는 가짜 localStorage 와, js/app.js(+browser.js)를 통째로 띄우는 가짜 화면.
// (파일 이름이 .test.mjs 가 아니라서 혼자 돌지 않는다)
import { readJson } from './helpers.mjs';

export const tick = (ms = 20) => new Promise((r) => { setTimeout(r, ms); });
const quota = () => Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });

// data: {열쇠: 글}. fail.get / fail.set 을 true 로 두면 읽기·쓰기가 던진다(크롬이 하는 대로).
export function fakeStorage(data = {}) {
  const fail = { get: false, set: false };
  return {
    data,
    fail,
    getItem(k) { if (fail.get) throw new Error('읽기 고장'); return k in data ? data[k] : null; },
    setItem(k, v) { if (fail.set) throw quota(); data[k] = String(v); },
    removeItem(k) { delete data[k]; },
  };
}

function fakeEl(tag = 'div') {
  const cls = new Set();
  return {
    tag, innerHTML: '', textContent: '', value: '', hidden: false, dataset: {}, style: { setProperty() {} }, children: [], className: '',
    classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
    setAttribute() {}, removeAttribute() {}, append() {}, after() {}, prepend() {}, remove() {}, scrollIntoView() {}, focus() {}, click() {}, addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
  };
}

// 누른 자리: 속성 이름표만 보고 '[data-x]', '[data-x="값"]' 고르개에 맞는지 가린다
function target(attrs) {
  const camel = (k) => k.replace(/^data-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const el = { ...fakeEl('button'), dataset: Object.fromEntries(Object.entries(attrs).map(([k, v]) => [camel(k), v])), hasAttribute: (k) => k in attrs, matches: null, closest: null };
  el.matches = (sel) => sel.split(',').some((s) => { const m = /^\s*\[([a-z-]+)(?:="([^"]*)")?\]\s*$/.exec(s); return !!m && m[1] in attrs && (m[2] === undefined || attrs[m[1]] === m[2]); });
  el.closest = (sel) => (el.matches(sel) ? el : null);
  return el;
}

// 가짜 화면을 깔고 앱을 새로 연다. 같은 storage 로 다시 부르면 앱을 껐다 켠 것과 같다.
let runs = 0;
export async function openApp({ storage = fakeStorage(), hash = '#/home', search = '', confirm = () => true, noStorage = false } = {}) {
  const handlers = {};
  const listen = (t, fn) => { (handlers[t] ??= []).push(fn); };
  const view = fakeEl('main');
  view.querySelector = (q) => (/^#[a-z-]+$/.test(q) && view.innerHTML.includes(`id="${q.slice(1)}"`) ? fakeEl() : null);
  const els = { '#view': view, '#keep-bar': Object.assign(fakeEl(), { hidden: true }) };
  const made = [];
  const reloads = [];
  const scrolls = [];
  const document = {
    documentElement: { dataset: {} }, body: { append: (el) => made.push(el) }, baseURI: 'https://example.test/app/', visibilityState: 'visible',
    querySelector: (s) => (s === '.toast' ? made.find((x) => x.className === 'toast') || null : els[s] || null),
    querySelectorAll: () => [], getElementById: () => null, createElement: (t) => { const el = fakeEl(t); made.push(el); return el; }, addEventListener: listen,
  };
  const window = { addEventListener: listen, matchMedia: () => ({ matches: true }), scrollTo: (...a) => scrolls.push(a), scrollY: 0 };
  const asLocal = noStorage ? { get() { throw Object.assign(new Error('막힘'), { name: 'SecurityError' }); }, configurable: true } : { value: storage, configurable: true };
  Object.defineProperty(window, 'localStorage', asLocal);
  Object.defineProperty(globalThis, 'localStorage', asLocal);
  const g = {
    window, document, WebSocket: undefined, confirm, navigator: {}, history: { replaceState: (a, b, h) => { globalThis.location.hash = h; } },
    location: { hash, search, origin: 'https://example.test', reload: () => reloads.push(1) },
    requestAnimationFrame: () => 0, MutationObserver: class { observe() {} },
    FormData: class { constructor(f) { this.f = f.fields; } get(k) { return k in this.f ? this.f[k] : null; } entries() { return Object.entries(this.f); } },
    fetch: async (url) => {
      const path = String(url).replace('https://example.test/app/', '');
      if (!path.startsWith('data/')) throw new Error('offline');
      return { ok: true, status: 200, json: async () => readJson(path) };
    },
  };
  for (const [k, v] of Object.entries(g)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  await import(`../js/app.js?run=${++runs}`);
  await tick();
  const fire = async (t, e = {}) => { for (const fn of handlers[t] || []) await fn({ preventDefault() {}, ...e }); await tick(); };
  const toastEl = () => made.find((x) => x.className === 'toast');
  return {
    storage, els, made, reloads, scrolls, fire,
    html: () => els['#view'].innerHTML,
    bar: () => els['#keep-bar'],
    toast: () => (toastEl() ? toastEl().textContent : ''),
    go: async (h) => { globalThis.location.hash = h; await fire('hashchange'); },
    click: (attrs) => fire('click', { target: target(attrs) }),
    // 폼 저장. 고친 뒤 화면 이동(hash)은 앱이 하고, 여기서 hashchange 를 대신 알린다
    submit: async (name, fields) => {
      const err = { textContent: '', hidden: true };
      const form = { ...fakeEl('form'), dataset: { form: name }, fields, querySelector: (s) => (s === '.form-err' ? err : null) };
      form.closest = () => form;
      await fire('submit', { target: form });
      return err.hidden ? '' : err.textContent;
    },
    // 파일 고르기 (백업 되살리기)
    pickBackup: (text) => {
      const t = target({ 'data-backup': 'import' });
      t.files = [{ name: 'backup.json', type: 'application/json', text: async () => text }];
      return fire('change', { target: t });
    },
  };
}
