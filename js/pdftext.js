// 아주 작은 PDF 글자 꺼내기. 외부 라이브러리 없이 이 기기 안에서만 읽는다.
// 증권사 거래내역서처럼 '압축된 글자 + 글자표(ToUnicode)' 로 된 단순한 PDF를 위한 것.
// 결과: 페이지별 글자 조각 [{page, x, y, size, text}] — 좌표는 PDF 단위(왼쪽 아래가 0).
// inflate: (Uint8Array) => Promise<Uint8Array> (브라우저는 DecompressionStream, 시험은 zlib)

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set('()<>[]{}/%'.split('').map((c) => c.charCodeAt(0)));

export function latin1(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return s;
}

// ---- 값 읽기 (사전·배열·문자열·이름·숫자·참조) ----
export function parseValue(s, pos) {
  pos = skipWs(s, pos);
  const c = s[pos];
  if (c === '<' && s[pos + 1] === '<') {
    pos += 2;
    const dict = {};
    for (;;) {
      pos = skipWs(s, pos);
      if (s[pos] === '>' && s[pos + 1] === '>') return [dict, pos + 2];
      if (pos >= s.length) return [dict, pos];
      const [k, p1] = parseValue(s, pos);
      const [v, p2] = parseValue(s, p1);
      if (k && k.name) dict[k.name] = v;
      pos = p2;
    }
  }
  if (c === '<') {
    const end = s.indexOf('>', pos);
    const hex = s.slice(pos + 1, end).replace(/[^0-9a-fA-F]/g, '');
    let out = '';
    for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt((hex.slice(i, i + 2) + '0').slice(0, 2), 16));
    return [{ str: out }, end + 1];
  }
  if (c === '[') {
    pos += 1;
    const arr = [];
    for (;;) {
      pos = skipWs(s, pos);
      if (s[pos] === ']' || pos >= s.length) return [arr, pos + 1];
      const [v, p] = parseValue(s, pos);
      arr.push(v);
      pos = p;
    }
  }
  if (c === '(') return parseLiteral(s, pos);
  if (c === '/') {
    let e = pos + 1;
    while (e < s.length && !WS.has(s.charCodeAt(e)) && !DELIM.has(s.charCodeAt(e))) e += 1;
    return [{ name: s.slice(pos + 1, e).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) }, e];
  }
  let e = pos;
  while (e < s.length && !WS.has(s.charCodeAt(e)) && !DELIM.has(s.charCodeAt(e))) e += 1;
  if (e === pos) return [{ op: s[pos] }, pos + 1];
  const word = s.slice(pos, e);
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) {
    // 'N G R' 참조인지 미리 본다
    const m = /^\s+(\d+)\s+R(?![A-Za-z])/.exec(s.slice(e, e + 24));
    if (/^\d+$/.test(word) && m) return [{ ref: Number(word) }, e + m[0].length];
    return [Number(word), e];
  }
  if (word === 'true') return [true, e];
  if (word === 'false') return [false, e];
  if (word === 'null') return [null, e];
  return [{ op: word }, e];
}

function skipWs(s, pos) {
  for (;;) {
    while (pos < s.length && WS.has(s.charCodeAt(pos))) pos += 1;
    if (s[pos] !== '%') return pos;
    while (pos < s.length && s[pos] !== '\n' && s[pos] !== '\r') pos += 1;
  }
}

const ESC = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
function parseLiteral(s, pos) {
  let depth = 0;
  let out = '';
  for (let i = pos; i < s.length; i += 1) {
    const c = s[i];
    if (c === '\\') {
      const n = s[i + 1];
      if (ESC[n] !== undefined) { out += ESC[n]; i += 1; } else if (/[0-7]/.test(n)) {
        const m = /^[0-7]{1,3}/.exec(s.slice(i + 1, i + 4))[0];
        out += String.fromCharCode(parseInt(m, 8) & 255);
        i += m.length;
      } else if (n === '\r') { i += s[i + 2] === '\n' ? 2 : 1; } else if (n === '\n') i += 1;
      continue;
    }
    if (c === '(') { depth += 1; if (depth === 1) continue; }
    if (c === ')') { depth -= 1; if (depth === 0) return [{ str: out }, i + 1]; }
    out += c;
  }
  return [{ str: out }, s.length];
}

// ---- 파일 전체: 객체 찾기 ----
function indexObjects(s) {
  const objs = new Map();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(s))) objs.set(Number(m[1]), m.index + m[0].length); // 뒤에 나온 것(갱신본)이 이긴다
  return objs;
}

