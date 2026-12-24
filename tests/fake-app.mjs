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
    setAttribute() {}, removeAttribute() {}, append() {}, after() {}, prepend() {}, remove() {}, replaceWith() {}, scrollIntoView() {}, focus() {}, click() {}, addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
  };
}

// 그려진 글에서 폼과 칸을 읽는다. 다시 그리면 새 폼이 되고, 적던 글은 진짜 브라우저처럼 사라진다.
const plain = (v) => String(v ?? '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attr = (tag, k) => { const m = new RegExp(`\\s${k}(?:="([^"]*)")?(?=[\\s>])`).exec(tag); return m ? plain(m[1]) : null; };
function formsIn(html) {
  return [...html.matchAll(/<form\b[^>]*data-form="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)].map(([, name, body]) => {
    const fields = {};
    for (const [tag] of body.matchAll(/<input\b[^>]*>/g)) {
      const k = attr(tag, 'name');
      if (k && !/type="(file|checkbox)"/.test(tag)) fields[k] = attr(tag, 'value') || '';
    }
    for (const [, head, text] of body.matchAll(/(<textarea\b[^>]*>)([\s\S]*?)<\/textarea>/g)) if (attr(head, 'disabled') === null) fields[attr(head, 'name')] = plain(text);
    for (const [, head, opts] of body.matchAll(/(<select\b[^>]*>)([\s\S]*?)<\/select>/g)) {
      const all = [...opts.matchAll(/<option\b[^>]*>/g)].map(([o]) => o);
      fields[attr(head, 'name')] = attr(all.find((o) => attr(o, 'selected') !== null) || all[0], 'value');
    }
    const err = { textContent: '', hidden: true };
    const form = { ...fakeEl('form'), dataset: { form: name }, fields, err, querySelector: (q) => (q === '.form-err' ? err : null) };
    form.closest = () => form;
    return form;
  });
}

// 누른 자리: 속성 이름표만 보고 '[data-x]', '[data-x="값"]' 고르개에 맞는지 가린다
function target(attrs) {
  const camel = (k) => k.replace(/^data-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const el = { ...fakeEl('button'), dataset: Object.fromEntries(Object.entries(attrs).map(([k, v]) => [camel(k), v])), hasAttribute: (k) => k in attrs, matches: null, closest: null };
  el.matches = (sel) => sel.split(',').some((s) => { const m = /^\s*\[([a-z-]+)(?:="([^"]*)")?\]\s*$/.exec(s); return !!m && m[1] in attrs && (m[2] === undefined || attrs[m[1]] === m[2]); });
  el.closest = (sel) => (el.matches(sel) ? el : null);
  return el;
}

// 가짜 화면을 깔고 앱을 새로 연다. 같은 storage 로 다시 부르면 앱을 껐다 켠 것과 같고,
// 먼저 연 앱을 계속 쓰면 창을 두 개 열어 둔 것과 같다(부를 때마다 그 창의 화면으로 바꿔 낀다).
let runs = 0;
export async function openApp({ storage = fakeStorage(), hash = '#/home', search = '', confirm = () => true, noStorage = false } = {}) {
  const handlers = {};
  const listen = (t, fn) => { (handlers[t] ??= []).push(fn); };
  const view = fakeEl('main');
  let html = '';
  let forms = [];
  let put = []; // 다시 그리기 전까지 화면에 끼워 넣은 것 (가져오기 미리보기)
  Object.defineProperty(view, 'innerHTML', { get: () => html, set: (v) => { html = v; forms = formsIn(v); put = []; } });
  view.prepend = (el) => { put.push(el); el.remove = () => { put = put.filter((x) => x !== el); }; };
  view.querySelectorAll = (q) => (q === 'form[data-form]' ? forms : []);
  view.querySelector = (q) => (/^#[a-z-]+$/.test(q) && view.innerHTML.includes(`id="${q.slice(1)}"`) ? fakeEl() : null);
  const els = { '#view': view, '#keep-bar': Object.assign(fakeEl(), { hidden: true }) };
  const made = [];
  const reloads = [];
  const scrolls = [];
  const document = {
    documentElement: { dataset: {} }, body: { append: (el) => made.push(el) }, baseURI: 'https://example.test/app/', visibilityState: 'visible',
    querySelector: (s) => (s === '.toast' ? made.find((x) => x.className === 'toast') || null : els[s] || null),
    querySelectorAll: () => [], getElementById: (id) => put.find((x) => x.id === id) || null, addEventListener: listen,
    createElement: (t) => {
      const el = fakeEl(t);
      Object.defineProperty(el, 'firstElementChild', { get: () => Object.assign(fakeEl(), { id: attr(el.innerHTML, 'id'), innerHTML: el.innerHTML }) });
      made.push(el);
      return el;
    },
  };
  const window = { addEventListener: listen, matchMedia: () => ({ matches: true }), scrollTo: (...a) => scrolls.push(a), scrollY: 0 };
  const asLocal = noStorage ? { get() { throw Object.assign(new Error('막힘'), { name: 'SecurityError' }); }, configurable: true } : { value: storage, configurable: true };
  Object.defineProperty(window, 'localStorage', asLocal);
  const g = {
    window, document, WebSocket: undefined, confirm, navigator: {}, history: { replaceState: (a, b, h) => { globalThis.location.hash = h; } },
    location: { hash, search, origin: 'https://example.test', reload: () => reloads.push(1) },
    requestAnimationFrame: () => 0, MutationObserver: class { observe() {} },
    FormData: class { constructor(f) { this.f = { ...f.fields }; } get(k) { return k in this.f ? this.f[k] : null; } entries() { return Object.entries(this.f); } [Symbol.iterator]() { return this.entries()[Symbol.iterator](); } },
    fetch: async (url) => {
      const path = String(url).replace('https://example.test/app/', '');
      if (!path.startsWith('data/')) throw new Error('offline');
      return { ok: true, status: 200, json: async () => readJson(path) };
    },
  };
  const use = () => {
    for (const [k, v] of Object.entries(g)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'localStorage', asLocal);
  };
  use();
  await import(`../js/app.js?run=${++runs}`);
  await tick();
  const fire = async (t, e = {}) => { use(); for (const fn of handlers[t] || []) await fn({ preventDefault() {}, ...e }); await tick(); };
  const toastEl = () => made.find((x) => x.className === 'toast');
  return {
    storage, els, made, reloads, scrolls, fire,
    html: () => els['#view'].innerHTML,
    bar: () => els['#keep-bar'],
    toast: () => (toastEl() ? toastEl().textContent : ''),
    document,
    hash: () => g.location.hash,
    go: async (h) => { g.location.hash = h; await fire('hashchange'); },
    // 화면에 그려진 폼. type 으로 칸을 채우고 send 로 저장한다(적던 폼 그대로)
    form: (name) => forms.find((f) => f.dataset.form === name),
    type: (name, cells) => Object.assign(forms.find((f) => f.dataset.form === name).fields, cells),
    send: async (name) => {
      const form = forms.find((f) => f.dataset.form === name);
      const at = g.location.hash;
      await fire('submit', { target: form });
      if (g.location.hash !== at) await fire('hashchange');
      return form.err.hidden ? '' : form.err.textContent;
    },
    // 다른 창이 저장했다는 소식 (브라우저가 다른 창들에만 알린다)
    news: (key) => fire('storage', { key }),
    preview: () => put.find((x) => x.id === 'import-preview') || null,
    pickStatement: async (bytes) => {
      const t = { ...fakeEl('input'), files: [{ name: 'a.pdf', type: 'application/pdf', arrayBuffer: async () => bytes.slice().buffer }], matches: () => false, closest: (q) => (q === 'form[data-form="import"]' ? {} : null) };
      await fire('change', { target: t });
      for (let i = 0; i < 20 && !put.length; i++) await tick();
    },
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