export async function pdfTextItems(bytes, { inflate } = {}) {
  const s = latin1(bytes);
  if (!s.startsWith('%PDF')) throw new Error('PDF 파일이 아니에요.');
  if (/\/Encrypt\s/.test(s.slice(s.lastIndexOf('trailer')))) throw new Error('암호가 걸린 PDF는 읽을 수 없어요.');
  const at = indexObjects(s);
  const cache = new Map();
  const get = (v) => {
    if (!v || v.ref === undefined) return v;
    if (cache.has(v.ref)) return cache.get(v.ref).value;
    const p = at.get(v.ref);
    if (p === undefined) return null;
    const entry = { value: null, streamAt: -1 };
    cache.set(v.ref, entry);
    const [val, end] = parseValue(s, p);
    entry.value = val;
    const after = skipWs(s, end);
    if (s.startsWith('stream', after)) {
      let d = after + 6;
      if (s[d] === '\r') d += 1;
      if (s[d] === '\n') d += 1;
      entry.streamAt = d;
    }
    return val;
  };
  const streamOf = async (ref) => {
    const dict = get(ref);
    const entry = cache.get(ref.ref);
    if (!entry || entry.streamAt < 0) return '';
    let len = get(dict.Length);
    if (typeof len !== 'number') len = s.indexOf('endstream', entry.streamAt) - entry.streamAt;
    let data = bytes.subarray(entry.streamAt, entry.streamAt + len);
    const filters = [].concat(get(dict.Filter) || []).map((f) => get(f).name);
    for (const f of filters) {
      if (f !== 'FlateDecode') throw new Error(`이 PDF는 읽을 수 없는 방식(${f})으로 저장돼 있어요.`);
      if (!inflate) throw new Error('압축을 풀 수 없어요.');
      data = await inflate(data);
    }
    return latin1(data);
  };

  // 페이지 순서대로 (Resources 상속 포함)
  const trailerAt = s.lastIndexOf('trailer');
  let root = null;
  if (trailerAt >= 0) root = get(parseValue(s, trailerAt + 7)[0].Root);
  if (!root) {
    for (const n of at.keys()) { const o = get({ ref: n }); if (o && o.Type && o.Type.name === 'Catalog') { root = o; break; } }
  }
  if (!root) throw new Error('PDF 구조를 읽지 못했어요.');
  const pages = [];
  const walk = (node, res, depth = 0) => {
    const n = get(node);
    if (!n || depth > 32) return;
    const r = n.Resources ? get(n.Resources) : res;
    if (n.Kids) for (const k of get(n.Kids)) walk(k, r, depth + 1);
    else pages.push({ node: n, res: r });
  };
  walk(root.Pages, null);

  const fontCache = new Map();
  const fontOf = async (ref) => {
    const key = ref && ref.ref !== undefined ? ref.ref : ref;
    if (fontCache.has(key)) return fontCache.get(key);
    const f = get(ref) || {};
    const font = { bytes: f.Subtype && f.Subtype.name === 'Type0' ? 2 : 1, map: null };
    if (f.ToUnicode && f.ToUnicode.ref !== undefined) font.map = parseCMap(await streamOf(f.ToUnicode), font);
    fontCache.set(key, font);
    return font;
  };

  const items = [];
  for (let pi = 0; pi < pages.length; pi += 1) {
    const { node, res } = pages[pi];
    const fonts = {};
    const fdict = res && res.Font ? get(res.Font) : {};
    for (const [k, v] of Object.entries(fdict || {})) fonts[k] = await fontOf(v);
    const cv = get(node.Contents);
    const contents = Array.isArray(cv) ? cv : node.Contents ? [node.Contents] : [];
    let text = '';
    for (const c of contents) text += `${await streamOf(c)}\n`;
    runContent(text, fonts, (x, y, size, str) => items.push({ page: pi + 1, x, y, size, text: str }));
  }
  return items;
}

// ---- 글자표 (CMap) ----
function utf16(str) {
  let out = '';
  for (let i = 0; i + 1 < str.length; i += 2) out += String.fromCharCode((str.charCodeAt(i) << 8) | str.charCodeAt(i + 1));
  return out;
}
const hexToStr = (h) => utf16(h.replace(/[^0-9a-fA-F]/g, '').replace(/(..)/g, (x) => String.fromCharCode(parseInt(x, 16))));
const hexNum = (h) => parseInt(h, 16);

export function parseCMap(text, font = {}) {
  const map = new Map();
  const cs = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(text);
  if (cs) font.bytes = cs[1].length / 2;
  for (const block of text.split('beginbfchar').slice(1)) {
    const body = block.split('endbfchar')[0];
    const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g;
    let m;
    while ((m = re.exec(body))) map.set(hexNum(m[1]), hexToStr(m[2]));
  }
  for (const block of text.split('beginbfrange').slice(1)) {
    const body = block.split('endbfrange')[0];
    const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]*)>|\[([^\]]*)\])/g;
    let m;
    while ((m = re.exec(body))) {
      const lo = hexNum(m[1]);
      const hi = hexNum(m[2]);
      if (hi - lo > 65535) continue;
      if (m[4] !== undefined) {
        const base = hexToStr(m[4]);
        const last = base.charCodeAt(base.length - 1);
        for (let c = lo; c <= hi; c += 1) map.set(c, base.slice(0, -1) + String.fromCharCode(last + (c - lo)));
      } else {
        const list = m[5].match(/<[0-9a-fA-F]*>/g) || [];
        list.forEach((h, i) => map.set(lo + i, hexToStr(h)));
      }
    }
  }
  return map;
}

function decode(str, font) {
  if (!font || !font.map) return str;
  let out = '';
  const n = font.bytes || 1;
  for (let i = 0; i + n - 1 < str.length; i += n) {
    let code = 0;
    for (let j = 0; j < n; j += 1) code = (code << 8) | str.charCodeAt(i + j);
    const u = font.map.get(code);
    out += u !== undefined ? u : '';
  }
  return out;
}

// ---- 글자 그리기 명령 따라가기 ----
const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];

export function runContent(text, fonts, emit) {
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = tm;
  let font = null;
  let size = 0;
  let leading = 0;
  let ops = [];
  const show = (str) => {
    const m = mul(tm, ctm);
    const t = decode(str, font);
    if (t) emit(round(m[4]), round(m[5]), round(size * Math.abs(m[3] || m[0])), t);
  };
  const newline = (tx, ty) => { tlm = mul([1, 0, 0, 1, tx, ty], tlm); tm = tlm; };
  let pos = 0;
  while (pos < text.length) {
    const [v, p] = parseValue(text, pos);
    if (p <= pos) break;
    pos = p;
    if (!v || v.op === undefined) { ops.push(v); continue; }
    const a = ops;
    ops = [];
    switch (v.op) {
      case 'q': stack.push(ctm); break;
      case 'Q': ctm = stack.pop() || [1, 0, 0, 1, 0, 0]; break;
      case 'cm': if (a.length >= 6) ctm = mul(a.slice(-6), ctm); break;
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; break;
      case 'Tf': font = fonts[a[0] && a[0].name] || null; size = a[1] || 0; break;
      case 'TL': leading = a[0] || 0; break;
      case 'Tm': if (a.length >= 6) { tm = a.slice(-6); tlm = tm; } break;
      case 'Td': newline(a[0] || 0, a[1] || 0); break;
      case 'TD': leading = -(a[1] || 0); newline(a[0] || 0, a[1] || 0); break;
      case 'T*': newline(0, -leading); break;
      case 'Tj': if (a[0] && a[0].str !== undefined) show(a[0].str); break;
      case "'": newline(0, -leading); if (a[0] && a[0].str !== undefined) show(a[0].str); break;
      case '"': newline(0, -leading); if (a[2] && a[2].str !== undefined) show(a[2].str); break;
      case 'TJ': {
        const arr = Array.isArray(a[0]) ? a[0] : [];
        let str = '';
        for (const x of arr) {
          if (x && x.str !== undefined) str += x.str;
        }
        // 띄어쓰기: 크게 벌어진 간격은 한 칸으로
        const spaced = arr.some((x) => typeof x === 'number' && x < -250);
        if (!spaced) show(str);
        else {
          let parts = [''];
          for (const x of arr) {
            if (x && x.str !== undefined) parts[parts.length - 1] += x.str;
            else if (typeof x === 'number' && x < -250) parts.push('');
          }
          const m = mul(tm, ctm);
          const t = parts.map((pp) => decode(pp, font)).join(' ').trim();
          if (t) emit(round(m[4]), round(m[5]), round(size * Math.abs(m[3] || m[0])), t);
        }
        break;
      }
      case 'BI': { const e = text.indexOf('EI', pos); pos = e < 0 ? text.length : e + 2; break; }
      default: break;
    }
  }
}

const round = (n) => Math.round(n * 100) / 100;

// 같은 줄(높이)에 있는 조각을 묶어 왼쪽부터 늘어놓는다. 위쪽 줄이 먼저.
export function toRows(items, tol = 2) {
  const rows = [];
  const byPage = new Map();
  for (const it of items) (byPage.get(it.page) || byPage.set(it.page, []).get(it.page)).push(it);
  for (const [page, list] of [...byPage.entries()].sort((a, b) => a[0] - b[0])) {
    const sorted = list.slice().sort((a, b) => b.y - a.y || a.x - b.x);
    let cur = null;
    for (const it of sorted) {
      if (!cur || Math.abs(cur.y - it.y) > tol) { cur = { page, y: it.y, cells: [] }; rows.push(cur); }
      cur.cells.push({ x: it.x, text: it.text.replace(/[\u00a0\u3000]/g, ' ').replace(/\s+/g, ' ').trim() });
    }
  }
  for (const r of rows) {
    r.cells = r.cells.filter((c) => c.text).sort((a, b) => a.x - b.x);
    r.text = r.cells.map((c) => c.text).join(' ');
  }
  return rows.filter((r) => r.cells.length);
}
